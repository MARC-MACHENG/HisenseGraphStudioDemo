# Hisense Quality Root Cause Analysis POC — v0.4

This project includes a Next.js desktop workflow UI and a FastAPI backend. It connects to **an already-running Milvus instance** and an independently running **RMGS MCP Server**. It does not install or launch Milvus, etcd, or MinIO.

## 1. What changed in v0.4

- Added the supplied 131-row Hisense MktDefect name/description dictionary at `backend/data/hisense_mkt_defects_seed.json`.
- Added an explicit Milvus schema/index creator for collection `hisense_mkt_defects`.
- Added `POST /api/defects/index/seed` and `backend/scripts/seed_milvus.py` to embed and load the bundled dictionary.
- Changed Docker Compose to use your existing Milvus endpoint rather than creating a second Milvus stack.
- Added the supplied AGS host/port/Graphmart config template for RMGS MCP Server.
- Added exact-name GraphStudio lookup for seed rows whose real Hidata `MktDefect.id` was not included in the supplied table.
- Added a front-end button: **初始化海信缺陷字典（131 条）**.

## 2. Architecture and connection roles

```text
Next.js frontend :3000
       |
       v
FastAPI backend :8001
       |---------------------------> Existing Milvus :19530
       |                             Collection: hisense_mkt_defects
       |
       v
RMGS MCP Server :8000/sse
       |
       v
AGS gs.siemens-icx.com.cn:8080
Graphmart 2ec7910e75ed4aca9071763c600cc253
```

There are two separate configuration layers:

1. `graphstudio/ags-config.json` is read by the RMGS MCP Server. It describes the AGS server host, port, credentials, and Graphmart.
2. `backend/.env` tells FastAPI where the MCP SSE endpoint is. FastAPI does not connect directly to the AGS host.

## 3. Configure RMGS MCP Server

Copy the template:

```powershell
Copy-Item graphstudio/ags-config.example.json graphstudio/ags-config.json
```

The template already contains the supplied connection values:

```json
{
  "servers": {
    "my-server": {
      "host": "gs.siemens-icx.com.cn",
      "port": 8080,
      "username": "",
      "password": "${AGS_PASSWORD}",
      "graphmart_uri": "http://cambridgesemantics.com/Graphmart/2ec7910e75ed4aca9071763c600cc253",
      "default": true
    }
  }
}
```

The username stays blank to match the example you provided. Fill it locally if AGS requires one. Set the password in the environment rather than committing a real credential.

PowerShell:

```powershell
$env:AGS_PASSWORD = "<your-AGS-password>"
pip install siemens-graph-studio-mcp-server
siemens-graph-studio-mcp-server --config graphstudio/ags-config.json --mode explore --transport sse --port 8000
```

Keep RMGS MCP in `--mode explore`. The POC only uses the `execute_sparql_query` read tool and read-only discovery tools.

## 4. Configure FastAPI and the existing Milvus

Copy the environment template:

```powershell
Copy-Item backend/.env.example backend/.env
```

Set `MILVUS_URI` according to where the existing Milvus service is reachable:

| Backend runtime | Example `MILVUS_URI` |
|---|---|
| Backend runs directly on host | `http://localhost:19530` |
| Backend in Docker Desktop, Milvus publishes port 19530 on host | `http://host.docker.internal:19530` |
| Both containers attached to the same user-created Docker network | `http://<existing-milvus-container-name>:19530` |

Do not use `http://milvus:19530` unless the existing Milvus container is actually named `milvus` and shares a Docker network with this project's backend.

For GraphStudio MCP:

| Backend runtime | Example `GRAPHSTUDIO_MCP_URL` |
|---|---|
| Backend runs directly on host | `http://localhost:8000/sse` |
| Backend in Docker Desktop, RMGS MCP runs on host | `http://host.docker.internal:8000/sse` |
| RMGS MCP on another reachable machine | `http://<mcp-host>:8000/sse` |

The Qwen Embedding defaults are configurable:

```dotenv
EMBEDDING_API_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
EMBEDDING_API_KEY=your-api-key
EMBEDDING_MODEL=qwen3.7-text-embedding
EMBEDDING_DIMENSIONS=1024
MILVUS_COLLECTION=hisense_mkt_defects
MILVUS_TOP_K=5
DEFECT_SIMILARITY_THRESHOLD=0.80
EMBEDDING_NAME_WEIGHT=0.65
```

`qwen3.7-text-embedding` supports 1024 dimensions; use the same model and dimensions for dictionary indexing and complaint queries. Model availability and regional base URL depend on the Model Studio region/account.

## 5. Create `hisense_mkt_defects` and seed the 131 defect rows

### Option A — Start FastAPI, then call the initialization endpoint

```http
POST http://localhost:8001/api/defects/index/seed
```

This endpoint:

1. Loads `backend/data/hisense_mkt_defects_seed.json`.
2. Creates embeddings from `缺陷名称 + 缺陷描述` using the configured Qwen model.
3. Creates Milvus collection `hisense_mkt_defects` if it does not exist, with a primary key, scalar metadata fields, a `FLOAT_VECTOR` field, and a COSINE `AUTOINDEX`.
4. Upserts the 131 records using stable primary keys and loads the collection.

If the collection already exists with a compatible schema, the endpoint updates/inserts the supplied seed rows without dropping unrelated records. Use the GraphStudio rebuild endpoint only when you explicitly intend to replace the entire dictionary snapshot.

### Option B — Create the Collection only (no Embedding request)

From the `backend` directory:

```powershell
python scripts/create_hisense_mkt_defects_collection.py
```

This creates the schema and COSINE vector index on the existing Milvus server. If the Collection already exists, it reports the current status and leaves its data unchanged.

### Option C — Create and seed with the standalone script

From the `backend` directory:

```powershell
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
Copy-Item .env.example .env
# Edit .env: MILVUS_URI, EMBEDDING_API_KEY, and other settings
python scripts/seed_milvus.py
```

The script connects to the existing Milvus service; it does not install or start Milvus.

### Collection schema

| Field | Milvus type | Purpose |
|---|---|---|
| `id` | VARCHAR primary key | True Hidata ID where supplied; otherwise stable local seed key |
| `code` | VARCHAR | True MktDefect ID/code; empty when not supplied |
| `name` | VARCHAR | Market defect name |
| `description` | VARCHAR | Market defect description (`desc`) |
| `status` | VARCHAR | Status metadata when supplied |
| `classification` | VARCHAR | Classification metadata when supplied |
| `appearance_detection` | VARCHAR | Appearance detection metadata when supplied |
| `source_type` | VARCHAR | `provided_seed` or `graphstudio` |
| `vector` | FLOAT_VECTOR | Embedding of `缺陷名称：{name}。缺陷描述：{desc}` |

The collection uses COSINE similarity and an AUTOINDEX vector index. The configured vector dimension must match the Embedding model output.

## 6. Important ID limitation in the supplied dictionary

Your latest table provided **131 name/description pairs but no `id` column**. In earlier sample rows, three true MktDefect IDs were available, so those are retained:

- `BXGZYY0182002` — 缺脚轮（可调底脚、压机托板滚轮）
- `BXGZYY0237004` — 箱体溢料
- `BXGZYY0325001` — 回气管碰箱体

For the other 128 rows, the seed file creates deterministic local Milvus primary keys such as `seed-<hash>`; these are **not Hidata IDs**. After an operator confirms one of those candidates, the backend queries GraphStudio by exact `MktDefect.name`, then uses the actual GraphStudio `MktDefect.id` returned by the graph query to join CaseDefect. That canonical ID is persisted back to the selected complaint before root-cause creation or Flush preview, so the internal `NAME::` lookup token is never written into `CaseDefect.mktDefectId`. The UI shows “按缺陷名称定位” rather than presenting the local seed key as a real code. If GraphStudio returns more than one MktDefect with the same name, the API returns HTTP 409 and blocks root-cause/work-order progression instead of arbitrarily choosing one record.

For a production-quality dictionary refresh, export `MktDefect.id/name/desc/status` from GraphStudio and use **从 GraphStudio 重建索引** or the CSV/JSON import endpoint. That makes all candidates use true Hidata IDs and avoids name ambiguity.

## 7. GraphStudio ontology mapping

The real RDF Class and Property IRIs still need to be filled into `backend/app/config/ontology_mapping.json` using MCP discovery results. Table column names alone do not reveal their RDF IRIs. The relationship query uses the customer-provided `CaseDefect.mktDefectId`, `rootCauseId`, and `longActionId` fields. Department, Role, and Position are not used in this POC.

Useful API endpoints:

- `GET /api/graph/mcp/tools`
- `POST /api/graph/mcp/discovery`
- `POST /api/graph/mcp/query`
- `POST /api/defects/index/seed`
- `POST /api/defects/index/rebuild`

## 8. Start the POC

### Docker Compose

After `backend/.env` is configured and the RMGS MCP process is reachable from Docker:

```bash
docker compose up -d --build
```

This Compose file starts **only FastAPI and Next.js**. It does not define Milvus, etcd, or MinIO services.

- Frontend: http://localhost:3000
- Backend Swagger: http://localhost:8001/docs

### Local development

Backend (from `backend/`):

```bash
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8001 --reload
```

Frontend (from `frontend/`):

```bash
npm install
npm run dev
```

## 9. Functional sequence

1. Upload VOC CSV and zero or more images.
2. Run text matching: tier-3 defect name + tier-4 label + user utterance; retrieve Top-5 from Milvus.
3. Similarity below 0.80 is marked as a new/unmatched defect; the system does not auto-confirm it.
4. Human confirms a candidate. Candidates without a Hidata ID are carried forward as `NAME::<MktDefect.name>` and looked up by exact name in GraphStudio.
5. YOLO/VLM is called only when images exist and URLs are configured; no local inference is fabricated.
6. GraphStudio queries MktDefect → CaseDefect → RootCause / LongTermAction.
7. Human selects root causes and their corresponding actions; new entities enter SQLite only.
8. Work orders are generated by root-cause dimension and their results are manually submitted.
9. Flush produces a SPARQL UPDATE preview only; it never executes a write.

## 10. Files added/updated in v0.4

- `backend/data/hisense_mkt_defects_seed.json` — 131 user-supplied defect name/description records.
- `backend/scripts/seed_milvus.py` — standalone collection initializer/seeder.
- `backend/app/services/vector_search.py` — explicit collection schema, index, insert, Top-5 search.
- `backend/app/routers/api.py` — `POST /api/defects/index/seed`.
- `graphstudio/ags-config.example.json` — supplied AGS connection configuration.
- `graphstudio/README.md` — RMGS MCP setup and connection roles.
- `docker-compose.yml` — backend/frontend only; uses existing Milvus.
- `frontend` — seed dictionary button and name-resolution label.
