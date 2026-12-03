from __future__ import annotations

import hashlib
from typing import Any
from pymilvus import DataType, MilvusClient
from app.config.settings import settings
from app.clients.embedding import EmbeddingClient


class DefectVectorIndex:
    """Milvus collection manager for the Hisense MktDefect dictionary."""

    def __init__(self):
        self.embedding = EmbeddingClient()
        self._client: MilvusClient | None = None

    def client(self) -> MilvusClient:
        if self._client is None:
            kwargs: dict[str, Any] = {"uri": settings.milvus_uri}
            if settings.milvus_token:
                kwargs["token"] = settings.milvus_token
            self._client = MilvusClient(**kwargs)
        return self._client

    @staticmethod
    def _stable_id(item: dict[str, Any]) -> str:
        supplied_id = str(item.get("id") or item.get("code") or "").strip()
        if supplied_id:
            return supplied_id
        source = f"{item.get('name', '')}\0{item.get('desc') or item.get('description') or ''}"
        return "seed-" + hashlib.sha1(source.encode("utf-8")).hexdigest()[:20]

    @staticmethod
    def document_text(item: dict[str, Any]) -> str:
        name = str(item.get("name") or "").strip()
        desc = str(item.get("description") or item.get("desc") or "").strip()
        return f"缺陷名称：{name}。缺陷描述：{desc}".strip("。 ")

    def ensure_collection(self) -> None:
        """Create hisense_mkt_defects with explicit scalar/vector schema and COSINE index."""
        client = self.client()
        if client.has_collection(settings.milvus_collection):
            return

        schema = client.create_schema(auto_id=False, enable_dynamic_field=False)
        schema.add_field(field_name="id", datatype=DataType.VARCHAR, is_primary=True, max_length=256)
        schema.add_field(field_name="code", datatype=DataType.VARCHAR, max_length=256)
        schema.add_field(field_name="name", datatype=DataType.VARCHAR, max_length=512)
        schema.add_field(field_name="description", datatype=DataType.VARCHAR, max_length=2048)
        schema.add_field(field_name="status", datatype=DataType.VARCHAR, max_length=64)
        schema.add_field(field_name="classification", datatype=DataType.VARCHAR, max_length=256)
        schema.add_field(field_name="appearance_detection", datatype=DataType.VARCHAR, max_length=64)
        schema.add_field(field_name="source_type", datatype=DataType.VARCHAR, max_length=64)
        schema.add_field(
            field_name="vector",
            datatype=DataType.FLOAT_VECTOR,
            dim=settings.embedding_dimensions,
        )

        index_params = client.prepare_index_params()
        index_params.add_index(
            field_name="vector",
            index_type="AUTOINDEX",
            metric_type="COSINE",
        )
        client.create_collection(
            collection_name=settings.milvus_collection,
            schema=schema,
            index_params=index_params,
        )
        client.load_collection(settings.milvus_collection)

    async def rebuild(self, defects: list[dict[str, Any]], *, replace_existing: bool = True) -> dict[str, Any]:
        """Index GraphStudio/seed records. Seed mode upserts; rebuild mode replaces the collection."""
        if not defects:
            raise ValueError("No MktDefect records supplied; existing Milvus index was not changed.")

        valid: list[dict[str, Any]] = []
        seen_ids: set[str] = set()
        for raw in defects:
            if not isinstance(raw, dict):
                continue
            item = dict(raw)
            name = str(item.get("name") or "").strip()
            if not name:
                continue
            item["name"] = name
            item["description"] = str(item.get("description") or item.get("desc") or "").strip()
            item["id"] = self._stable_id(item)
            if item["id"] in seen_ids:
                raise ValueError(f"Duplicate MktDefect ID in import: {item['id']}")
            seen_ids.add(item["id"])
            # A true Hidata code is different from the deterministic local Milvus primary key.
            item["code"] = str(item.get("code") or (item.get("id") if not item.get("id", "").startswith("seed-") else "")).strip()
            valid.append(item)

        if not valid:
            raise ValueError("Defect dictionary requires at least one non-empty name field.")

        # For the non-destructive seed path, create the Collection before calling the
        # external Embedding API. If Embedding is temporarily unavailable, the empty
        # Collection still exists and can be populated on the next retry.
        if not replace_existing:
            self.ensure_collection()

        texts = [self.document_text(item) for item in valid]
        vectors = await self.embedding.embed_many(texts)
        if len(vectors) != len(valid):
            raise RuntimeError("Embedding response count does not match the number of defect records.")

        client = self.client()
        if replace_existing and client.has_collection(settings.milvus_collection):
            client.drop_collection(settings.milvus_collection)
        self.ensure_collection()

        rows = []
        for item, vector in zip(valid, vectors):
            rows.append({
                "id": item["id"],
                "code": item["code"],
                "name": item["name"],
                "description": item["description"],
                "status": str(item.get("status") or ""),
                "classification": str(item.get("classification") or ""),
                "appearance_detection": str(item.get("appearance_detection") or item.get("appearanceDetection") or ""),
                "source_type": str(item.get("source_type") or "graphstudio"),
                "vector": vector,
            })

        for start in range(0, len(rows), 500):
            batch = rows[start:start + 500]
            if replace_existing:
                client.insert(collection_name=settings.milvus_collection, data=batch)
            else:
                # Stable primary keys make initialization repeatable without dropping existing Milvus data.
                client.upsert(collection_name=settings.milvus_collection, data=batch)
        client.load_collection(settings.milvus_collection)
        return {
            "indexed_count": len(rows),
            "collection": settings.milvus_collection,
            "embedding_model": settings.embedding_model,
            "embedding_dimensions": settings.embedding_dimensions,
            "records_with_graph_codes": sum(1 for item in valid if item["code"]),
            "records_resolved_by_name": sum(1 for item in valid if not item["code"]),
        }

    def _search_vector(self, vector: list[float], top_k: int) -> list[dict[str, Any]]:
        self.ensure_collection()
        self.client().load_collection(settings.milvus_collection)
        response = self.client().search(
            collection_name=settings.milvus_collection,
            data=[vector],
            limit=top_k,
            search_params={"metric_type": "COSINE", "params": {}},
            output_fields=[
                "code", "name", "description", "status", "classification",
                "appearance_detection", "source_type",
            ],
        )
        hits = response[0] if response else []
        candidates = []
        for hit in hits:
            entity = hit.get("entity") or {}
            name = str(entity.get("name") or "")
            graph_code = str(entity.get("code") or "").strip()
            # The supplied dictionary has no true Hidata IDs for most rows. Those records
            # are resolved against MktDefect.name in GraphStudio after human confirmation.
            lookup_key = graph_code if graph_code else f"NAME::{name}"
            candidates.append({
                "id": str(hit.get("id") or ""),
                "code": lookup_key,
                "graph_code_available": bool(graph_code),
                "lookup_mode": "id" if graph_code else "name",
                "name": name,
                "description": entity.get("description", ""),
                "status": entity.get("status", ""),
                "classification": entity.get("classification", ""),
                "appearance_detection": entity.get("appearance_detection", ""),
                "source_type": entity.get("source_type", ""),
                "similarity": float(hit.get("distance", 0.0)),
            })
        return candidates

    async def search(self, query_text: str, top_k: int | None = None) -> dict[str, Any]:
        vector = await self.embedding.embed_query(query_text)
        candidates = self._search_vector(vector, top_k or settings.milvus_top_k)
        if not candidates:
            raise RuntimeError(f"Milvus collection '{settings.milvus_collection}' is empty. Run the seed endpoint or index rebuild.")
        return self._finalize(candidates)

    async def search_by_fields(self, defect_name: str, defect_description: str,
                               top_k: int | None = None) -> dict[str, Any]:
        """Retrieve separately by defect name and VOC utterance, then weighted-rank Top-K."""
        name_text = (defect_name or "").strip()
        description_text = (defect_description or "").strip()
        texts = [text for text in (name_text, description_text) if text]
        if not texts:
            raise ValueError("At least a defect name or defect description is required.")
        vectors = await self.embedding.embed_many(texts)
        results: dict[str, dict[str, Any]] = {}
        cursor = 0
        name_results: list[dict[str, Any]] = []
        description_results: list[dict[str, Any]] = []
        if name_text:
            name_results = self._search_vector(vectors[cursor], top_k or settings.milvus_top_k)
            cursor += 1
        if description_text:
            description_results = self._search_vector(vectors[cursor], top_k or settings.milvus_top_k)

        for item in name_results:
            results[item["id"]] = {**item, "name_similarity": item["similarity"], "description_similarity": None}
        for item in description_results:
            current = results.setdefault(item["id"], {**item, "name_similarity": None, "description_similarity": None})
            current["description_similarity"] = item["similarity"]
            if item["similarity"] > current["similarity"]:
                for key in ("code", "graph_code_available", "lookup_mode", "name", "description", "status", "classification", "appearance_detection", "source_type"):
                    current[key] = item.get(key)

        name_weight = settings.embedding_name_weight if name_text and description_text else (1.0 if name_text else 0.0)
        desc_weight = 1.0 - name_weight if name_text and description_text else (1.0 if description_text else 0.0)
        if not results:
            raise RuntimeError(f"Milvus collection '{settings.milvus_collection}' is empty. Run the seed endpoint or index rebuild.")

        for item in results.values():
            ns = item.get("name_similarity")
            ds = item.get("description_similarity")
            # A candidate missing from one Top-K list is not assigned a fabricated zero score.
            if ns is None:
                item["similarity"] = float(ds or 0.0)
            elif ds is None:
                item["similarity"] = float(ns or 0.0)
            else:
                item["similarity"] = float(ns) * name_weight + float(ds) * desc_weight
        ranked = sorted(results.values(), key=lambda item: item["similarity"], reverse=True)
        return self._finalize(ranked[:(top_k or settings.milvus_top_k)])

    @staticmethod
    def _finalize(candidates: list[dict[str, Any]]) -> dict[str, Any]:
        if not candidates:
            raise RuntimeError("No candidates returned from Milvus.")
        best = candidates[0]
        matched = best["similarity"] >= settings.defect_similarity_threshold
        return {
            "candidates": candidates,
            "best_candidate": best,
            "is_new_defect": not matched,
            "threshold": settings.defect_similarity_threshold,
            "recommended_code": best["code"] if matched else None,
            "recommended_name": best["name"] if matched else None,
            "name_weight": settings.embedding_name_weight,
        }

    def health(self) -> dict[str, Any]:
        client = self.client()
        exists = client.has_collection(settings.milvus_collection)
        count = None
        if exists:
            try:
                stats = client.get_collection_stats(settings.milvus_collection)
                count = int(stats.get("row_count", 0))
            except Exception:
                count = None
        return {
            "connected": True,
            "collection_exists": exists,
            "collection": settings.milvus_collection,
            "uri": settings.milvus_uri,
            "row_count": count,
        }


defect_index = DefectVectorIndex()
