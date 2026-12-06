"""Overlapping text chunker preserving page metadata for citations."""

from dataclasses import dataclass
import re

from app.rag.extractor import ExtractedPage


@dataclass
class TextChunk:
    """Single chunk prepared for embedding and vector indexing."""

    chunk_index: int
    content: str
    metadata: dict


def _normalize_whitespace(text: str) -> str:
    return re.sub(r"[ \t]+", " ", re.sub(r"\r\n?", "\n", text)).strip()


def chunk_pages(
    pages: list[ExtractedPage],
    *,
    chunk_size: int = 800,
    chunk_overlap: int = 120,
) -> list[TextChunk]:
    """Split extracted pages into overlapping character-bounded chunks."""
    if chunk_overlap >= chunk_size:
        raise ValueError("chunk_overlap must be smaller than chunk_size")

    chunks: list[TextChunk] = []
    global_idx = 0

    for page in pages:
        text = _normalize_whitespace(page.text)
        if not text:
            continue

        start = 0
        text_len = len(text)
        while start < text_len:
            end = min(start + chunk_size, text_len)
            if end < text_len:
                # Prefer breaking near sentence or word boundary when possible
                boundary = max(
                    text.rfind("\n", start + chunk_size // 2, end),
                    text.rfind(". ", start + chunk_size // 2, end),
                    text.rfind(" ", start + chunk_size // 2, end),
                )
                if boundary > start:
                    end = boundary + 1

            segment = text[start:end].strip()
            if segment:
                chunks.append(
                    TextChunk(
                        chunk_index=global_idx,
                        content=segment,
                        metadata={"page": page.page_number, "char_count": len(segment)},
                    )
                )
                global_idx += 1

            if end >= text_len:
                break
            start = max(end - chunk_overlap, start + 1)

    return chunks
