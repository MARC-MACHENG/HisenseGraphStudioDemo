export type Stage = 0 | 1 | 2 | 3 | 4;
export type Dimension = "人" | "机" | "料" | "法" | "环" | "测";
export type SourceType = "graph" | "ui_new";
export type WorkResult = "pending" | "pass" | "fail";

export interface Complaint {
  complaint_id: string;
  source_record_id?: string | null;
  provided_defect_name?: string | null;
  fine_defect_label?: string | null;
  raw_text?: string;
  product_model?: string | null;
  brand?: string | null;
  platform?: string | null;
  image_count?: number;
  standard_market_defect_code?: string | null;
  final_defect_code?: string | null;
}

export interface ComplaintDetail extends Complaint {
  category?: string | null;
  source_type?: string | null;
  source_channel?: string | null;
  image_urls?: string[];
  source_fields?: Record<string, unknown>;
}

export interface DefectCandidate {
  id?: string;
  code: string;
  graph_code_available?: boolean;
  lookup_mode?: "id" | "name";
  source_type?: string;
  name: string;
  description?: string;
  status?: string;
  classification?: string;
  appearance_detection?: string;
  similarity: number;
  name_similarity?: number | null;
  description_similarity?: number | null;
}

export interface Step1Result {
  complaint_id: string;
  provided_defect_name?: string;
  fine_defect_label?: string;
  raw_text?: string;
  name_query?: string;
  description_query?: string;
  candidates: DefectCandidate[];
  best_candidate?: DefectCandidate;
  is_new_defect: boolean;
  threshold: number;
  recommended_code?: string | null;
  recommended_name?: string | null;
  name_weight?: number;
}

export interface ImageInference {
  image: string;
  yolo?: unknown;
  vlm?: unknown;
  inference_status?: string;
  error?: string;
}

export interface Step2Result {
  complaint_id: string;
  image_count: number;
  inference_status: string;
  images?: ImageInference[];
  multimodal_candidates?: DefectCandidate[];
  multimodal_is_new_defect?: boolean;
  final_defect_code: string;
  message?: string;
}

export interface LongTermAction {
  id: string;
  name: string;
  status?: string | null;
  source_type: SourceType;
  source_id: string;
  validation_status?: "pending" | "valid" | "invalid";
}

export interface RootCause {
  id: string;
  name: string;
  dimension: Dimension;
  status?: string | null;
  source_type: SourceType;
  source_id: string;
  long_term_actions: LongTermAction[];
  manufacturing_defect_ids?: string[];
}

export interface GraphResult {
  market_defect?: { id?: string; name?: string; status?: string | null } | null;
  manufacturing_defects?: { id: string; name?: string; status?: string | null }[];
  root_causes: RootCause[];
  raw_rows?: unknown[];
  sparql?: string;
}

export interface WorkOrder {
  work_order_no: string;
  work_order_type: string;
  work_content: string;
  work_result: WorkResult;
  root_causes: { source_type: SourceType; source_id: string; name: string; dimension: Dimension }[];
  actions: { source_type: SourceType; source_id: string; name: string }[];
}

export interface IntegrationHealth {
  milvus?: { connected?: boolean; collection_exists?: boolean; collection?: string; error?: string };
  embedding?: { configured?: boolean; model?: string; dimensions?: number };
  graphstudio_mcp?: { transport?: string; url?: string };
  yolo?: { configured?: boolean };
  vlm?: { configured?: boolean };
}

export interface BufferData {
  root_causes: Record<string, unknown>[];
  actions: Record<string, unknown>[];
  validation_overlay: Record<string, unknown>[];
}
