from pydantic import BaseModel, Field
from typing import Any, Literal

Dimension = Literal["人", "机", "料", "法", "环", "测"]
WorkResult = Literal["pending", "pass", "fail"]
SourceType = Literal["graph", "ui_new"]


class RootCauseCreate(BaseModel):
    complaint_id: str = Field(min_length=1)
    name: str = Field(min_length=1, max_length=1000)
    dimension: Dimension
    manufacturing_defect_id: str | None = None


class ActionCreate(BaseModel):
    complaint_id: str = Field(min_length=1)
    name: str = Field(min_length=1, max_length=1500)
    root_cause_source_type: SourceType
    root_cause_source_id: str = Field(min_length=1)
    manufacturing_defect_id: str | None = None


class SelectedAction(BaseModel):
    source_type: SourceType
    source_id: str = Field(min_length=1)
    name: str = Field(min_length=1)


class SelectedRootCause(BaseModel):
    source_type: SourceType
    source_id: str = Field(min_length=1)
    name: str = Field(min_length=1)
    dimension: Dimension
    actions: list[SelectedAction] = Field(min_length=1)


class WorkOrderCreate(BaseModel):
    complaint_id: str
    selected_root_causes: list[SelectedRootCause] = Field(min_length=1)
    material_work_order_type: Literal["gbi", "sqe"] | None = None


class WorkOrderResult(BaseModel):
    work_result: WorkResult


class DefectConfirm(BaseModel):
    complaint_id: str
    market_defect_code: str = Field(min_length=1)


class FinalDefectConfirm(BaseModel):
    complaint_id: str
    final_defect_code: str = Field(min_length=1)
