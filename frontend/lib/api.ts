import type {
  BufferData, Complaint, ComplaintDetail, GraphResult, IntegrationHealth,
  Step1Result, Step2Result, WorkOrder
} from "@/lib/types";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: { ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }), ...(init?.headers || {}) },
    cache: "no-store"
  });
  const text = await response.text();
  let payload: unknown = null;
  try { payload = text ? JSON.parse(text) : null; } catch { payload = text; }
  if (!response.ok) {
    const detail = (payload as { detail?: string } | null)?.detail;
    throw new Error(detail || `HTTP ${response.status}: ${typeof payload === "string" ? payload : "API 请求失败"}`);
  }
  return payload as T;
}

export const api = {
  health: () => request<IntegrationHealth>("/health/integrations"),
  complaints: () => request<Complaint[]>("/voc/list"),
  complaint: (id: string) => request<ComplaintDetail>(`/voc/${encodeURIComponent(id)}`),
  upload: (csv: File, images: File[]) => {
    const form = new FormData();
    form.append("csv_file", csv);
    images.forEach((image) => form.append("images", image));
    return request<{ imported_count: number; complaints: { complaint_id: string }[]; unmatched_image_filenames: string[] }>("/voc/upload", { method: "POST", body: form });
  },
  seedIndex: () => request<{ indexed_count: number; collection: string; records_with_graph_codes?: number; records_resolved_by_name?: number }>("/defects/index/seed", { method: "POST" }),
  rebuildIndex: () => request<{ indexed_count: number; collection: string }>("/defects/index/rebuild", { method: "POST" }),
  importIndex: (file: File) => {
    const form = new FormData(); form.append("file", file);
    return request<{ indexed_count: number; collection: string }>("/defects/index/import", { method: "POST", body: form });
  },
  step1: (complaint_id: string) => request<Step1Result>("/workflow/step1", { method: "POST", body: JSON.stringify({ complaint_id }) }),
  confirmDefect: (complaint_id: string, market_defect_code: string) => request("/workflow/confirm-defect", { method: "POST", body: JSON.stringify({ complaint_id, market_defect_code }) }),
  step2: (complaint_id: string, market_defect_code: string) => request<Step2Result>("/workflow/step2", { method: "POST", body: JSON.stringify({ complaint_id, market_defect_code }) }),
  confirmFinalDefect: (complaint_id: string, final_defect_code: string) => request("/workflow/confirm-final-defect", { method: "POST", body: JSON.stringify({ complaint_id, final_defect_code }) }),
  graph: (final_defect_code: string, complaint_id: string) => request<GraphResult & { resolved_from_name?: boolean; lookup_key?: string }>("/workflow/step3-query-graph", { method: "POST", body: JSON.stringify({ final_defect_code, complaint_id }) }),
  addRoot: (payload: { complaint_id: string; name: string; dimension: string; manufacturing_defect_id?: string }) => request<Record<string, unknown>>("/buffer/root-cause/add", { method: "POST", body: JSON.stringify(payload) }),
  addAction: (payload: { complaint_id: string; name: string; root_cause_source_type: string; root_cause_source_id: string; manufacturing_defect_id?: string }) => request<Record<string, unknown>>("/buffer/action/add", { method: "POST", body: JSON.stringify(payload) }),
  buffer: () => request<BufferData>("/buffer/get-buffer-entities"),
  createOrders: (payload: unknown) => request<WorkOrder[]>("/workflow/generate-workorder", { method: "POST", body: JSON.stringify(payload) }),
  submitOrder: (workOrderNo: string, work_result: string) => request<{ work_order_no: string; work_result: string }>(`/workorder/${encodeURIComponent(workOrderNo)}/submit-result`, { method: "POST", body: JSON.stringify({ work_result }) }),
  flush: () => request<{ executed: boolean; preview_ready: boolean; sparql_update_preview: string }>("/graph/generate-flush-sparql", { method: "POST" }),
  debugSparql: () => request<{ sparql?: string | null }>("/debug/mcp/latest-sparql"),
  debugMultimodal: () => request<{ request?: unknown; response?: unknown }>("/debug/multimodal/latest-request"),
};
