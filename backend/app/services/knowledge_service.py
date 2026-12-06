"""Service layer for document ingestion, vector indexing, and grounded RAG queries."""

import hashlib
import logging
from pathlib import Path

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.knowledge import DocumentChunk, KnowledgeDocument
from app.models.user import User
from app.rag.chunker import chunk_pages
from app.rag.embeddings import embed_texts
from app.rag.extractor import extract_document_pages
from app.rag.retriever import generate_grounded_answer, retrieve_relevant_passages
from app.schemas.knowledge import DocumentCitation, KnowledgeQueryResponse
from app.services import audit_service

logger = logging.getLogger("forgeops.knowledge")


def ingest_document(
    db: Session,
    *,
    filename: str,
    content_type: str,
    raw_bytes: bytes,
    category: str = "runbook",
    current_user: User | None = None,
) -> KnowledgeDocument:
    """Extract, chunk, embed, and persist a PDF/TXT document."""
    safe_name = Path(filename or "document.txt").name
    file_hash = hashlib.sha256(raw_bytes).hexdigest()

    existing = (
        db.query(KnowledgeDocument)
        .filter(KnowledgeDocument.sha256_hash == file_hash)
        .first()
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Document '{existing.filename}' with identical content is already indexed.",
        )

    pages = extract_document_pages(safe_name, raw_bytes)
    chunks = chunk_pages(pages)
    if not chunks:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Document yielded zero indexable text chunks.",
        )

    vectors, provider = embed_texts([chunk.content for chunk in chunks])

    doc = KnowledgeDocument(
        filename=safe_name,
        content_type=content_type or "application/octet-stream",
        category=category.strip().lower() or "runbook",
        byte_size=len(raw_bytes),
        sha256_hash=file_hash,
        chunk_count=len(chunks),
        embedding_provider=provider,
        status="indexed",
        uploaded_by=current_user.id if current_user else None,
    )
    db.add(doc)
    db.flush()

    for chunk, vector in zip(chunks, vectors, strict=True):
        db.add(
            DocumentChunk(
                document_id=doc.id,
                chunk_index=chunk.chunk_index,
                content=chunk.content,
                metadata_json=chunk.metadata,
                embedding=vector,
            )
        )

    audit_service.record_event(
        db,
        event_type="knowledge.document_ingested",
        resource_type="knowledge",
        resource_id=doc.id,
        actor_id=current_user.id if current_user else None,
        actor_email=current_user.email if current_user else "system",
        details={
            "filename": doc.filename,
            "category": doc.category,
            "chunk_count": doc.chunk_count,
            "embedding_provider": provider,
        },
        commit=False,
    )
    db.commit()
    db.refresh(doc)
    logger.info(
        "Indexed document id=%s filename=%s chunks=%d provider=%s",
        doc.id,
        doc.filename,
        doc.chunk_count,
        provider,
    )
    return doc


def list_documents(
    db: Session,
    *,
    category: str | None = None,
    skip: int = 0,
    limit: int = 50,
) -> list[KnowledgeDocument]:
    """List indexed enterprise knowledge documents."""
    query = db.query(KnowledgeDocument)
    if category:
        query = query.filter(KnowledgeDocument.category == category.strip().lower())
    return (
        query.order_by(KnowledgeDocument.created_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )


def get_document_by_id(db: Session, document_id: str) -> KnowledgeDocument:
    """Fetch a knowledge document or raise 404."""
    doc = db.query(KnowledgeDocument).filter(KnowledgeDocument.id == document_id).first()
    if doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Knowledge document not found.",
        )
    return doc


def delete_document(
    db: Session,
    *,
    document_id: str,
    current_user: User,
) -> None:
    """Delete a knowledge document and cascade-remove its vector chunks."""
    doc = get_document_by_id(db, document_id)
    filename = doc.filename
    db.delete(doc)
    audit_service.record_event(
        db,
        event_type="knowledge.document_deleted",
        resource_type="knowledge",
        resource_id=document_id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        details={"filename": filename},
        commit=False,
    )
    db.commit()


def query_knowledge_center(
    db: Session,
    *,
    query_text: str,
    top_k: int = 4,
    category: str | None = None,
    current_user: User | None = None,
) -> KnowledgeQueryResponse:
    """Execute semantic retrieval and build a grounded answer with citations."""
    cleaned_category = category.strip().lower() if category else None
    passages, provider = retrieve_relevant_passages(
        db,
        query=query_text.strip(),
        top_k=top_k,
        category=cleaned_category,
    )
    answer, answer_mode = generate_grounded_answer(
        query=query_text.strip(),
        passages=passages,
    )

    if current_user is not None:
        audit_service.record_event(
            db,
            event_type="knowledge.queried",
            resource_type="knowledge",
            actor_id=current_user.id,
            actor_email=current_user.email,
            details={
                "query_length": len(query_text.strip()),
                "match_count": len(passages),
                "answer_mode": answer_mode,
            },
        )

    citations = [
        DocumentCitation(
            document_id=p.document_id,
            filename=p.filename,
            category=p.category,
            chunk_id=p.chunk_id,
            chunk_index=p.chunk_index,
            page=p.page,
            score=p.score,
            passage=p.content,
        )
        for p in passages
    ]

    return KnowledgeQueryResponse(
        query=query_text.strip(),
        answer=answer,
        answer_mode=answer_mode,
        embedding_provider=provider,
        citations=citations,
    )
