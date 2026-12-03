from __future__ import annotations
from pathlib import Path
import csv
import io
import json
import re
import uuid
from typing import Any

from fastapi import APIRouter, Depends, UploadFile, File, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from sqlalchemy import select

from app.db import get_db
from app.config.settings import settings
from app.models import Complaint, WorkOrder, BufferedRootCause, BufferedAction, ActionValidationOverlay
from app.schemas import (
    RootCauseCreate, ActionCreate, WorkOrderCreate, WorkOrderResult,
    DefectConfirm, FinalDefectConfirm,
)
from app.services.workflow import (
    run_step1, run_step2, query_graph, add_root_cause, add_action,
    create_workorders, submit_workorder_result, confirm_final_defect,
)
from app.services.vector_search import defect_index
import app.clients.graphstudio as graphstudio_module
from app.clients.graphstudio import graphstudio, _load_mapping
from app.clients.multimodal import LATEST_TRACE

router = APIRouter(prefix="/api")


def _decode_csv(data: bytes) -> str:
    for encoding in ("utf-8-sig", "gb18030", "cp936"):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    raise HTTPException(400, "CSV encoding is unsupported. Save as UTF-8 or GB18030.")


def _csv_rows(text: str) -> list[dict[str, str]]:
    # Detect from the header only: VOC text often contains "||" inside the user utterance.
    header = text.splitlines()[0] if text.splitlines() else ""
    if "\t" in header and "," not in header:
        delimiter = "\t"
    elif ";" in header and "," not in header:
        delimiter = ";"
    else:
        delimiter = ","
    reader = csv.DictReader(io.StringIO(text), delimiter=delimiter)
    if not reader.fieldnames:
        raise HTTPException(400, "CSV has no header row.")
    return [{str(k).strip(): (v or "").strip() for k, v in row.items() if k is not None}
            for row in reader]


def _get(row: dict[str, str], *keys: str) -> str | None:
    for key in keys:
        value = row.get(key)
        if value:
            return value
    return None


def _safe_filename(filename: str) -> str:
    return Path((filename or "image.jpg").replace("\\", "/")).name


def _match_images(external_id: str | None, stored_images: list[dict[str, str]]) -> list[str]:
    if not external_id:
        return []
    target = external_id.casefold().strip()
    matches = []
    for image in stored_images:
        stem = Path(image["name"]).stem.casefold()
        # Match exact basename or common suffix conventions: ID_1.jpg, ID-front.jpg, ID(1).jpg.
        if stem == target or stem.startswith(target + "_") or stem.startswith(target + "-") or stem.startswith(target + "("):
            matches.append(image["path"])
    return matches


@router.post("/voc/upload")
async def upload_voc(csv_file: UploadFile = File(...), images: list[UploadFile] = File(default=[]),
                     db: Session = Depends(get_db)):
    upload_root = Path(settings.upload_dir)
    upload_root.mkdir(parents=True, exist_ok=True)
    stored_images: list[dict[str, str]] = []
    allowed_ext = {".jpg", ".jpeg", ".png"}
    for image in images:
        name = _safe_filename(image.filename or "image.jpg")
        ext = Path(name).suffix.lower()
        if ext not in allowed_ext:
            continue
        dest_name = f"{uuid.uuid4().hex[:8]}_{name}"
        dest = upload_root / dest_name
        dest.write_bytes(await image.read())
        stored_images.append({"name": name, "path": str(dest)})

    text = _decode_csv(await csv_file.read())
    rows = _csv_rows(text)
    if not rows:
        raise HTTPException(400, "CSV contains no complaint records.")

    imported = []
    unmatched_images = {item["name"] for item in stored_images}
    seen_ids: set[str] = set()
    for row_no, row in enumerate(rows, start=1):
        raw_text = _get(row, "用户原声", "raw_text", "投诉内容", "客户描述")
        defect_name = _get(row, "三级标签(缺陷名称)", "三级标签", "缺陷名称", "defect_name")
        fine_label = _get(row, "四级标签", "细分标签", "fine_defect_label")
        external_id = _get(row, "舆情ID", "投诉ID", "complaint_id", "id")
        if not raw_text and not defect_name and not fine_label:
            continue
        complaint_id = external_id or f"VOC-{row_no:05d}-{uuid.uuid4().hex[:6]}"
        if complaint_id in seen_ids or db.scalar(select(Complaint).where(Complaint.complaint_id == complaint_id)):
            complaint_id = f"{complaint_id}-R{row_no}"
        seen_ids.add(complaint_id)
        linked = _match_images(external_id, stored_images)
        linked_names = {item["name"] for item in stored_images if item["path"] in linked}
        unmatched_images -= linked_names
        mapped = {
            "category": _get(row, "品类"),
            "brand": _get(row, "品牌"),
            "platform": _get(row, "平台"),
            "provided_defect_name": defect_name,
            "fine_defect_label": fine_label,
            "raw_text": raw_text or defect_name or fine_label or "",
            "product_model": _get(row, "型号", "产品型号", "product_model"),
            "source_type": _get(row, "来源"),
            "source_channel": _get(row, "来源渠道"),
            "original_url": _get(row, "原文链接"),
            "nickname": _get(row, "用户昵称"),
            "sync_time": _get(row, "数据同步时间"),
            "province": _get(row, "省份"),
        }
        item = Complaint(
            complaint_id=complaint_id,
            source_record_id=external_id,
            category=mapped["category"], brand=mapped["brand"], platform=mapped["platform"],
            provided_defect_name=mapped["provided_defect_name"], fine_defect_label=mapped["fine_defect_label"],
            raw_text=mapped["raw_text"], product_model=mapped["product_model"],
            source_type=mapped["source_type"], source_channel=mapped["source_channel"],
            original_url=mapped["original_url"], nickname=mapped["nickname"],
            sync_time=mapped["sync_time"], province=mapped["province"],
            source_fields_json=json.dumps(row, ensure_ascii=False),
            image_paths_json=json.dumps(linked, ensure_ascii=False),
        )
        db.add(item)
        imported.append({"complaint_id": complaint_id, "source_record_id": external_id,
                         "image_count": len(linked), "provided_defect_name": defect_name})
    db.commit()
    if not imported:
        raise HTTPException(400, "No valid records. Expected columns include 用户原声 and/or 三级标签(缺陷名称).")
    return {"imported_count": len(imported), "complaints": imported,
            "unmatched_image_filenames": sorted(unmatched_images),
            "csv_columns": list(rows[0].keys())}


@router.get("/voc/list")
def list_voc(db: Session = Depends(get_db)):
    rows = db.scalars(select(Complaint).order_by(Complaint.id.desc())).all()
    return [{
        "complaint_id": x.complaint_id, "source_record_id": x.source_record_id,
        "provided_defect_name": x.provided_defect_name, "fine_defect_label": x.fine_defect_label,
        "raw_text": x.raw_text, "product_model": x.product_model,
        "brand": x.brand, "platform": x.platform, "image_count": len(json.loads(x.image_paths_json or "[]")),
        "standard_market_defect_code": x.standard_market_defect_code, "final_defect_code": x.final_defect_code,
    } for x in rows]


@router.get("/voc/{complaint_id}")
def get_voc(complaint_id: str, db: Session = Depends(get_db)):
    x = db.scalar(select(Complaint).where(Complaint.complaint_id == complaint_id))
    if not x:
        raise HTTPException(404, "Complaint not found")
    return {
        "complaint_id": x.complaint_id, "source_record_id": x.source_record_id,
        "provided_defect_name": x.provided_defect_name, "fine_defect_label": x.fine_defect_label,
        "raw_text": x.raw_text, "product_model": x.product_model,
        "category": x.category, "brand": x.brand, "platform": x.platform,
        "source_type": x.source_type, "source_channel": x.source_channel,
        "image_urls": [f"/api/voc/{x.complaint_id}/images/{i}" for i, _ in enumerate(json.loads(x.image_paths_json or "[]"))],
        "source_fields": json.loads(x.source_fields_json or "{}"),
        "standard_market_defect_code": x.standard_market_defect_code,
        "final_defect_code": x.final_defect_code,
    }


@router.get("/voc/{complaint_id}/images/{image_index}")
def get_voc_image(complaint_id: str, image_index: int, db: Session = Depends(get_db)):
    item = db.scalar(select(Complaint).where(Complaint.complaint_id == complaint_id))
    if not item:
        raise HTTPException(404, "Complaint not found")
    paths = json.loads(item.image_paths_json or "[]")
    if image_index < 0 or image_index >= len(paths):
        raise HTTPException(404, "Image not found")
    image_path = Path(paths[image_index]).resolve()
    if not image_path.is_file():
        raise HTTPException(404, "Image file is missing from POC storage")
    return FileResponse(image_path)


@router.post("/defects/index/seed")
async def seed_hisense_defect_index():
    """Create the collection when missing and upsert the supplied Hisense name/description dictionary."""
    seed_path = Path(__file__).resolve().parents[2] / "data" / "hisense_mkt_defects_seed.json"
    try:
        if not seed_path.is_file():
            raise FileNotFoundError(f"Bundled seed file not found: {seed_path}")
        defects = json.loads(seed_path.read_text(encoding="utf-8"))
        result = await defect_index.rebuild(defects, replace_existing=False)
        result["seed_file"] = seed_path.name
        result["note"] = (
            "Only the first three rows in the supplied source included confirmed Hidata IDs. "
            "The remaining rows are matched to GraphStudio by exact MktDefect.name after human confirmation."
        )
        return result
    except Exception as exc:
        raise HTTPException(502, f"Could not initialize Hisense Milvus dictionary: {type(exc).__name__}: {exc}")


@router.post("/defects/index/rebuild")
async def rebuild_defect_index():
    try:
        defects = await graphstudio.query_market_defects()
        return await defect_index.rebuild(defects)
    except Exception as exc:
        raise HTTPException(502, f"Could not rebuild MktDefect index from GraphStudio: {type(exc).__name__}: {exc}")


@router.post("/defects/index/import")
async def import_defect_index(file: UploadFile = File(...)):
    """Optional fallback: import a real GraphStudio-exported MktDefect CSV or JSON file."""
    data = await file.read()
    try:
        if (file.filename or "").lower().endswith(".json"):
            defects = json.loads(data.decode("utf-8-sig"))
            if isinstance(defects, dict):
                defects = defects.get("data") or defects.get("defects") or defects.get("items")
        else:
            defects = _csv_rows(_decode_csv(data))
        if not isinstance(defects, list):
            raise ValueError("JSON dictionary must be an array or contain a data/defects/items array.")
        normalized = []
        for item in defects:
            if not isinstance(item, dict):
                continue
            normalized.append({
                "id": item.get("id"), "name": item.get("name"),
                "description": item.get("desc") or item.get("description") or "",
                "status": item.get("status", ""), "classification": item.get("classification", ""),
                "appearance_detection": item.get("appearanceDetection") or item.get("appearance_detection") or "",
            })
        return await defect_index.rebuild(normalized)
    except Exception as exc:
        raise HTTPException(400, f"Defect dictionary import failed: {type(exc).__name__}: {exc}")


@router.post("/workflow/step1")
async def step1(body: dict[str, str], db: Session = Depends(get_db)):
    try:
        return await run_step1(db, body["complaint_id"])
    except LookupError as exc:
        raise HTTPException(404, str(exc))
    except Exception as exc:
        raise HTTPException(503, f"Step-1 defect retrieval failed: {type(exc).__name__}: {exc}")


@router.post("/workflow/confirm-defect")
def step1_confirm(body: DefectConfirm, db: Session = Depends(get_db)):
    item = db.scalar(select(Complaint).where(Complaint.complaint_id == body.complaint_id))
    if not item:
        raise HTTPException(404, "Complaint not found")
    item.standard_market_defect_code = body.market_defect_code
    db.commit()
    return {"complaint_id": item.complaint_id, "market_defect_code": body.market_defect_code, "confirmed": True}


@router.post("/workflow/step2")
async def step2(body: dict[str, str], db: Session = Depends(get_db)):
    try:
        return await run_step2(db, body["complaint_id"], body["market_defect_code"])
    except LookupError as exc:
        raise HTTPException(404, str(exc))


@router.post("/workflow/confirm-final-defect")
def step2_confirm(body: FinalDefectConfirm, db: Session = Depends(get_db)):
    try:
        return confirm_final_defect(db, body.complaint_id, body.final_defect_code)
    except LookupError as exc:
        raise HTTPException(404, str(exc))


@router.post("/workflow/step3-query-graph")
async def step3(body: dict[str, str], db: Session = Depends(get_db)):
    try:
        lookup_key = body["final_defect_code"]
        result = await query_graph(lookup_key)
        if result.get("ambiguous_market_defects"):
            names = result["ambiguous_market_defects"]
            raise HTTPException(
                409,
                "GraphStudio 中存在多个同名市场缺陷记录，请补充真实 MktDefect.id 后再继续。"
                f"候选 ID：{[item.get('id') for item in names]}"
            )
        # Seed records without an exported Hidata ID are queried by exact MktDefect.name.
        # Once GraphStudio returns the canonical ID, persist it so buffers and Flush preview
        # never write the local NAME:: token into CaseDefect.mktDefectId.
        complaint_id = body.get("complaint_id")
        resolved_id = (result.get("market_defect") or {}).get("id")
        if complaint_id and resolved_id:
            complaint = db.scalar(select(Complaint).where(Complaint.complaint_id == complaint_id))
            if not complaint:
                raise HTTPException(404, "Complaint not found")
            complaint.final_defect_code = str(resolved_id)
            db.commit()
            result["resolved_from_name"] = lookup_key.startswith("NAME::")
            result["lookup_key"] = lookup_key
        return result
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(502, f"GraphStudio query failed: {type(exc).__name__}: {exc}")


@router.get("/graph/mcp/tools")
async def graph_mcp_tools():
    try:
        return {"transport": settings.graphstudio_mcp_transport,
                "url": settings.graphstudio_mcp_url,
                "tools": await graphstudio.list_tools()}
    except Exception as exc:
        raise HTTPException(502, f"Could not inspect GraphStudio MCP tools: {type(exc).__name__}: {exc}")


@router.post("/graph/mcp/discovery")
async def graph_mcp_discovery(body: dict[str, Any]):
    tool_name = body.get("tool_name")
    arguments = body.get("arguments") or {}
    allowed = {
        "list_servers", "list_graphmarts", "discover_knowledge_overview",
        "discover_available_ontologies", "discover_ontology_classes",
        "discover_class_data_properties", "discover_class_object_properties",
        "list_ontology_imports",
    }
    if tool_name not in allowed:
        raise HTTPException(400, f"Only read-only discovery tools are allowed: {sorted(allowed)}")
    try:
        return await graphstudio.call_read_tool(tool_name, arguments)
    except Exception as exc:
        raise HTTPException(502, f"GraphStudio discovery failed: {type(exc).__name__}: {exc}")


@router.post("/buffer/root-cause/add")
def buffer_root_cause(body: RootCauseCreate, db: Session = Depends(get_db)):
    try:
        x = add_root_cause(db, body.complaint_id, body.name, body.dimension, body.manufacturing_defect_id)
        return {"source_type": "ui_new", "source_id": str(x.id), "buffer_id": x.id,
                "market_defect_code": x.market_defect_code,
                "manufacturing_defect_id": x.manufacturing_defect_id,
                "name": x.name, "dimension": x.dimension}
    except LookupError as exc:
        raise HTTPException(404, str(exc))
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.post("/buffer/action/add")
def buffer_action(body: ActionCreate, db: Session = Depends(get_db)):
    try:
        x = add_action(db, body.complaint_id, body.name, body.root_cause_source_type,
                       body.root_cause_source_id, body.manufacturing_defect_id)
        return {"source_type": "ui_new", "source_id": str(x.id), "buffer_id": x.id,
                "root_cause_source_type": x.root_cause_source_type,
                "root_cause_source_id": x.root_cause_source_id,
                "market_defect_code": x.market_defect_code,
                "manufacturing_defect_id": x.manufacturing_defect_id,
                "name": x.name, "validation_status": x.validation_status}
    except LookupError as exc:
        raise HTTPException(404, str(exc))
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.get("/buffer/get-buffer-entities")
def get_buffer(db: Session = Depends(get_db)):
    causes = db.scalars(select(BufferedRootCause)).all()
    actions = db.scalars(select(BufferedAction)).all()
    statuses = db.scalars(select(ActionValidationOverlay)).all()
    return {
        "root_causes": [{"source_type": "ui_new", "source_id": str(x.id), "buffer_id": x.id,
                         "market_defect_code": x.market_defect_code,
                         "manufacturing_defect_id": x.manufacturing_defect_id,
                         "name": x.name, "dimension": x.dimension} for x in causes],
        "actions": [{"source_type": "ui_new", "source_id": str(x.id), "buffer_id": x.id,
                     "root_cause_source_type": x.root_cause_source_type,
                     "root_cause_source_id": x.root_cause_source_id,
                     "market_defect_code": x.market_defect_code,
                     "manufacturing_defect_id": x.manufacturing_defect_id, "name": x.name,
                     "validation_status": x.validation_status} for x in actions],
        "validation_overlay": [{"source_type": x.source_type, "source_id": x.source_id,
                                 "name": x.name, "validation_status": x.validation_status} for x in statuses],
    }


@router.post("/workflow/generate-workorder")
async def generate_workorder(body: WorkOrderCreate, db: Session = Depends(get_db)):
    try:
        complaint = db.scalar(select(Complaint).where(Complaint.complaint_id == body.complaint_id))
        if not complaint:
            raise LookupError("Complaint not found")
        market_code = complaint.final_defect_code or complaint.standard_market_defect_code
        if not market_code:
            raise ValueError("Confirm the final market defect code before generating work orders.")
        graph_roots = None
        if any(root.source_type == "graph" for root in body.selected_root_causes):
            graph_result = await query_graph(market_code)
            graph_roots = {str(item["id"]): item for item in graph_result.get("root_causes", []) if item.get("id")}
        for root in body.selected_root_causes:
            if root.source_type == "graph":
                actual = graph_roots.get(str(root.source_id)) if graph_roots is not None else None
                if not actual or actual.get("name") != root.name or actual.get("dimension") != root.dimension:
                    raise ValueError(f"Selected graph root cause {root.source_id} is not present in the current GraphStudio result.")
                allowed_actions = {str(item["id"]): item for item in actual.get("long_term_actions", []) if item.get("id")}
                for action in root.actions:
                    if action.source_type == "graph":
                        actual_action = allowed_actions.get(str(action.source_id))
                        if not actual_action or actual_action.get("name") != action.name:
                            raise ValueError(f"Selected long-term action {action.source_id} is not linked to root cause {root.source_id} in GraphStudio.")
        orders = create_workorders(db, body)
        return [{"work_order_no": x.work_order_no, "work_order_type": x.work_order_type,
                 "work_content": x.work_content, "work_result": x.work_result,
                 "root_causes": json.loads(x.root_causes_json), "actions": json.loads(x.actions_json)}
                for x in orders]
    except (LookupError, ValueError) as exc:
        raise HTTPException(400, str(exc))
    except Exception as exc:
        raise HTTPException(502, f"Could not validate selected graph entities: {type(exc).__name__}: {exc}")


@router.get("/workorder/{work_order_no}")
def get_workorder(work_order_no: str, db: Session = Depends(get_db)):
    x = db.scalar(select(WorkOrder).where(WorkOrder.work_order_no == work_order_no))
    if not x:
        raise HTTPException(404, "Work order not found")
    return {"work_order_no": x.work_order_no, "work_order_type": x.work_order_type,
            "work_content": x.work_content, "work_result": x.work_result,
            "root_causes": json.loads(x.root_causes_json), "actions": json.loads(x.actions_json)}


@router.post("/workorder/{work_order_no}/submit-result")
def submit_result(work_order_no: str, body: WorkOrderResult, db: Session = Depends(get_db)):
    x = db.scalar(select(WorkOrder).where(WorkOrder.work_order_no == work_order_no))
    if not x:
        raise HTTPException(404, "Work order not found")
    x = submit_workorder_result(db, x, body.work_result)
    return {"work_order_no": x.work_order_no, "work_result": x.work_result}


@router.get("/graph/validation-status")
def graph_validation_status(db: Session = Depends(get_db)):
    rows = db.scalars(select(ActionValidationOverlay)).all()
    return [{"source_type": x.source_type, "source_id": x.source_id,
             "name": x.name, "validation_status": x.validation_status} for x in rows]


@router.post("/graph/generate-flush-sparql")
def flush_preview(db: Session = Depends(get_db)):
    """Create a SPARQL preview only. It is never sent to the MCP server."""
    causes = db.scalars(select(BufferedRootCause)).all()
    actions = db.scalars(select(BufferedAction)).all()
    mapping = _load_mapping()
    classes, props = mapping.get("classes", {}), mapping.get("properties", {})
    base_iri = (mapping.get("base_iri") or "").rstrip("/#")
    # Per the supplied table model, the 1:N link is a CaseDefect row carrying
    # mktDefectId + rootCauseId + longActionId (and optionally mfgDefectId).
    required = [
        classes.get("root_cause"), classes.get("long_term_action"), classes.get("case_defect"),
        props.get("root_cause_id"), props.get("root_cause_name"), props.get("root_cause_dimension"),
        props.get("long_action_id"), props.get("long_action_name"),
        props.get("case_defect_id"), props.get("case_defect_mkt_defect_id"),
        props.get("case_defect_root_cause_id"), props.get("case_defect_long_action_id"),
    ]
    if any(action.manufacturing_defect_id for action in actions):
        required.append(props.get("case_defect_mfg_defect_id"))
    valid_iri = lambda value: bool(value and (value.startswith("http://") or value.startswith("https://") or value.startswith("urn:")))
    lines = [
        "# PREVIEW ONLY - NOT EXECUTED BY THIS POC",
        "# 1:N link is materialized as CaseDefect rows with MktDefect/RootCause/LongTermAction IDs.",
        "# Verify FK predicate IRI and literal-vs-resource representation before any real execution.",
    ]
    if not valid_iri(base_iri) or any(not valid_iri(value) for value in required):
        lines.append("# Configure base_iri and exact RootCause/LongTermAction/CaseDefect class and property IRIs in ontology_mapping.json.")
        lines.extend([f"# Buffered RootCause {x.id}: {x.market_defect_code} | {x.dimension} | {x.name}" for x in causes])
        lines.extend([f"# Buffered LongTermAction {x.id}: {x.market_defect_code} | parent={x.root_cause_source_type}:{x.root_cause_source_id} | {x.name}" for x in actions])
        return {"executed": False, "preview_ready": False, "sparql_update_preview": "\n".join(lines)}

    def iri(value: str) -> str:
        if not valid_iri(value):
            raise ValueError(f"Invalid IRI in ontology mapping: {value}")
        return "<" + value + ">"

    def lit(value: str) -> str:
        return json.dumps(str(value), ensure_ascii=False)

    triples = []
    for cause in causes:
        source_id = f"POC-RC-{cause.id}"
        subject = iri(f"{base_iri}/RootCause/{source_id}")
        triples.append(
            f"{subject} a {iri(classes['root_cause'])} ; "
            f"{iri(props['root_cause_id'])} {lit(source_id)} ; "
            f"{iri(props['root_cause_name'])} {lit(cause.name)} ; "
            f"{iri(props['root_cause_dimension'])} {lit(cause.dimension)} ."
        )

    for action in actions:
        action_source_id = f"POC-LTA-{action.id}"
        action_subject = iri(f"{base_iri}/LongTermAction/{action_source_id}")
        triples.append(
            f"{action_subject} a {iri(classes['long_term_action'])} ; "
            f"{iri(props['long_action_id'])} {lit(action_source_id)} ; "
            f"{iri(props['long_action_name'])} {lit(action.name)} ."
        )
        parent_id = str(action.root_cause_source_id or "")
        if action.root_cause_source_type == "ui_new":
            parent_id = f"POC-RC-{parent_id}"
        if not parent_id or not action.market_defect_code:
            lines.append(f"# WARNING: Buffered action {action.id} is missing parent root cause or market defect context; no CaseDefect link generated.")
            continue
        case_id = f"POC-CDEF-{action.id}"
        case_subject = iri(f"{base_iri}/CaseDefect/{case_id}")
        case_fields = [
            f"{iri(props['case_defect_id'])} {lit(case_id)}",
            f"{iri(props['case_defect_mkt_defect_id'])} {lit(action.market_defect_code)}",
            f"{iri(props['case_defect_root_cause_id'])} {lit(parent_id)}",
            f"{iri(props['case_defect_long_action_id'])} {lit(action_source_id)}",
        ]
        if action.manufacturing_defect_id:
            case_fields.append(f"{iri(props['case_defect_mfg_defect_id'])} {lit(action.manufacturing_defect_id)}")
        triples.append(f"{case_subject} a {iri(classes['case_defect'])} ; " + " ; ".join(case_fields) + " .")

    if triples:
        lines.append("INSERT DATA {\n  " + "\n  ".join(triples) + "\n}")
    return {"executed": False, "preview_ready": True, "sparql_update_preview": "\n\n".join(lines)}


@router.get("/debug/mcp/latest-sparql")
def debug_mcp():
    return {"sparql": graphstudio_module.LAST_SPARQL}


@router.get("/debug/multimodal/latest-request")
def debug_multimodal():
    return LATEST_TRACE


@router.get("/health/integrations")
def integration_health():
    result = {
        "milvus": {"configured_uri": settings.milvus_uri, "collection": settings.milvus_collection},
        "embedding": {"configured": bool(settings.embedding_api_key), "model": settings.embedding_model,
                     "dimensions": settings.embedding_dimensions},
        "graphstudio_mcp": {"transport": settings.graphstudio_mcp_transport,
                             "url": settings.graphstudio_mcp_url},
        "yolo": {"configured": bool(settings.yolo_api_url)},
        "vlm": {"configured": bool(settings.vlm_api_url)},
    }
    try:
        result["milvus"].update(defect_index.health())
    except Exception as exc:
        result["milvus"]["error"] = f"{type(exc).__name__}: {exc}"
    return result
