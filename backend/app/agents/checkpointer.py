"""Persistent SQLAlchemy-backed LangGraph checkpointer (PostgreSQL & SQLite)."""

from collections.abc import Iterator, Sequence
from contextlib import contextmanager
import random
from typing import Any

from langchain_core.runnables import RunnableConfig
from langgraph.checkpoint.base import (
    BaseCheckpointSaver,
    ChannelVersions,
    Checkpoint,
    CheckpointMetadata,
    CheckpointTuple,
    WRITES_IDX_MAP,
    get_checkpoint_id,
    get_checkpoint_metadata,
)
from sqlalchemy.orm import Session

from app.agents.context import open_agent_session
from app.models.workflow import LangGraphBlob, LangGraphCheckpoint, LangGraphWrite


class SQLAlchemyCheckpointSaver(BaseCheckpointSaver[str]):
    """Durable LangGraph checkpoint saver persisted in relational DB tables."""

    @contextmanager
    def _session_scope(self) -> Iterator[Session]:
        with open_agent_session() as session:
            yield session

    def _load_blobs(
        self,
        db: Session,
        thread_id: str,
        checkpoint_ns: str,
        versions: ChannelVersions,
    ) -> dict[str, Any]:
        result: dict[str, Any] = {}
        for channel, version in versions.items():
            row = (
                db.query(LangGraphBlob)
                .filter(
                    LangGraphBlob.thread_id == thread_id,
                    LangGraphBlob.checkpoint_ns == checkpoint_ns,
                    LangGraphBlob.channel == channel,
                    LangGraphBlob.version == str(version),
                )
                .first()
            )
            if row is None or row.blob_type == "empty":
                continue
            result[channel] = self.serde.loads_typed((row.blob_type, row.blob_data))
        return result

    def _load_writes(
        self,
        db: Session,
        thread_id: str,
        checkpoint_ns: str,
        checkpoint_id: str,
    ) -> list[tuple[str, str, Any]]:
        rows = (
            db.query(LangGraphWrite)
            .filter(
                LangGraphWrite.thread_id == thread_id,
                LangGraphWrite.checkpoint_ns == checkpoint_ns,
                LangGraphWrite.checkpoint_id == checkpoint_id,
            )
            .order_by(LangGraphWrite.idx.asc())
            .all()
        )
        return [
            (
                row.task_id,
                row.channel,
                self.serde.loads_typed((row.value_type, row.value_blob)),
            )
            for row in rows
        ]

    def _row_to_tuple(
        self,
        db: Session,
        row: LangGraphCheckpoint,
    ) -> CheckpointTuple:
        checkpoint: Checkpoint = self.serde.loads_typed(
            (row.checkpoint_type, row.checkpoint_blob)
        )
        metadata: CheckpointMetadata = self.serde.loads_typed(
            (row.metadata_type, row.metadata_blob)
        )
        channel_values = self._load_blobs(
            db,
            row.thread_id,
            row.checkpoint_ns,
            checkpoint["channel_versions"],
        )
        pending_writes = self._load_writes(
            db,
            row.thread_id,
            row.checkpoint_ns,
            row.checkpoint_id,
        )
        return CheckpointTuple(
            config={
                "configurable": {
                    "thread_id": row.thread_id,
                    "checkpoint_ns": row.checkpoint_ns,
                    "checkpoint_id": row.checkpoint_id,
                }
            },
            checkpoint={**checkpoint, "channel_values": channel_values},
            metadata=metadata,
            pending_writes=pending_writes,
            parent_config=(
                {
                    "configurable": {
                        "thread_id": row.thread_id,
                        "checkpoint_ns": row.checkpoint_ns,
                        "checkpoint_id": row.parent_checkpoint_id,
                    }
                }
                if row.parent_checkpoint_id
                else None
            ),
        )

    def get_tuple(self, config: RunnableConfig) -> CheckpointTuple | None:
        thread_id: str = config["configurable"]["thread_id"]
        checkpoint_ns: str = config["configurable"].get("checkpoint_ns", "")
        checkpoint_id = get_checkpoint_id(config)

        with self._session_scope() as db:
            query = db.query(LangGraphCheckpoint).filter(
                LangGraphCheckpoint.thread_id == thread_id,
                LangGraphCheckpoint.checkpoint_ns == checkpoint_ns,
            )
            if checkpoint_id:
                row = query.filter(
                    LangGraphCheckpoint.checkpoint_id == checkpoint_id
                ).first()
            else:
                row = query.order_by(LangGraphCheckpoint.checkpoint_id.desc()).first()

            if row is None:
                return None
            return self._row_to_tuple(db, row)

    def list(
        self,
        config: RunnableConfig | None,
        *,
        filter: dict[str, Any] | None = None,
        before: RunnableConfig | None = None,
        limit: int | None = None,
    ) -> Iterator[CheckpointTuple]:
        with self._session_scope() as db:
            query = db.query(LangGraphCheckpoint)
            if config is not None:
                thread_id = config["configurable"]["thread_id"]
                query = query.filter(LangGraphCheckpoint.thread_id == thread_id)
                if "checkpoint_ns" in config["configurable"]:
                    query = query.filter(
                        LangGraphCheckpoint.checkpoint_ns
                        == config["configurable"]["checkpoint_ns"]
                    )
                if cp_id := get_checkpoint_id(config):
                    query = query.filter(LangGraphCheckpoint.checkpoint_id == cp_id)

            if before and (before_id := get_checkpoint_id(before)):
                query = query.filter(LangGraphCheckpoint.checkpoint_id < before_id)

            rows = query.order_by(LangGraphCheckpoint.checkpoint_id.desc()).all()
            emitted = 0
            for row in rows:
                cp_tuple = self._row_to_tuple(db, row)
                if filter and not all(
                    cp_tuple.metadata.get(k) == v for k, v in filter.items()
                ):
                    continue
                yield cp_tuple
                emitted += 1
                if limit is not None and emitted >= limit:
                    break

    def put(
        self,
        config: RunnableConfig,
        checkpoint: Checkpoint,
        metadata: CheckpointMetadata,
        new_versions: ChannelVersions,
    ) -> RunnableConfig:
        c = checkpoint.copy()
        thread_id: str = config["configurable"]["thread_id"]
        checkpoint_ns: str = config["configurable"].get("checkpoint_ns", "")
        values: dict[str, Any] = c.pop("channel_values")  # type: ignore[misc]
        cp_type, cp_blob = self.serde.dumps_typed(c)
        md_type, md_blob = self.serde.dumps_typed(
            get_checkpoint_metadata(config, metadata)
        )
        parent_id = config["configurable"].get("checkpoint_id")

        with self._session_scope() as db:
            for channel, version in new_versions.items():
                b_type, b_data = (
                    self.serde.dumps_typed(values[channel])
                    if channel in values
                    else ("empty", b"")
                )
                existing_blob = (
                    db.query(LangGraphBlob)
                    .filter(
                        LangGraphBlob.thread_id == thread_id,
                        LangGraphBlob.checkpoint_ns == checkpoint_ns,
                        LangGraphBlob.channel == channel,
                        LangGraphBlob.version == str(version),
                    )
                    .first()
                )
                if existing_blob is None:
                    db.add(
                        LangGraphBlob(
                            thread_id=thread_id,
                            checkpoint_ns=checkpoint_ns,
                            channel=channel,
                            version=str(version),
                            blob_type=b_type,
                            blob_data=b_data,
                        )
                    )
                else:
                    existing_blob.blob_type = b_type
                    existing_blob.blob_data = b_data

            existing_cp = (
                db.query(LangGraphCheckpoint)
                .filter(
                    LangGraphCheckpoint.thread_id == thread_id,
                    LangGraphCheckpoint.checkpoint_ns == checkpoint_ns,
                    LangGraphCheckpoint.checkpoint_id == checkpoint["id"],
                )
                .first()
            )
            if existing_cp is None:
                db.add(
                    LangGraphCheckpoint(
                        thread_id=thread_id,
                        checkpoint_ns=checkpoint_ns,
                        checkpoint_id=checkpoint["id"],
                        parent_checkpoint_id=parent_id,
                        checkpoint_type=cp_type,
                        checkpoint_blob=cp_blob,
                        metadata_type=md_type,
                        metadata_blob=md_blob,
                    )
                )
            else:
                existing_cp.checkpoint_type = cp_type
                existing_cp.checkpoint_blob = cp_blob
                existing_cp.metadata_type = md_type
                existing_cp.metadata_blob = md_blob
            db.commit()

        return {
            "configurable": {
                "thread_id": thread_id,
                "checkpoint_ns": checkpoint_ns,
                "checkpoint_id": checkpoint["id"],
            }
        }

    def put_writes(
        self,
        config: RunnableConfig,
        writes: Sequence[tuple[str, Any]],
        task_id: str,
        task_path: str = "",
    ) -> None:
        thread_id: str = config["configurable"]["thread_id"]
        checkpoint_ns: str = config["configurable"].get("checkpoint_ns", "")
        checkpoint_id: str = config["configurable"]["checkpoint_id"]

        with self._session_scope() as db:
            for idx, (channel, value) in enumerate(writes):
                mapped_idx = WRITES_IDX_MAP.get(channel, idx)
                existing = (
                    db.query(LangGraphWrite)
                    .filter(
                        LangGraphWrite.thread_id == thread_id,
                        LangGraphWrite.checkpoint_ns == checkpoint_ns,
                        LangGraphWrite.checkpoint_id == checkpoint_id,
                        LangGraphWrite.task_id == task_id,
                        LangGraphWrite.idx == mapped_idx,
                    )
                    .first()
                )
                if mapped_idx >= 0 and existing is not None:
                    continue

                v_type, v_blob = self.serde.dumps_typed(value)
                if existing is None:
                    db.add(
                        LangGraphWrite(
                            thread_id=thread_id,
                            checkpoint_ns=checkpoint_ns,
                            checkpoint_id=checkpoint_id,
                            task_id=task_id,
                            idx=mapped_idx,
                            channel=channel,
                            value_type=v_type,
                            value_blob=v_blob,
                            task_path=task_path,
                        )
                    )
                else:
                    existing.channel = channel
                    existing.value_type = v_type
                    existing.value_blob = v_blob
                    existing.task_path = task_path
            db.commit()

    def delete_thread(self, thread_id: str) -> None:
        with self._session_scope() as db:
            db.query(LangGraphWrite).filter(
                LangGraphWrite.thread_id == thread_id
            ).delete()
            db.query(LangGraphBlob).filter(
                LangGraphBlob.thread_id == thread_id
            ).delete()
            db.query(LangGraphCheckpoint).filter(
                LangGraphCheckpoint.thread_id == thread_id
            ).delete()
            db.commit()

    def get_next_version(self, current: str | None, channel: None) -> str:
        if current is None:
            current_v = 0
        elif isinstance(current, int):
            current_v = current
        else:
            current_v = int(current.split(".")[0])
        next_v = current_v + 1
        next_h = random.random()
        return f"{next_v:032}.{next_h:016}"
