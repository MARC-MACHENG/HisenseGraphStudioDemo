# Changelog

## 0.4.0
- Added 131 supplied Hisense MktDefect name/description pairs as bundled seed data.
- Added explicit `hisense_mkt_defects` collection schema and COSINE AUTOINDEX creation.
- Added REST seed endpoint and standalone `scripts/seed_milvus.py` initializer.
- Removed Milvus/etcd/MinIO from this project's Docker Compose; connects to an existing Milvus service.
- Added RMGS MCP AGS config example for the supplied `gs.siemens-icx.com.cn:8080` Graphmart.
- Added `NAME::<defect-name>` exact-name lookup for dictionary rows without real Hidata IDs; persists the canonical GraphStudio ID after resolution.
- Added frontend seed-index action and clear name-lookup labels.

## 0.2.0
- Replaced local NumPy vector placeholder with Milvus Top-5 index.
- Added configurable OpenAI-compatible Embedding API adapter (Qwen Model Studio defaults).
- Added GraphStudio RMGS MCP SSE/Streamable HTTP client with tool-schema introspection and read-only discovery allowlist.
- Added SPARQL templates for MktDefect -> CaseDefect -> RootCause -> LongTermAction based on the customer-provided field model.
- Added VOC Chinese CSV field mapping, multiple image association, case-insensitive image IDs, and GB18030 decoding.
- Added 0.80 new-defect threshold and human defect confirmation endpoints.
- Added multi-image concurrent YOLO/VLM adapter contracts; per-image failures are isolated and no fake inference is returned.
- Normalized workorder creation to one workorder per selected root cause with its own selected actions.
- Revalidates selected GraphStudio root-cause/action IDs and parent links server-side before workorder creation.
- Added 人/机/料/法/环/测 templates and GBI/SQE choice for 料.
- Added SQLite action validation overlay keyed by graph or local source ID.
- Kept SPARQL UPDATE preview-only.

## 0.4.1
- Block exact-name fallback when GraphStudio resolves one name to multiple distinct MktDefect IDs.
- Return HTTP 409 instead of selecting an arbitrary graph entity.

- Added a standalone Collection-only creator script so schema setup can be validated before embedding/upsert.
