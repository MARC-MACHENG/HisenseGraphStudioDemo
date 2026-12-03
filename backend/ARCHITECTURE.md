# Architecture v0.2

```text
VOC CSV + multiple JPGs
       |
       v
FastAPI import + SQLite complaint store
       |
       +-- (tier-3 label + tier-4 label + user utterance)
       |                 |
       |                 v
       |        Configurable Qwen Embedding API
       |                 |
       |                 v
       |             Milvus Top-5
       |         threshold < 0.80 => new/unmatched
       |
       +-- images -> YOLO HTTP + VLM HTTP (parallel)
       |                 |
       |                 v
       |         VLM text -> second Milvus Top-5
       |
       v
Human confirms final MktDefect.id
       |
       v
RMGS MCP (SSE/Streamable HTTP, --mode explore)
       |
       v
execute_sparql_query (SELECT only)
       |
       v
MktDefect -> CaseDefect -> MfgDefectId + RootCause -> LongTermAction(s)
       |
       v
Human selects one/more RootCause and each cause's LongTermAction(s)
       |
       v
SQLite buffer + simulated MOM workorders
       |
       v
Human enters pass / pending / fail
       |
       v
SQLite action_validation_overlay -> graph UI status overlay
       |
       v
Human flush click -> SPARQL UPDATE preview text only (never executed)
```

## Boundaries
- Vector search classifies market defect candidates; it does not generate root causes/actions.
- GraphStudio is authoritative for RootCause/LongTermAction records.
- CaseDefect is treated as the reified relation row carrying `mktDefectId`, `mfgDefectId`, `rootCauseId`, and `longActionId`.
- RootCause to LongTermAction is modeled as one-to-many by collecting distinct `longActionId` values associated with each root cause.
- Department/Role/Position are not queried in this POC.
- Remote YOLO/VLM URLs are unset until the actual service contract arrives.
