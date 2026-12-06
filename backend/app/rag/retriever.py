"""Semantic vector retrieval (pgvector / cosine fallback) and grounded answering."""

from dataclasses import dataclass
import logging

import httpx
import numpy as np
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.knowledge import DocumentChunk, KnowledgeDocument
from app.rag.embeddings import embed_texts

logger = logging.getLogger("forgeops.rag.retriever")


@dataclass
class RetrievedPassage:
    """Retrieved document passage with similarity score and source attribution."""

    document_id: str
    filename: str
    category: str
    chunk_id: str
    chunk_index: int
    page: int | None
    score: float
    content: str


def _cosine_similarity(a: list[float], b: list[float]) -> float:
    va = np.asarray(a, dtype=np.float32)
    vb = np.asarray(b, dtype=np.float32)
    denom = float(np.linalg.norm(va) * np.linalg.norm(vb))
    if denom == 0.0:
        return 0.0
    return float(np.dot(va, vb) / denom)


def retrieve_relevant_passages(
    db: Session,
    *,
    query: str,
    top_k: int = 4,
    category: str | None = None,
    min_score: float = 0.08,
) -> tuple[list[RetrievedPassage], str]:
    """Retrieve top-k semantically similar passages using pgvector or cosine similarity."""
    query_vectors, provider = embed_texts([query])
    q_vec = query_vectors[0]

    # On PostgreSQL with pgvector, compute cosine distance directly in SQL
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        try:
            distance_expr = DocumentChunk.embedding.cosine_distance(q_vec)
            stmt = (
                db.query(DocumentChunk, KnowledgeDocument, distance_expr.label("distance"))
                .join(KnowledgeDocument, DocumentChunk.document_id == KnowledgeDocument.id)
            )
            if category:
                stmt = stmt.filter(KnowledgeDocument.category == category)
            rows = stmt.order_by(distance_expr.asc()).limit(top_k).all()
            passages = []
            for chunk, doc, distance in rows:
                score = round(max(0.0, 1.0 - float(distance)), 4)
                if score >= min_score:
                    passages.append(
                        RetrievedPassage(
                            document_id=doc.id,
                            filename=doc.filename,
                            category=doc.category,
                            chunk_id=chunk.id,
                            chunk_index=chunk.chunk_index,
                            page=(chunk.metadata_json or {}).get("page"),
                            score=score,
                            content=chunk.content,
                        )
                    )
            return passages, provider
        except Exception as exc:
            logger.warning("pgvector query fallback triggered: %s", exc)

    # Portable Python cosine similarity (used on SQLite / local test DB)
    stmt = db.query(DocumentChunk, KnowledgeDocument).join(
        KnowledgeDocument, DocumentChunk.document_id == KnowledgeDocument.id
    )
    if category:
        stmt = stmt.filter(KnowledgeDocument.category == category)

    scored: list[RetrievedPassage] = []
    for chunk, doc in stmt.all():
        score = round(_cosine_similarity(q_vec, chunk.embedding), 4)
        if score >= min_score:
            scored.append(
                RetrievedPassage(
                    document_id=doc.id,
                    filename=doc.filename,
                    category=doc.category,
                    chunk_id=chunk.id,
                    chunk_index=chunk.chunk_index,
                    page=(chunk.metadata_json or {}).get("page"),
                    score=score,
                    content=chunk.content,
                )
            )

    scored.sort(key=lambda p: p.score, reverse=True)
    return scored[:top_k], provider


def generate_grounded_answer(
    *,
    query: str,
    passages: list[RetrievedPassage],
) -> tuple[str, str]:
    """Produce a grounded answer strictly from retrieved passages with citations.

    Returns `(answer_text, answer_mode)`.
    """
    if not passages:
        return (
            "No relevant passages meeting the confidence threshold were found in the "
            "Enterprise Knowledge Center for this query.",
            "no_match",
        )

    settings = get_settings()
    api_key = settings.OPENAI_API_KEY.strip()
    base_url = settings.OPENAI_BASE_URL.rstrip("/")
    context_blocks = [
        f"[{idx}] Source: {p.filename} (chunk {p.chunk_index}, score {p.score})\n{p.content}"
        for idx, p in enumerate(passages, start=1)
    ]
    joined_context = "\n\n".join(context_blocks)

    if api_key:
        try:
            with httpx.Client(timeout=settings.LLM_TIMEOUT_SECONDS) as client:
                resp = client.post(
                    f"{base_url}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": settings.OPENAI_CHAT_MODEL,
                        "temperature": 0.1,
                        "messages": [
                            {
                                "role": "system",
                                "content": (
                                    "You are the ForgeOps Enterprise Knowledge Agent. "
                                    "Answer the operational question using ONLY the provided "
                                    "source passages. Cite sources inline as [1], [2], etc. "
                                    "If the passages do not contain the answer, state that clearly."
                                ),
                            },
                            {
                                "role": "user",
                                "content": f"Question: {query}\n\nSources:\n{joined_context}",
                            },
                        ],
                    },
                )
                resp.raise_for_status()
                content = resp.json()["choices"][0]["message"]["content"].strip()
                return content, "llm_grounded"
        except Exception as exc:
            if settings.AI_STRICT_MODE:
                raise RuntimeError(f"OpenAI grounded answer failed in strict mode: {exc}") from exc
            logger.warning("OpenAI grounded answer fallback triggered: %s", exc)
    elif settings.AI_STRICT_MODE:
        raise RuntimeError("OPENAI_API_KEY is required when AI_STRICT_MODE=true.")

    # Deterministic grounded extractive summary (used when no OpenAI key is configured)
    lines = ["Grounded findings from Enterprise Knowledge Center:"]
    for idx, p in enumerate(passages, start=1):
        snippet = p.content.replace("\n", " ").strip()
        if len(snippet) > 280:
            snippet = snippet[:277].rstrip() + "..."
        lines.append(f"[{idx}] {p.filename} (chunk {p.chunk_index}, relevance {p.score}): {snippet}")
    return "\n".join(lines), "extractive_grounded"
