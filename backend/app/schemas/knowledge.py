"""Pydantic schemas for Enterprise Knowledge Center document ingestion and RAG queries."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class KnowledgeDocumentResponse(BaseModel):
    """Metadata for an indexed enterprise knowledge document."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    filename: str
    content_type: str
    category: str
    byte_size: int
    sha256_hash: str
    chunk_count: int
    embedding_provider: str
    status: str
    uploaded_by: str | None
    created_at: datetime


class KnowledgeQueryRequest(BaseModel):
    """Semantic search and grounded answer request."""

    query: str = Field(..., min_length=3, max_length=2000)
    top_k: int = Field(default=4, ge=1, le=10)
    category: str | None = Field(default=None, max_length=64)

    @field_validator("query")
    @classmethod
    def validate_non_blank_query(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Query must contain at least 3 non-whitespace characters.")
        return cleaned


class DocumentCitation(BaseModel):
    """Retrieved source passage supporting a grounded answer."""

    document_id: str
    filename: str
    category: str
    chunk_id: str
    chunk_index: int
    page: int | None
    score: float
    passage: str


class KnowledgeQueryResponse(BaseModel):
    """Grounded RAG response with explicit source citations and provider mode."""

    query: str
    answer: str
    answer_mode: Literal["llm_grounded", "extractive_grounded", "no_match"]
    embedding_provider: str
    citations: list[DocumentCitation]
