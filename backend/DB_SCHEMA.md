# DB Schema v0.2（SQLite POC 缓冲）

本地 SQLite 不复制客户整套 Hidata 本体。GraphStudio 是 MktDefect、CaseDefect、RootCause、LongTermAction 的事实来源；SQLite 只保存上传投诉、人工新增实体、模拟工单以及 GraphStudio 动作实体的本地验证状态。

## voc_complaint

| 字段 | 说明 |
|---|---|
| complaint_id | POC 内唯一投诉 ID；优先使用舆情ID，缺失时生成 |
| source_record_id | 原始舆情ID |
| category / brand / platform | 品类、品牌、平台 |
| provided_defect_name | 三级标签(缺陷名称) |
| fine_defect_label | 四级标签 |
| raw_text | 用户原声 |
| product_model | 型号 |
| source_type / source_channel | 来源、来源渠道 |
| original_url / nickname / sync_time / province | 其他 CSV 字段 |
| source_fields_json | 保留整行源字段 |
| image_paths_json | 一对多图片文件路径 JSON 数组 |
| standard_market_defect_code | 文本检索后人工确认的 MktDefect.id |
| final_defect_code | 多模态裁决后人工确认的最终 MktDefect.id |

## buffered_root_cause

只存 UI 手动新增的 RootCause，不复制 GraphStudio 查询结果。`dimension` 限定为人/机/料/法/环/测；同时保存新增根因所处的 `market_defect_code` 和可选 `manufacturing_defect_id`，为 CaseDefect 关联预览保留业务上下文。

## buffered_long_term_action

只存 UI 手动新增的 LongTermAction；`root_cause_source_type + root_cause_source_id` 必须将措施关联到 GraphStudio 根因或本地新建根因，满足 1:N。同时保存 `market_defect_code` 和可选 `manufacturing_defect_id`，用于生成 CaseDefect 预览关联。生成工单时会校验本地新增措施是否确实属于所选根因及缺陷上下文。

## action_validation_overlay

以 `(source_type, source_id)` 唯一键跟踪图谱或 UI 新增措施的 POC 验证状态。`source_type=graph` 时 `source_id` 是 GraphStudio 长期措施 ID；`ui_new` 时是 SQLite 缓冲 ID。该表不回写 GraphStudio。

## mock_mom_workorder

保存模拟工单；根因和措施以 JSON 快照保留来源类型、稳定 ID、名称和维度，工单关闭结果驱动 `action_validation_overlay` 更新。

> v0.1 SQLite Schema 与 v0.2 不兼容。升级时停止旧 POC，并备份后删除旧 `poc.db`，让新模型重建；不要把本地 POC DB 当成客户业务主数据。
