"""Embedding generation with OpenAI API and deterministic local fallback."""

import hashlib
import logging
import re

import httpx
import numpy as np

from app.core.config import get_settings
from app.models.knowledge import EMBEDDING_DIMENSIONS

logger = logging.getLogger("forgeops.rag.embeddings")

_TOKEN_RE = re.compile(r"[a-z0-9_]{2,}")


def _local_hash_embed(text: str, dims: int = EMBEDDING_DIMENSIONS) -> list[float]:
    """Deterministic L2-normalized token/bigram feature projection for offline/test use."""
    vec = np.zeros(dims, dtype=np.float32)
    tokens = _TOKEN_RE.findall(text.lower())
    if not tokens:
        vec[0] = 1.0
        return vec.tolist()

    # Unigrams + bigrams weighted via signed feature hashing
    features = list(tokens)
    features.extend(f"{tokens[i]}_{tokens[i + 1]}" for i in range(len(tokens) - 1))

    for feat in features:
        digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
        bucket = int.from_bytes(digest[:4], "little") % dims
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        weight = 1.5 if "_" in feat else 1.0
        vec[bucket] += sign * weight

    norm = float(np.linalg.norm(vec))
    if norm > 0:
        vec = vec / norm
    return vec.tolist()


def embed_texts(texts: list[str]) -> tuple[list[list[float]], str]:
    """Generate embeddings for a list of strings.

    Returns `(vectors, provider_label)` where `provider_label` is
    `"openai"` when `OPENAI_API_KEY` is active, or `"local_deterministic"` otherwise.
    """
    if not texts:
        return [], "local_deterministic"

    settings = get_settings()
    api_key = settings.OPENAI_API_KEY.strip()
    base_url = settings.OPENAI_BASE_URL.rstrip("/")
    if api_key:
        try:
            all_vectors: list[list[float]] = []
            batch_size = 64
            with httpx.Client(timeout=settings.LLM_TIMEOUT_SECONDS) as client:
                for start in range(0, len(texts), batch_size):
                    batch = texts[start : start + batch_size]
                    resp = client.post(
                        f"{base_url}/embeddings",
                        headers={
                            "Authorization": f"Bearer {api_key}",
                            "Content-Type": "application/json",
                        },
                        json={
                            "model": settings.OPENAI_EMBEDDING_MODEL,
                            "input": batch,
                        },
                    )
                    resp.raise_for_status()
                    data = resp.json()["data"]
                    ordered = sorted(data, key=lambda item: item["index"])
                    all_vectors.extend(item["embedding"] for item in ordered)
            return all_vectors, "openai"
        except Exception as exc:
            if settings.AI_STRICT_MODE:
                raise RuntimeError(f"OpenAI embeddings failed in strict mode: {exc}") from exc
            logger.warning(
                "OpenAI embedding call failed (%s); falling back to deterministic embedder.",
                exc,
            )
    elif settings.AI_STRICT_MODE:
        raise RuntimeError("OPENAI_API_KEY is required when AI_STRICT_MODE=true.")

    return [_local_hash_embed(text) for text in texts], "local_deterministic"
