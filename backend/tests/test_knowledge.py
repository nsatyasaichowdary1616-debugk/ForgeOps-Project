"""Tests for Enterprise Knowledge Center: TXT/PDF ingestion, chunking, RAG citations, RBAC."""

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import UserRole
from app.models.knowledge import DocumentChunk
from app.services import auth_service


def _login_as(
    client: TestClient,
    db_session: Session,
    *,
    email: str,
    role: UserRole,
) -> str:
    auth_service.create_user(
        db_session,
        email=email,
        full_name=f"Knowledge {role.value}",
        password="StrongPassword123!",
        role=role,
    )
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "StrongPassword123!"},
    )
    assert resp.status_code == 200
    return resp.json()["access_token"]


def _build_minimal_pdf(text: str) -> bytes:
    """Build a minimal valid single-page PDF containing extractable ASCII text."""
    escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    stream = f"BT /F1 12 Tf 72 720 Td ({escaped}) Tj ET".encode("latin-1")
    objects = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        (
            b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n"
        ),
        (
            f"4 0 obj\n<< /Length {len(stream)} >>\nstream\n".encode("latin-1")
            + stream
            + b"\nendstream\nendobj\n"
        ),
        b"5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    ]
    header = b"%PDF-1.4\n"
    offsets = []
    body = bytearray(header)
    for obj in objects:
        offsets.append(len(body))
        body.extend(obj)

    xref_pos = len(body)
    body.extend(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("latin-1"))
    for off in offsets:
        body.extend(f"{off:010d} 00000 n \n".encode("latin-1"))
    body.extend(
        (
            f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
            f"startxref\n{xref_pos}\n%%EOF\n"
        ).encode("latin-1")
    )
    return bytes(body)


def test_txt_upload_semantic_retrieval_and_citations(
    client: TestClient,
    db_session: Session,
) -> None:
    op_token = _login_as(
        client, db_session, email="k_op@forgeops.io", role=UserRole.OPERATOR
    )
    headers = {"Authorization": f"Bearer {op_token}"}

    runbook_text = (
        "PAYMENTS API RUNBOOK\n"
        "When payments-api emits UPSTREAM_502 errors against stripe-gateway, "
        "engineers must first verify stripe-gateway pool saturation, drain the "
        "affected pod, and open an incident ticket before restarting workers.\n\n"
        "PRODUCTION CHANGE POLICY\n"
        "All production incident ticket escalations and pagerduty alerts require "
        "Human Approval Center sign-off from an Approver or Admin."
    ).encode("utf-8")

    upload_resp = client.post(
        "/api/v1/knowledge/documents",
        files={"file": ("payments-runbook.txt", runbook_text, "text/plain")},
        data={"category": "runbook"},
        headers=headers,
    )
    assert upload_resp.status_code == 201
    doc = upload_resp.json()
    assert doc["filename"] == "payments-runbook.txt"
    assert doc["chunk_count"] >= 1
    assert doc["status"] == "indexed"

    # Duplicate content upload must return 409 Conflict
    dup_resp = client.post(
        "/api/v1/knowledge/documents",
        files={"file": ("copy.txt", runbook_text, "text/plain")},
        data={"category": "runbook"},
        headers=headers,
    )
    assert dup_resp.status_code == 409

    # Upload an unrelated document to verify ranking selects the right source
    hr_text = (
        "OFFICE WIFI GUIDE\n"
        "Connect to ForgeOps-Corp SSID using SSO credentials and register your laptop MAC."
    ).encode("utf-8")
    client.post(
        "/api/v1/knowledge/documents",
        files={"file": ("office-wifi.txt", hr_text, "text/plain")},
        data={"category": "it_guide"},
        headers=headers,
    )

    # Semantic RAG query
    query_resp = client.post(
        "/api/v1/knowledge/query",
        json={
            "query": "How should we handle payments-api UPSTREAM_502 stripe-gateway errors?",
            "top_k": 3,
        },
        headers=headers,
    )
    assert query_resp.status_code == 200
    body = query_resp.json()
    assert len(body["citations"]) >= 1
    top_citation = body["citations"][0]
    assert top_citation["filename"] == "payments-runbook.txt"
    assert "UPSTREAM_502" in top_citation["passage"]
    assert "payments-runbook.txt" in body["answer"]


def test_pdf_ingestion_unsupported_extension_and_delete_cascade(
    client: TestClient,
    db_session: Session,
) -> None:
    approver_token = _login_as(
        client, db_session, email="k_approver@forgeops.io", role=UserRole.APPROVER
    )
    viewer_token = _login_as(
        client, db_session, email="k_viewer@forgeops.io", role=UserRole.VIEWER
    )
    approver_headers = {"Authorization": f"Bearer {approver_token}"}

    # Viewer cannot upload documents
    viewer_upload = client.post(
        "/api/v1/knowledge/documents",
        files={"file": ("policy.txt", b"Policy content", "text/plain")},
        headers={"Authorization": f"Bearer {viewer_token}"},
    )
    assert viewer_upload.status_code == 403

    # Unsupported extension (.exe) is rejected with 422
    bad_ext = client.post(
        "/api/v1/knowledge/documents",
        files={"file": ("malware.exe", b"MZbinary", "application/octet-stream")},
        headers=approver_headers,
    )
    assert bad_ext.status_code == 422

    # Valid PDF upload & extraction
    pdf_bytes = _build_minimal_pdf(
        "TLS Certificate Policy: edge-proxy certificates expiring within 72 hours require renewal."
    )
    pdf_resp = client.post(
        "/api/v1/knowledge/documents",
        files={"file": ("tls-policy.pdf", pdf_bytes, "application/pdf")},
        data={"category": "policy"},
        headers=approver_headers,
    )
    assert pdf_resp.status_code == 201
    pdf_doc = pdf_resp.json()
    assert pdf_doc["filename"] == "tls-policy.pdf"
    assert pdf_doc["chunk_count"] == 1

    # Query finds the PDF passage with page=1
    q_resp = client.post(
        "/api/v1/knowledge/query",
        json={"query": "edge-proxy TLS certificate renewal policy"},
        headers={"Authorization": f"Bearer {viewer_token}"},
    )
    assert q_resp.status_code == 200
    assert q_resp.json()["citations"][0]["filename"] == "tls-policy.pdf"
    assert q_resp.json()["citations"][0]["page"] == 1

    # Delete cascades DocumentChunks
    del_resp = client.delete(
        f"/api/v1/knowledge/documents/{pdf_doc['id']}",
        headers=approver_headers,
    )
    assert del_resp.status_code == 204
    remaining_chunks = (
        db_session.query(DocumentChunk)
        .filter(DocumentChunk.document_id == pdf_doc["id"])
        .count()
    )
    assert remaining_chunks == 0
