from datetime import datetime
from sqlalchemy import String, Integer, Text, DateTime, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from app.db import Base


class Complaint(Base):
    __tablename__ = "voc_complaint"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    complaint_id: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    source_record_id: Mapped[str | None] = mapped_column(String(256), nullable=True)
    category: Mapped[str | None] = mapped_column(String(128), nullable=True)
    brand: Mapped[str | None] = mapped_column(String(128), nullable=True)
    platform: Mapped[str | None] = mapped_column(String(256), nullable=True)
    provided_defect_name: Mapped[str | None] = mapped_column(String(512), nullable=True)  # 三级标签
    fine_defect_label: Mapped[str | None] = mapped_column(String(512), nullable=True)      # 四级标签
    raw_text: Mapped[str] = mapped_column(Text)
    product_model: Mapped[str | None] = mapped_column(String(256), nullable=True)
    source_type: Mapped[str | None] = mapped_column(String(128), nullable=True)
    source_channel: Mapped[str | None] = mapped_column(String(128), nullable=True)
    original_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    nickname: Mapped[str | None] = mapped_column(String(256), nullable=True)
    sync_time: Mapped[str | None] = mapped_column(String(64), nullable=True)
    province: Mapped[str | None] = mapped_column(String(128), nullable=True)
    source_fields_json: Mapped[str] = mapped_column(Text, default="{}")
    image_paths_json: Mapped[str] = mapped_column(Text, default="[]")
    cleaned_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    standard_market_defect_code: Mapped[str | None] = mapped_column(String(160), nullable=True)
    final_defect_code: Mapped[str | None] = mapped_column(String(160), nullable=True)
    step1_result_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    step2_result_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class BufferedRootCause(Base):
    __tablename__ = "buffered_root_cause"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(1000))
    dimension: Mapped[str] = mapped_column(String(8))
    market_defect_code: Mapped[str] = mapped_column(String(160))
    manufacturing_defect_id: Mapped[str | None] = mapped_column(String(160), nullable=True)
    source_type: Mapped[str] = mapped_column(String(32), default="ui_new")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class BufferedAction(Base):
    __tablename__ = "buffered_long_term_action"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    root_cause_source_type: Mapped[str | None] = mapped_column(String(32), nullable=True)
    root_cause_source_id: Mapped[str | None] = mapped_column(String(256), nullable=True)
    market_defect_code: Mapped[str] = mapped_column(String(160))
    manufacturing_defect_id: Mapped[str | None] = mapped_column(String(160), nullable=True)
    name: Mapped[str] = mapped_column(String(1500))
    source_type: Mapped[str] = mapped_column(String(32), default="ui_new")
    validation_status: Mapped[str] = mapped_column(String(16), default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class ActionValidationOverlay(Base):
    """POC-local validation state keyed by the source entity's stable identifier."""
    __tablename__ = "action_validation_overlay"
    __table_args__ = (UniqueConstraint("source_type", "source_id", name="uq_action_validation_source"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    source_type: Mapped[str] = mapped_column(String(32))  # graph | ui_new
    source_id: Mapped[str] = mapped_column(String(256))
    name: Mapped[str] = mapped_column(String(1500))
    validation_status: Mapped[str] = mapped_column(String(16), default="pending")
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class WorkOrder(Base):
    __tablename__ = "mock_mom_workorder"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    work_order_no: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    work_order_type: Mapped[str] = mapped_column(String(32))
    related_complaint_id: Mapped[str] = mapped_column(String(160))
    root_causes_json: Mapped[str] = mapped_column(Text)
    actions_json: Mapped[str] = mapped_column(Text)
    responsible_role: Mapped[str | None] = mapped_column(String(256), nullable=True)
    work_content: Mapped[str] = mapped_column(Text)
    work_result: Mapped[str] = mapped_column(String(16), default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
