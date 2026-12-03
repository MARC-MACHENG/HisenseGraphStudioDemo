"use client";
import { useMemo } from "react";
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, GitBranch, Loader2, Plus, RefreshCw, ShieldCheck, Wrench } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { Dimension, GraphResult, LongTermAction, RootCause } from "@/lib/types";

const dimensions: Dimension[] = ["人", "机", "料", "法", "环", "测"];
const rootKey = (root: RootCause) => `${root.source_type}:${root.source_id}`;
const actionKey = (action: LongTermAction) => `${action.source_type}:${action.source_id}`;
function statusBadge(status?: string) {
  if (["valid", "pass", "有效", "合格"].includes(status || "")) return <Badge variant="success">验证有效</Badge>;
  if (["invalid", "fail", "验证未通过"].includes(status || "")) return <Badge variant="danger">验证未通过</Badge>;
  if (["pending", "待验证"].includes(status || "")) return <Badge variant="warning">待验证</Badge>;
  return <Badge variant="outline">待处理</Badge>;
}

export function GraphStage(props: {
  selectedId: string; finalConfirmedCode: string; graph: GraphResult | null; roots: RootCause[];
  selectedRoots: string[]; selectedActions: Record<string, string[]>; busy: string;
  rootName: string; setRootName: (value: string) => void; rootDimension: Dimension; setRootDimension: (value: Dimension) => void;
  actionName: string; setActionName: (value: string) => void; actionParent: string; setActionParent: (value: string) => void;
  showSparql: boolean; debugSparql: string | null;
  onQuery: () => void; onToggleRoot: (root: RootCause, checked: boolean) => void;
  onToggleAction: (root: RootCause, action: LongTermAction, checked: boolean) => void;
  onAddRoot: () => void; onAddAction: () => void; onPrev: () => void; onNext: () => void;
  onToggleDebug: (open: boolean) => void; onRefreshDebug: () => void;
}) {
  const p = props;
  const actionCount = useMemo(() => p.roots.reduce((n, root) => n + root.long_term_actions.length, 0), [p.roots]);
  const selectedActionCount = p.roots.reduce((n, root) => n + (p.selectedActions[rootKey(root)] || []).length, 0);
  return <>
    <div className="mb-5 flex items-start justify-between gap-4"><div><div className="mb-1 text-[10px] font-bold uppercase tracking-[.14em] text-[#16815b]">STEP 04 · KNOWLEDGE GRAPH</div><h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[#18232b]">根因分析与整改措施确认</h1><p className="mt-1.5 max-w-3xl text-[13px] leading-5 text-[#68747e]">基于最终市场缺陷编码，通过 GraphStudio MCP 只读查询 CaseDefect 历史案例，人工多选根因和对应长期措施。新建实体只进入 SQLite 缓冲。</p></div><Badge variant="info">Human-in-the-loop</Badge></div>
    <Card className="mb-4"><CardHeader><div><CardTitle>当前图谱查询条件</CardTitle><p className="mt-1 text-[10px] text-[#89949c]">优先使用 Hidata 缺陷 ID；种子字典缺少 ID 时按缺陷名称精确定位</p></div><GitBranch size={17} className="text-[#16815b]"/></CardHeader><CardContent><div className="flex items-center justify-between rounded-md bg-[#f6f8f9] px-3 py-2.5"><div><div className="code text-[12px] font-bold text-[#087850]">{p.finalConfirmedCode.startsWith("NAME::") ? `按名称定位：${p.finalConfirmedCode.slice(6)}` : p.finalConfirmedCode}</div><div className="mt-0.5 text-[11px] text-[#68747c]">{p.graph?.market_defect?.name || "待查询市场缺陷"}</div></div><Button onClick={p.onQuery} disabled={!p.finalConfirmedCode || p.busy === "graph"}>{p.busy === "graph" ? <Loader2 size={14} className="animate-spin"/> : <RefreshCw size={14}/>}查询 GraphStudio</Button></div></CardContent></Card>
    {p.graph && <>
      <div className="mb-3 grid grid-cols-3 gap-2"><div className="rounded-md border border-[#e4e9ec] p-3"><div className="micro-label">制造缺陷关联</div><div className="mt-1 text-lg font-semibold text-[#33434b]">{p.graph.manufacturing_defects?.length || 0}</div></div><div className="rounded-md border border-[#e4e9ec] p-3"><div className="micro-label">候选根因</div><div className="mt-1 text-lg font-semibold text-[#33434b]">{p.roots.length}</div></div><div className="rounded-md border border-[#e4e9ec] p-3"><div className="micro-label">长期整改措施</div><div className="mt-1 text-lg font-semibold text-[#33434b]">{actionCount}</div></div></div>
      {!!p.graph.manufacturing_defects?.length && <div className="mb-3 rounded-md border border-[#e6eaed] bg-[#fafbfc] p-3"><div className="mb-1 text-[10px] font-semibold text-[#66737c]">关联制造缺陷 ID</div><div className="flex flex-wrap gap-2">{p.graph.manufacturing_defects.map((item) => <Badge key={item.id} variant="outline">{item.name || item.id}</Badge>)}</div></div>}
      <div className="mb-2 flex items-center justify-between"><div><div className="text-[13px] font-semibold text-[#26343b]">候选根因与长期措施</div><p className="mt-1 text-[10px] text-[#89949c]">必须至少选择一条根因及其对应的一条长期措施，才能生成工单。</p></div><Badge variant="outline">{p.selectedRoots.length} 根因已选</Badge></div>
      {p.roots.length ? <div className="space-y-3">{p.roots.map((root) => {
        const key = rootKey(root), checkedRoot = p.selectedRoots.includes(key);
        return <Card key={key}><div className="flex items-start gap-3 px-3.5 py-3"><Checkbox checked={checkedRoot} onCheckedChange={(checked) => p.onToggleRoot(root, checked === true)} className="mt-0.5"/><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="text-[12px] font-semibold text-[#34434a]">{root.name}</span><Badge variant="info">{root.dimension}</Badge>{root.source_type === "ui_new" ? <Badge variant="warning">本地新增</Badge> : <Badge variant="outline">GraphStudio</Badge>}</div><div className="mt-1 code text-[9px] text-[#9aa4ab]">ID: {root.source_id}</div></div><span className="text-[10px] text-[#8d989f]">{root.long_term_actions.length} 项措施</span></div>
          <div className="border-t border-[#edf0f2] bg-[#fbfcfc] px-3.5 py-2.5">{root.long_term_actions.length ? <div className="space-y-2">{root.long_term_actions.map((action) => {
            const aKey = actionKey(action), checked = (p.selectedActions[key] || []).includes(aKey);
            return <div key={aKey} className="flex items-start gap-2.5"><Checkbox checked={checked} onCheckedChange={(value) => p.onToggleAction(root, action, value === true)} className="mt-0.5"/><div className="min-w-0 flex-1"><div className="text-[11px] leading-4 text-[#58656d]">{action.name}</div><div className="mt-1 flex items-center gap-2"><span className="code text-[9px] text-[#a0aab0]">{action.source_id}</span>{action.source_type === "ui_new" ? <Badge variant="warning">缓冲新增</Badge> : null}{action.validation_status && statusBadge(action.validation_status)}</div></div></div>;
          })}</div> : <div className="text-[10px] text-[#9aa4ab]">该根因暂无关联长期措施，可在右侧新增措施并绑定到此根因。</div>}</div>
        </Card>;
      })}</div> : <div className="rounded-md border border-dashed border-[#d9e1e5] bg-[#fafbfc] px-4 py-8 text-center"><AlertCircle size={21} className="mx-auto mb-2 text-[#c49b3d]"/><div className="text-[12px] font-semibold text-[#59666e]">图谱中暂无历史根因</div><p className="mt-1 text-[10px] text-[#8b969e]">可人工新增根因及长期措施；新增记录只写入 SQLite POC 缓冲，不会自动写入 GraphStudio。</p></div>}
    </>}
    <div className="mt-4 grid grid-cols-2 gap-3">
      <Card><CardHeader><div><CardTitle>新增根因</CardTitle><p className="mt-1 text-[10px] text-[#89949c]">仅写入本地 SQLite 缓冲</p></div><Plus size={16} className="text-[#16815b]"/></CardHeader><CardContent><label className="field-label">根因描述</label><Textarea value={p.rootName} onChange={(e) => p.setRootName(e.target.value)} placeholder="输入经工程师确认的根本原因" rows={3}/><div className="mt-2"><label className="field-label">根因维度</label><select value={p.rootDimension} onChange={(e) => p.setRootDimension(e.target.value as Dimension)} className="h-9 w-full rounded-md border border-[#d8dfe4] bg-white px-3 text-sm outline-none focus:border-[#16875b]">{dimensions.map((dimension) => <option key={dimension} value={dimension}>{dimension}</option>)}</select></div><Button className="mt-3 w-full" variant="secondary" onClick={p.onAddRoot} disabled={!p.rootName.trim() || !p.finalConfirmedCode || !p.graph?.market_defect?.id || p.busy === "add-root"}>{p.busy === "add-root" ? <Loader2 size={13} className="animate-spin"/> : <Plus size={13}/>}保存到缓冲区</Button></CardContent></Card>
      <Card><CardHeader><div><CardTitle>新增长期整改措施</CardTitle><p className="mt-1 text-[10px] text-[#89949c]">必须绑定一条根因</p></div><Wrench size={16} className="text-[#16815b]"/></CardHeader><CardContent><label className="field-label">所属根因</label><select value={p.actionParent} onChange={(e) => p.setActionParent(e.target.value)} className="h-9 w-full rounded-md border border-[#d8dfe4] bg-white px-3 text-sm outline-none focus:border-[#16875b]"><option value="">请选择根因</option>{p.roots.map((root) => <option key={rootKey(root)} value={rootKey(root)}>{root.dimension} · {root.name.slice(0, 32)}</option>)}</select><label className="field-label mt-3">长期整改措施描述</label><Textarea value={p.actionName} onChange={(e) => p.setActionName(e.target.value)} placeholder="输入可执行、可验证的长期整改措施" rows={3}/><Button className="mt-3 w-full" variant="secondary" onClick={p.onAddAction} disabled={!p.actionName.trim() || !p.actionParent || !p.graph?.market_defect?.id || p.busy === "add-action"}>{p.busy === "add-action" ? <Loader2 size={13} className="animate-spin"/> : <Plus size={13}/>}保存并关联根因</Button></CardContent></Card>
    </div>
    <details className="debug-panel mt-4" open={p.showSparql} onToggle={(e) => p.onToggleDebug((e.currentTarget as HTMLDetailsElement).open)}><summary className="flex items-center justify-between">GraphStudio MCP 调试 <span className="font-normal text-[#9aa4ab]">最近执行的 SPARQL 查询</span></summary><div className="p-3"><div className="mb-2 flex justify-end"><Button size="sm" variant="outline" onClick={p.onRefreshDebug}><RefreshCw size={12}/>刷新</Button></div><pre className="json-box">{p.debugSparql === null ? "尚未读取调试查询" : p.debugSparql}</pre></div></details>
    <div className="action-footer"><Button variant="outline" onClick={p.onPrev}><ArrowLeft size={14}/>返回多模态裁决</Button><div className="flex items-center gap-3"><span className="text-[10px] text-[#89949c]">{p.selectedRoots.length} 条根因 · {selectedActionCount} 条措施已选择</span><Button onClick={p.onNext} disabled={!p.graph}>进入工单闭环<ArrowRight size={14}/></Button></div></div>
  </>;
}
