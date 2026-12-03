import httpx
from app.config.settings import settings


class EmbeddingClient:
    """OpenAI-compatible dense embedding adapter (Qwen Model Studio by default)."""

    async def embed_many(self, texts: list[str], *, is_query: bool = False) -> list[list[float]]:
        if not settings.embedding_api_key:
            raise RuntimeError("EMBEDDING_API_KEY is not configured.")
        if not texts:
            return []
        base = settings.embedding_api_base_url.rstrip("/")
        url = base if base.endswith("/embeddings") else f"{base}/embeddings"
        headers = {"Authorization": f"Bearer {settings.embedding_api_key}", "Content-Type": "application/json"}
        all_vectors: list[list[float]] = []
        # Keep batches at 10 to remain compatible with text-embedding-v4 as well as Qwen 3.7.
        async with httpx.AsyncClient(timeout=settings.embedding_timeout_seconds) as client:
            for offset in range(0, len(texts), 10):
                chunk = texts[offset:offset + 10]
                payload = {
                    "model": settings.embedding_model,
                    "input": chunk if len(chunk) > 1 else chunk[0],
                    "dimensions": settings.embedding_dimensions,
                    "encoding_format": "float",
                }
                response = await client.post(url, json=payload, headers=headers)
                response.raise_for_status()
                body = response.json()
                rows = body.get("data")
                if not isinstance(rows, list) or not rows:
                    raise ValueError("Embedding response has no data[].")
                rows.sort(key=lambda row: row.get("index", 0))
                vectors = [row.get("embedding") for row in rows]
                if len(vectors) != len(chunk) or any(not isinstance(v, list) for v in vectors):
                    raise ValueError("Embedding response count/shape does not match request.")
                for vector in vectors:
                    if len(vector) != settings.embedding_dimensions:
                        raise ValueError(
                            f"Embedding dimension {len(vector)} != configured EMBEDDING_DIMENSIONS "
                            f"{settings.embedding_dimensions}."
                        )
                    all_vectors.append([float(x) for x in vector])
        return all_vectors

    async def embed_query(self, text: str) -> list[float]:
        vectors = await self.embed_many([text], is_query=True)
        return vectors[0]


def clean_text(text: str) -> str:
    import re
    return re.sub(r"\s+", " ", (text or "")).strip()
