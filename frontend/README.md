# Quality Loop POC Frontend

Desktop-first Next.js 15 + React 18 + Tailwind CSS workbench. It follows the supplied Siemens-style palette and deliberately sets a desktop minimum width rather than implementing a mobile layout.

## Local development

1. Start the FastAPI backend on `http://localhost:8001`.
2. Copy `.env.example` to `.env.local`.
3. Run `npm install && npm run dev`.
4. Open `http://localhost:3000`.

## Docker

Use the root-level `docker-compose.yml`. The frontend build receives `BACKEND_INTERNAL_URL=http://backend:8000` and proxies `/api/*` to FastAPI using Next.js rewrites. The root Compose file starts only the backend and frontend; Milvus is an existing external service.

## UI modules

- `app/page.tsx`: multi-step workflow, VOC list/upload, defect candidate review, image review, graph/root-cause selection, simulated work orders and SPARQL preview.
- `components/stages/intake-stage.tsx`: button to seed the bundled 131-row Hisense dictionary into `hisense_mkt_defects`.
- `components/knowledge-graph.tsx`: persistent right-side force-directed ontology view.
- `components/ui`: small shadcn-style primitives built with Tailwind and Radix UI.

No mock ontology records are shipped. Graph content appears only after a successful GraphStudio API query. YOLO bounding boxes are drawn only when a recognized box coordinate structure is returned by the remote service.
