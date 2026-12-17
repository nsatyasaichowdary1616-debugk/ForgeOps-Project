"""Enterprise Knowledge Center REST endpoints (upload, list, delete, RAG query)."""

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.rate_limit import rate_limit
from app.core.security import UserRole, get_current_user, require_roles
from app.models.knowledge import KnowledgeDocument
from app.models.user import User
from app.rag.extractor import MAX_UPLOAD_BYTES
from app.schemas.knowledge import (
    KnowledgeDocumentResponse,
    KnowledgeQueryRequest,
    KnowledgeQueryResponse,
)
from app.services import knowledge_service

router = APIRouter(prefix="/knowledge", tags=["Enterprise Knowledge Center"])
_rag_rate_limit = rate_limit("rag_query", lambda s: s.RATE_LIMIT_EXECUTION_PER_MINUTE)


@router.post(
    "/documents",
    response_model=KnowledgeDocumentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload and index a PDF or TXT enterprise document",
)
async def upload_document(
    file: UploadFile = File(...),
    category: str = Form(default="runbook", max_length=64),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.OPERATOR, UserRole.APPROVER, UserRole.ADMIN)
    ),
) -> KnowledgeDocument:
    """Extract text, chunk, generate embeddings, and store document vectors."""
    chunks: list[bytes] = []
    total_size = 0
    while True:
        part = await file.read(65536)
        if not part:
            break
        total_size += len(part)
        if total_size > MAX_UPLOAD_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail="File exceeds maximum 10 MB upload limit.",
            )
        chunks.append(part)

    raw_bytes = b"".join(chunks)
    return knowledge_service.ingest_document(
        db,
        filename=file.filename or "document.txt",
        content_type=file.content_type or "application/octet-stream",
        raw_bytes=raw_bytes,
        category=category,
        current_user=current_user,
    )


@router.get(
    "/documents",
    response_model=list[KnowledgeDocumentResponse],
    summary="List indexed enterprise knowledge documents",
)
def list_documents(
    category: str | None = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> list[KnowledgeDocument]:
    """Return uploaded and indexed documents."""
    return knowledge_service.list_documents(
        db,
        category=category,
        skip=skip,
        limit=limit,
    )


@router.get(
    "/documents/{document_id}",
    response_model=KnowledgeDocumentResponse,
    summary="Get knowledge document metadata",
)
def get_document(
    document_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> KnowledgeDocument:
    """Return metadata for a specific indexed document."""
    return knowledge_service.get_document_by_id(db, document_id)


@router.delete(
    "/documents/{document_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a knowledge document and its vector chunks",
)
def delete_document(
    document_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.APPROVER, UserRole.ADMIN)),
) -> None:
    """Remove a document and all associated vector chunks."""
    knowledge_service.delete_document(
        db,
        document_id=document_id,
        current_user=current_user,
    )


@router.post(
    "/query",
    response_model=KnowledgeQueryResponse,
    summary="Perform semantic RAG query with grounded citations",
    dependencies=[Depends(_rag_rate_limit)],
)
def query_knowledge(
    payload: KnowledgeQueryRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> KnowledgeQueryResponse:
    """Retrieve relevant passages and return a grounded answer with document citations."""
    return knowledge_service.query_knowledge_center(
        db,
        query_text=payload.query,
        top_k=payload.top_k,
        category=payload.category,
        current_user=current_user,
    )
