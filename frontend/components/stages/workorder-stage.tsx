"use client";
import { AlertCircle, ArrowLeft, CheckCircle2, ClipboardCheck, FileSpreadsheet, ShieldCheck, Workflow } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { BufferData, Dimension, WorkOrder } from "@/lib/types";

type SelectedRoot = {
  source_type: "graph" | "ui_new";
  source_id: string;
  name: string;
  dimension: Dimension;
  actions: { source_type: "graph" | "ui_new"; source_id: string; name: string }[];
};

function workOrderTypeName(kind: string) {
  const labels: Record<string, string> = {
    inspect: "设备点检工单",
    training: "班组培训工单",
    gbi: "GBI 线边 / 来料加严抽检工单",
    sqe: "SQE 供应商协同工单",
    method: "作业指导书修订工单",
    environment: "环境参数检查工单",
    measurement: "测量设备校准 / 检测方法验证工单"
  };
  return labels[kind] || kind;
}

function resultBadge(result: string) {
  if (result === "pass") return <Badge variant="success">验证有效</Badge>;
  if (result === "fail") return <Badge variant="danger">验证未通过</Badge>;
  if (result === "pending") return <Badge variant="warning">待验证</Badge>;
  return <Badge variant="outline">待处理</Badge>;
}

export function WorkorderStage(props: {
  selectedRoots: SelectedRoot[];
  hasMaterial: boolean;
  materialType: "gbi" | "sqe";
  setMaterialType: (value: "gbi" | "sqe") => void;
  canGenerateOrders: boolean;
  busy: string;
  orders: WorkOrder[];
  buffer: BufferData;
  flushResult: { preview_ready: boolean; sparql_update_preview: string } | null;
  onGenerateOrders: () => void;
  onSubmitResult: (orderNo: string, result: "pass" | "pending" | "fail") => void;
  onGenerateFlushPreview: () => void;
  onPrev: () => void;
}) {
  const p = props;
  const actionCount = p.selectedRoots.reduce((n, root) => n + root.actions.length, 0);
  const bufferCount = (p.buffer.root_causes?.length || 0) + (p.buffer.actions?.length || 0);
  return <>
    <div className="mb-5 flex items-start justify-between gap-4"><div><div className="mb-1 text-[10px] font-bold uppercase tracking-[.14em] text-[#16815b]">STEP 05 · ACTION & VALIDATION</div><h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[#18232b]">整改工单与验证闭环</h1><p className="mt-1.5 max-w-3xl text-[13px] leading-5 text-[#68747e]">根据根因维度生成对应 MOM 模拟工单。工单执行结果必须人工录入，验证状态更新到 POC 缓冲覆盖层。</p></div><Badge variant="warning">模拟 MOM</Badge></div>
    <Card className="mb-4">
      <CardHeader><div><CardTitle>待下发工单摘要</CardTitle><p className="mt-1 text-[10px] text-[#89949c]">每条根因单独生成工单，工单只包含与该根因绑定的措施。</p></div><ClipboardCheck size={17} className="text-[#16815b]"/></CardHeader>
      <CardContent>
        <div className="grid grid-cols-3 gap-2"><div className="rounded bg-[#f7f9fa] p-2.5"><div className="micro-label">选中根因</div><div className="mt-1 text-lg font-semibold text-[#33434b]">{p.selectedRoots.length}</div></div><div className="rounded bg-[#f7f9fa] p-2.5"><div className="micro-label">选中措施</div><div className="mt-1 text-lg font-semibold text-[#33434b]">{actionCount}</div></div><div className="rounded bg-[#f7f9fa] p-2.5"><div className="micro-label">预计工单数</div><div className="mt-1 text-lg font-semibold text-[#33434b]">{p.selectedRoots.length}</div></div></div>
        {p.hasMaterial && <div className="mt-3 rounded-md border border-[#f0e0b7] bg-[#fffbf1] p-3"><div className="text-[11px] font-semibold text-[#80621a]">物料类根因：请选择工单类型</div><div className="mt-2 flex gap-4"><label className="flex items-center gap-2 text-[11px] text-[#675a38]"><input type="radio" name="materialType" checked={p.materialType === "gbi"} onChange={() => p.setMaterialType("gbi")} className="accent-[#987400]"/>GBI 线边 / 来料加严抽检</label><label className="flex items-center gap-2 text-[11px] text-[#675a38]"><input type="radio" name="materialType" checked={p.materialType === "sqe"} onChange={() => p.setMaterialType("sqe")} className="accent-[#987400]"/>SQE 供应商协同</label></div></div>}
        {!p.canGenerateOrders && <div className="mt-3 flex items-center gap-2 text-[10px] text-[#a57920]"><AlertCircle size={13}/>{!p.selectedRoots.length ? "请返回根因分析，至少选择一条根因。" : "每条已选根因必须至少勾选一条对应长期措施。"}</div>}
        <Button className="mt-3" onClick={p.onGenerateOrders} disabled={!p.canGenerateOrders || p.busy === "orders"}>{p.busy === "orders" ? "正在生成…" : <Workflow size={14}/>}生成模拟 MOM 工单</Button>
      </CardContent>
    </Card>
    {p.orders.length > 0 && <>
      <div className="mb-2 flex items-center justify-between"><div className="text-[13px] font-semibold text-[#26343b]">工单执行与验证</div><Badge variant="info">{p.orders.length} 张工单</Badge></div>
      <div className="space-y-3">{p.orders.map((order) => <Card key={order.work_order_no}>
        <CardHeader><div><div className="flex flex-wrap items-center gap-2"><span className="code text-[12px] font-bold text-[#30423a]">{order.work_order_no}</span>{resultBadge(order.work_result)}</div><p className="mt-1 text-[10px] text-[#8a959d]">工单类型：{workOrderTypeName(order.work_order_type)}</p></div><Badge variant="outline">MOM 模拟</Badge></CardHeader>
        <CardContent><div className="rounded-md bg-[#f7f9fa] p-3"><div className="micro-label">工单内容</div><p className="mt-1 text-[11px] leading-5 text-[#58656d]">{order.work_content}</p></div><div className="mt-3 grid grid-cols-2 gap-3"><div><div className="micro-label mb-1">关联根因</div>{order.root_causes.map((root) => <div key={root.source_id} className="text-[11px] text-[#58656d]">{root.dimension} · {root.name}</div>)}</div><div><div className="micro-label mb-1">关联措施</div>{order.actions.map((action) => <div key={action.source_id} className="text-[11px] text-[#58656d]">{action.name}</div>)}</div></div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#edf0f2] pt-3"><span className="text-[10px] font-semibold text-[#69767e]">人工录入执行结果</span><div className="flex gap-1.5"><Button size="sm" variant={order.work_result === "pass" ? "soft" : "outline"} onClick={() => p.onSubmitResult(order.work_order_no, "pass")} disabled={p.busy === `result-${order.work_order_no}`}><CheckCircle2 size={12}/>合格</Button><Button size="sm" variant={order.work_result === "pending" ? "soft" : "outline"} onClick={() => p.onSubmitResult(order.work_order_no, "pending")} disabled={p.busy === `result-${order.work_order_no}`}>待验证</Button><Button size="sm" variant={order.work_result === "fail" ? "danger" : "outline"} onClick={() => p.onSubmitResult(order.work_order_no, "fail")} disabled={p.busy === `result-${order.work_order_no}`}><AlertCircle size={12}/>验证未通过</Button></div></div>
        </CardContent>
      </Card>)}</div>
    </>}
    <Card className="mt-4">
      <CardHeader><div><CardTitle>知识回流 · SPARQL Update 预览</CardTitle><p className="mt-1 text-[10px] text-[#89949c]">仅对本地缓冲记录生成预览。此 POC 不会调用 MCP 执行写入。</p></div><ShieldCheck size={17} className="text-[#16815b]"/></CardHeader>
      <CardContent><div className="grid grid-cols-2 gap-2"><div className="rounded bg-[#f7f9fa] p-2.5"><div className="micro-label">新增根因缓冲</div><div className="mt-1 text-lg font-semibold text-[#34434b]">{p.buffer.root_causes?.length || 0}</div></div><div className="rounded bg-[#f7f9fa] p-2.5"><div className="micro-label">新增措施缓冲</div><div className="mt-1 text-lg font-semibold text-[#34434b]">{p.buffer.actions?.length || 0}</div></div></div>
        <Button variant="secondary" className="mt-3" onClick={p.onGenerateFlushPreview} disabled={!bufferCount || p.busy === "flush"}>{p.busy === "flush" ? "正在生成…" : <FileSpreadsheet size={13}/>}生成 SPARQL Update 预览</Button>
        {!bufferCount && <p className="mt-2 text-[10px] text-[#9aa4ab]">当前没有本地新增根因或措施，Flush 暂不可用。</p>}
        {p.flushResult && <div className="mt-3"><div className="mb-2 flex items-center gap-2"><Badge variant={p.flushResult.preview_ready ? "success" : "warning"}>{p.flushResult.preview_ready ? "预览已生成" : "映射待完善"}</Badge><span className="text-[10px] text-[#87929a]">executed = false</span></div><pre className="json-box">{p.flushResult.sparql_update_preview}</pre><div className="mt-2 flex items-center gap-2 text-[10px] text-[#a57920]"><ShieldCheck size={12}/>仅供审阅，不会执行写入 GraphStudio。</div></div>}
      </CardContent>
    </Card>
    <div className="action-footer"><Button variant="outline" onClick={p.onPrev}><ArrowLeft size={14}/>返回根因与措施</Button><div className="text-[10px] text-[#89949c]">POC 闭环完成后，可继续调整工单结果并观察右侧图谱状态。</div></div>
  </>;
}
