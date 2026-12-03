from __future__ import annotations
from datetime import datetime
from sqlalchemy.orm import Session
from sqlalchemy import select
import json
import uuid

from app.models import Complaint, BufferedRootCause, BufferedAction, ActionValidationOverlay, WorkOrder
from app.clients.embedding import clean_text
from app.clients.multimodal import multimodal
from app.clients.graphstudio import graphstudio
from app.services.vector_search import defect_index


async def run_step1(db: Session, complaint_id: str) -> dict:
    complaint = db.scalar(select(Complaint).where(Complaint.complaint_id == complaint_id))
    if not complaint:
        raise LookupError("Complaint not found.")
    # The CSV's tier-3 defect label is the incoming defect name; tier-4 label and VOC speech
    # provide context. MktDefect.name + MktDefect.desc are indexed on the dictionary side.
    name_query = clean_text("。".join(filter(None, [
        f"缺陷名称：{complaint.provided_defect_name}" if complaint.provided_defect_name else "",
        f"细分标签：{complaint.fine_defect_label}" if complaint.fine_defect_label else "",
    ])))
    description_query = clean_text(complaint.raw_text)
    if not name_query and not description_query:
        raise ValueError("Complaint has no defect label or user utterance to classify.")
    result = await defect_index.search_by_fields(name_query, description_query, top_k=5)
    complaint.cleaned_text = clean_text(complaint.raw_text)
    complaint.standard_market_defect_code = result.get("recommended_code")
    complaint.step1_result_json = json.dumps(result, ensure_ascii=False)
    db.commit()
    return {
        "complaint_id": complaint_id,
        "provided_defect_name": complaint.provided_defect_name,
        "fine_defect_label": complaint.fine_defect_label,
        "raw_text": complaint.raw_text,
        "name_query": name_query,
        "description_query": description_query,
        **result,
    }


async def run_step2(db: Session, complaint_id: str, market_defect_code: str) -> dict:
    complaint = db.scalar(select(Complaint).where(Complaint.complaint_id == complaint_id))
    if not complaint:
        raise LookupError("Complaint not found.")
    image_paths = json.loads(complaint.image_paths_json or "[]")
    if not image_paths:
        complaint.final_defect_code = market_defect_code
        result = {
            "complaint_id": complaint_id, "image_count": 0, "inference_status": "skipped_no_image",
            "final_defect_code": market_defect_code,
            "message": "No image for this complaint. Continue with the human-confirmed text-side defect name/code.",
            "multimodal_candidates": [],
        }
        complaint.step2_result_json = json.dumps(result, ensure_ascii=False)
        db.commit()
        return result

    try:
        inferences = await multimodal.infer_many(image_paths, complaint.raw_text)
        successful_inferences = [item for item in inferences if item.get("inference_status") != "error"]
        if not successful_inferences:
            raise RuntimeError("All YOLO/VLM image requests failed.")
        vlm_texts = []
        for item in successful_inferences:
            text = multimodal.extract_text(item.get("vlm"), settings_vlm_text_path())
            if text:
                vlm_texts.append(text)
        name_query = clean_text(" ".join([complaint.provided_defect_name or "", complaint.fine_defect_label or ""]))
        description_query = clean_text(" ".join([complaint.raw_text, " ".join(vlm_texts)]))
        image_match = await defect_index.search_by_fields(name_query, description_query, top_k=5) \
            if name_query or description_query else {"candidates": [], "is_new_defect": True}
        # Keep the user-confirmed text-side code as final until the operator explicitly accepts
        # an image-side candidate. The service response itself is never interpreted as an ID blindly.
        result = {
            "complaint_id": complaint_id,
            "image_count": len(image_paths),
            "inference_status": "success" if len(successful_inferences) == len(inferences) else "partial_success",
            "images": inferences,
            "multimodal_candidates": image_match.get("candidates", []),
            "multimodal_is_new_defect": image_match.get("is_new_defect", False),
            "final_defect_code": market_defect_code,
            "message": "YOLO/VLM results received. Review detections and candidates, then confirm the final defect code.",
        }
    except Exception as exc:
        result = {
            "complaint_id": complaint_id, "image_count": len(image_paths), "inference_status": "fallback",
            "final_defect_code": market_defect_code,
            "message": f"Remote multimodal inference failed; text-side code retained ({type(exc).__name__}).",
        }
    complaint.final_defect_code = result["final_defect_code"]
    complaint.step2_result_json = json.dumps(result, ensure_ascii=False)
    db.commit()
    return result


def settings_vlm_text_path() -> str:
    from app.config.settings import settings
    return settings.vlm_text_json_path


def confirm_final_defect(db: Session, complaint_id: str, defect_code: str) -> dict:
    complaint = db.scalar(select(Complaint).where(Complaint.complaint_id == complaint_id))
    if not complaint:
        raise LookupError("Complaint not found.")
    complaint.final_defect_code = defect_code
    db.commit()
    return {"complaint_id": complaint_id, "final_defect_code": defect_code, "confirmed": True}


async def query_graph(defect_code: str) -> dict:
    return await graphstudio.query_defect_chain(defect_code)


def _complaint_market_code(db: Session, complaint_id: str) -> tuple[Complaint, str]:
    complaint = db.scalar(select(Complaint).where(Complaint.complaint_id == complaint_id))
    if not complaint:
        raise LookupError("Complaint not found.")
    market_code = complaint.final_defect_code or complaint.standard_market_defect_code
    if not market_code:
        raise ValueError("Confirm the market defect code before adding a root cause or long-term action.")
    if market_code.startswith("NAME::"):
        raise ValueError(
            "This seed dictionary row has no Hidata ID yet. Query GraphStudio by the confirmed defect name first; "
            "the canonical MktDefect.id must be resolved before buffering root causes/actions or generating Flush preview."
        )
    return complaint, market_code


def add_root_cause(db: Session, complaint_id: str, name: str, dimension: str,
                   manufacturing_defect_id: str | None = None) -> BufferedRootCause:
    _, market_code = _complaint_market_code(db, complaint_id)
    entity = BufferedRootCause(name=name, dimension=dimension, market_defect_code=market_code,
                               manufacturing_defect_id=manufacturing_defect_id, source_type="ui_new")
    db.add(entity)
    db.commit()
    db.refresh(entity)
    return entity


def add_action(db: Session, complaint_id: str, name: str, root_cause_source_type: str,
               root_cause_source_id: str, manufacturing_defect_id: str | None = None) -> BufferedAction:
    _, market_code = _complaint_market_code(db, complaint_id)
    if not root_cause_source_type or not root_cause_source_id:
        raise ValueError("A new long-term action must be linked to its parent root cause.")
    if root_cause_source_type == "ui_new":
        try:
            parent = db.get(BufferedRootCause, int(root_cause_source_id))
        except ValueError as exc:
            raise ValueError("UI-created root cause source_id must be its SQLite buffer ID.") from exc
        if not parent:
            raise LookupError("Buffered root cause not found.")
        if parent.market_defect_code != market_code:
            raise ValueError("The action complaint must use the same market defect code as its buffered root cause.")
        manufacturing_defect_id = manufacturing_defect_id or parent.manufacturing_defect_id
    entity = BufferedAction(
        name=name, root_cause_source_type=root_cause_source_type,
        root_cause_source_id=root_cause_source_id, market_defect_code=market_code,
        manufacturing_defect_id=manufacturing_defect_id,
        source_type="ui_new",
    )
    db.add(entity)
    db.commit()
    db.refresh(entity)
    return entity


_TEMPLATES = {
    "机": ("inspect", "设备点检：检查设备状态、关键参数、维护记录和异常报警，人工记录点检结论。"),
    "人": ("training", "班组培训：围绕已确认根因组织岗位培训，记录员工、班长和考核结果。"),
    "法": ("method", "作业方法：评审并修订作业指导书、工艺参数或控制计划，记录版本和培训情况。"),
    "环": ("environment", "环境检查：检查适用的温湿度、洁净度、振动等环境条件，记录实测值和判定。"),
    "测": ("measurement", "测量验证：校准测量设备，核查检测方法和测量系统，记录校准/验证结果。"),
}


def _upsert_validation_overlay(db: Session, action: dict, status: str = "pending") -> None:
    source_type, source_id = action["source_type"], str(action["source_id"])
    row = db.scalar(select(ActionValidationOverlay).where(
        ActionValidationOverlay.source_type == source_type,
        ActionValidationOverlay.source_id == source_id,
    ))
    if row:
        row.name = action["name"]
        row.validation_status = status
    else:
        db.add(ActionValidationOverlay(source_type=source_type, source_id=source_id,
                                       name=action["name"], validation_status=status))


def create_workorders(db: Session, payload) -> list[WorkOrder]:
    complaint = db.scalar(select(Complaint).where(Complaint.complaint_id == payload.complaint_id))
    if not complaint:
        raise LookupError("Complaint not found.")
    orders = []
    for cause in payload.selected_root_causes:
        if cause.source_type == "ui_new":
            try:
                buffered_cause = db.get(BufferedRootCause, int(cause.source_id))
            except (TypeError, ValueError):
                buffered_cause = None
            if not buffered_cause:
                raise LookupError(f"Buffered root cause {cause.source_id} not found.")
            if (buffered_cause.name != cause.name or buffered_cause.dimension != cause.dimension or
                    buffered_cause.market_defect_code != (complaint.final_defect_code or complaint.standard_market_defect_code)):
                raise ValueError("Submitted buffered root cause does not match the saved root cause or complaint context.")
        if cause.dimension == "料":
            if not payload.material_work_order_type:
                raise ValueError("For a material root cause, choose either GBI incoming/line-side inspection or SQE supplier collaboration.")
            kind = payload.material_work_order_type
            content = ("GBI加严抽检：制定抽样方案/AQL，执行线边或来料抽检并记录结果。" if kind == "gbi"
                       else "SQE供应商协同：发起供应商质量问题协同审批，跟踪原因、遏制和整改证据。")
        else:
            kind, content = _TEMPLATES[cause.dimension]
        cause_snapshot = {
            "source_type": cause.source_type, "source_id": str(cause.source_id),
            "name": cause.name, "dimension": cause.dimension,
        }
        actions_snapshot = [
            {"source_type": action.source_type, "source_id": str(action.source_id), "name": action.name}
            for action in cause.actions
        ]
        if cause.source_type == "ui_new" and any(action["source_type"] == "graph" for action in actions_snapshot):
            raise ValueError("A newly buffered root cause can only use its locally buffered long-term actions.")
        # For locally-created actions, enforce the 1:N parent relation recorded in SQLite.
        for action in actions_snapshot:
            if action["source_type"] == "ui_new":
                try:
                    stored_action = db.get(BufferedAction, int(action["source_id"]))
                except (TypeError, ValueError):
                    stored_action = None
                if not stored_action:
                    raise LookupError(f"Buffered long-term action {action['source_id']} not found.")
                if (stored_action.root_cause_source_type != cause.source_type or
                        stored_action.root_cause_source_id != str(cause.source_id)):
                    raise ValueError(
                        f"Buffered action {action['source_id']} is not linked to selected root cause {cause.source_id}."
                    )
                if stored_action.market_defect_code != (complaint.final_defect_code or complaint.standard_market_defect_code):
                    raise ValueError("Buffered action belongs to a different market defect context.")
        for action in actions_snapshot:
            _upsert_validation_overlay(db, action, "pending")
        order = WorkOrder(
            work_order_no=f"POC-{uuid.uuid4().hex[:10].upper()}",
            work_order_type=kind,
            related_complaint_id=payload.complaint_id,
            root_causes_json=json.dumps([cause_snapshot], ensure_ascii=False),
            actions_json=json.dumps(actions_snapshot, ensure_ascii=False),
            work_content=content,
            work_result="pending",
        )
        db.add(order)
        orders.append(order)
    db.commit()
    for order in orders:
        db.refresh(order)
    return orders


def submit_workorder_result(db: Session, order: WorkOrder, result: str) -> WorkOrder:
    order.work_result = result
    order.closed_at = datetime.utcnow() if result != "pending" else None
    new_status = {"pass": "valid", "fail": "invalid", "pending": "pending"}[result]
    for action in json.loads(order.actions_json):
        _upsert_validation_overlay(db, action, new_status)
        if action["source_type"] == "ui_new":
            try:
                buffered = db.get(BufferedAction, int(action["source_id"]))
                if buffered:
                    buffered.validation_status = new_status
            except (TypeError, ValueError):
                pass
    db.commit()
    db.refresh(order)
    return order
