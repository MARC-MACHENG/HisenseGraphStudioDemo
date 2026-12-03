# Tasks / Integration Checklist

## Required before a real end-to-end demo
- [ ] Start RMGS MCP with `--mode explore --transport sse`.
- [ ] Inspect `/api/graph/mcp/tools`; confirm `execute_sparql_query` argument name/schema.
- [ ] Discover ontology/class/property IRIs and populate `config/ontology_mapping.json`.
- [ ] Test MktDefect list query and rebuild Milvus index.
- [ ] Verify Top-5 candidates and 0.80 threshold against manually labeled VOC examples.
- [ ] Configure Qwen embedding API key, model, dimensions, and regional Base URL.
- [ ] Obtain YOLO/VLM request/response contract and set environment configuration.
- [ ] Confirm `舆情ID` is populated and image filenames begin with the same ID (case-insensitive).
- [ ] Run a graph query for BXGZYY0182002 and compare with known CaseDefect/RootCause/LongTermAction rows.
- [ ] Validate 1:N RootCause-to-LongTermAction rendering and action-level status updates.
- [ ] Test workorder templates for 人/机/料/法/环/测.
- [ ] Verify material dimension requires GBI or SQE selection.
- [ ] Verify Flush returns preview text only and never calls MCP write tools.

## Next development phase
- [ ] Build Next.js 15 + React 18 desktop-first interface.
- [ ] Add left complaint context, center step workflow, right force-graph panel.
- [ ] Draw YOLO boxes using the confirmed coordinate convention from the service API.
- [ ] Add explicit Human-in-the-loop confirmation controls.
- [ ] Add presentation seed cases from the customer's approved VOC sample package.
