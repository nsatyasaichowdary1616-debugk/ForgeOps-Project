"""Document text extraction for PDF and TXT enterprise knowledge files."""

from dataclasses import dataclass
import io
from pathlib import Path

from fastapi import HTTPException, status
from pypdf import PdfReader

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_PDF_PAGES = 250
ALLOWED_EXTENSIONS = {".pdf", ".txt", ".md"}


@dataclass
class ExtractedPage:
    """Text extracted from a logical page or section."""

    page_number: int
    text: str


def extract_document_pages(filename: str, raw_bytes: bytes) -> list[ExtractedPage]:
    """Validate file type, magic header/content, and size before extracting pages."""
    if not raw_bytes:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Uploaded file is empty.",
        )
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="File exceeds maximum 10 MB upload limit.",
        )

    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Unsupported file format. Only PDF and TXT/MD files are allowed.",
        )

    if ext == ".pdf":
        if not raw_bytes.lstrip().startswith(b"%PDF-"):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Invalid PDF file signature.",
            )
        try:
            reader = PdfReader(io.BytesIO(raw_bytes))
            page_count = len(reader.pages)
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Failed to parse PDF document: {exc}",
            ) from exc

        if page_count > MAX_PDF_PAGES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"PDF exceeds maximum supported limit of {MAX_PDF_PAGES} pages.",
            )

        pages: list[ExtractedPage] = []
        for idx, page in enumerate(reader.pages, start=1):
            text = (page.extract_text() or "").strip()
            if text:
                pages.append(ExtractedPage(page_number=idx, text=text))

        if not pages:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="No extractable text found in PDF document.",
            )
        return pages

    # TXT / Markdown decoding: reject binary payloads containing NUL bytes
    if b"\x00" in raw_bytes[:8192]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Binary content is not allowed in text/markdown uploads.",
        )
    try:
        decoded = raw_bytes.decode("utf-8")
    except UnicodeDecodeError:
        decoded = raw_bytes.decode("latin-1", errors="replace")

    cleaned = decoded.strip()
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Text document contains no readable content.",
        )
    return [ExtractedPage(page_number=1, text=cleaned)]
