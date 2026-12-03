# API Specification v0.2

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/voc/upload` | Import VOC CSV + multiple images |
| GET | `/api/voc/list` | Complaint list |
| GET | `/api/voc/{complaint_id}` | Complaint detail and original CSV fields |
| GET | `/api/voc/{complaint_id}/images/{image_index}` | Serve an uploaded complaint image for the UI |
| POST | `/api/defects/index/seed` | Create `hisense_mkt_defects` if missing; upsert bundled 131-row seed dictionary |
| POST | `/api/defects/index/rebuild` | Query GraphStudio MktDefect and rebuild Milvus index |
| POST | `/api/defects/index/import` | Import a real MktDefect CSV/JSON export to Milvus |
| POST | `/api/workflow/step1` | Milvus Top-5 text classification |
| POST | `/api/workflow/confirm-defect` | Human confirms text-side MktDefect.id |
| POST | `/api/workflow/step2` | Remote YOLO/VLM or no-image skip/fallback |
| POST | `/api/workflow/confirm-final-defect` | Human confirms final MktDefect.id |
| POST | `/api/workflow/step3-query-graph` | Query GraphStudio by Hidata ID or exact defect name; persist resolved Hidata ID to complaint |
| GET | `/api/graph/mcp/tools` | Inspect MCP tool schemas |
| POST | `/api/graph/mcp/discovery` | Call read-only ontology discovery tools |
| POST | `/api/buffer/root-cause/add` | Add manual root cause to SQLite |
| POST | `/api/buffer/action/add` | Add manual action to SQLite |
| GET | `/api/buffer/get-buffer-entities` | Read local buffer and validation overlay |
| POST | `/api/workflow/generate-workorder` | Generate simulated MOM orders per selected root cause |
| GET | `/api/workorder/{work_order_no}` | Workorder detail |
| POST | `/api/workorder/{work_order_no}/submit-result` | Submit pass/pending/fail |
| GET | `/api/graph/validation-status` | Read graph-node state overlay |
| POST | `/api/graph/generate-flush-sparql` | Generate preview only; never executes |
| GET | `/api/debug/mcp/latest-sparql` | Latest SPARQL |
| GET | `/api/debug/multimodal/latest-request` | Latest remote inference trace |
| GET | `/api/health/integrations` | Integration configuration and Milvus health |

All request/response examples are in the root README and Swagger UI.
