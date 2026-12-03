"use client";
import { AlertCircle, ArrowLeft, ArrowRight, Check, CheckCircle2, Loader2, Search, ShieldCheck, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { ComplaintDetail, Step1Result } from "@/lib/types";

export function TextStage(props: {
  complaint: ComplaintDetail | null; selectedId: string; step1: Step1Result | null;
  selectedCode: string; setSelectedCode: (code: string) => void; textConfirmedCode: string;
  busy: string; onRun: () => void; onConfirm: () => void; onPrev: () => void; onNext: () => void;
}) {
  const { complaint, selectedId, step1, selectedCode, setSelectedCode, textConfirmedCode, busy, onRun, onConfirm, onPrev, onNext } = props;
  const candidateCodeLabel = (code?: string | null) => code?.startsWith("NAME::") ? "按缺陷名称定位" : (code || "缺少图谱编码");
  const confirmedLabel = textConfirmedCode.startsWith("NAME::") ? `名称定位：${textConfirmedCode.slice(6)}` : textConfirmedCode;
  return <>
    <div className="mb-5 flex items-start justify-between gap-4"><div><div className="mb-1 text-[10px] font-bold uppercase tracking-[.14em] text-[#16815b]">STEP 02 · TEXT MATCHING</div><h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[#18232b]">文本缺陷标准化</h1><p className="mt-1.5 max-w-3xl text-[13px] leading-5 text-[#68747e]">以 VOC 三级标签、四级标签和用户原声作为检索输入，召回 GraphStudio 标准缺陷字典中的 Top-5 候选。系统只推荐，不自动确认。</p></div><Badge variant="info">Milvus · Top 5</Badge></div>
    {!complaint ? <div className="rounded-md border border-dashed border-[#d9e1e5] bg-[#fafbfc] px-4 py-12 text-center"><AlertCircle size={22} className="mx-auto mb-2 text-[#a3adb4]"/><div className="text-[12px] font-semibold text-[#59666e]">尚未选择投诉</div><p className="mt-1 text-[10px] text-[#8b969e]">请先返回投诉接入页，从投诉记录池选择一条记录。</p></div> : <>
      <Card className="mb-4"><CardHeader><div><CardTitle>投诉文本上下文</CardTitle><p className="mt-1 text-[10px] text-[#89949c]">本次向量检索输入</p></div><Badge variant="outline">{complaint.complaint_id}</Badge></CardHeader><CardContent><div className="grid grid-cols-2 gap-3"><div className="rounded-md bg-[#f7f9fa] p-3"><div className="micro-label">三级标签 · 缺陷名称</div><div className="mt-1.5 text-[13px] font-semibold text-[#35434a]">{complaint.provided_defect_name || "未提供"}</div><div className="mt-3 micro-label">四级标签</div><div className="mt-1 text-[11px] text-[#64717a]">{complaint.fine_defect_label || "未提供"}</div></div><div className="rounded-md bg-[#f7f9fa] p-3"><div className="micro-label">用户原声 · 缺陷描述</div><p className="mt-1.5 max-h-[94px] overflow-y-auto whitespace-pre-wrap text-[11px] leading-5 text-[#59666e]">{complaint.raw_text || "未提供"}</p></div></div></CardContent></Card>
      <div className="mb-3 flex items-center justify-between"><div><div className="text-[13px] font-semibold text-[#26343b]">标准缺陷候选</div><p className="mt-1 text-[10px] text-[#89949c]">名称权重 {Math.round((step1?.name_weight ?? 0.65) * 100)}% · 阈值 {Math.round((step1?.threshold ?? 0.8) * 100)}% · 相似度仅作为排序依据</p></div><Button onClick={onRun} disabled={!selectedId || busy === "step1"}>{busy === "step1" ? <Loader2 size={14} className="animate-spin"/> : <Sparkles size={14}/>}执行文本检索</Button></div>
      {step1 && <>
        <div className={`mb-3 flex items-center gap-2 rounded-md border px-3 py-2.5 ${step1.is_new_defect ? "border-[#f0dca7] bg-[#fffaf0]" : "border-[#cfe5d7] bg-[#f4faf6]"}`}>{step1.is_new_defect ? <AlertCircle size={15} className="text-[#a87900]"/> : <CheckCircle2 size={15} className="text-[#36865e]"/>}<div className="flex-1"><div className="text-[11px] font-semibold text-[#46535b]">{step1.is_new_defect ? "新缺陷 / 未匹配" : "存在阈值内候选"}</div><div className="mt-0.5 text-[10px] text-[#78848b]">{step1.is_new_defect ? "最高候选相似度低于阈值 80%，请人工判断候选或填写已知缺陷编码；不要直接视为自动分类结果。" : `最佳候选 ${candidateCodeLabel(step1.best_candidate?.code)} · 相似度 ${(step1.best_candidate?.similarity || 0).toFixed(3)}`}</div></div><Badge variant={step1.is_new_defect ? "warning" : "success"}>{step1.is_new_defect ? "需人工判定" : "待人工确认"}</Badge></div>
        <Card><div className="border-b border-[#edf0f2] px-4 py-2.5 text-[10px] font-bold uppercase tracking-[.08em] text-[#87929a]">TOP 5 CANDIDATES</div>
          {step1.candidates?.map((candidate, index) => <div key={candidate.code} onClick={() => setSelectedCode(candidate.code)} className={`candidate-row ${selectedCode === candidate.code ? "selected" : ""}`}>
            <div className="pt-0.5"><input type="radio" name="text-candidate" checked={selectedCode === candidate.code} onChange={() => setSelectedCode(candidate.code)} className="accent-[#087850]"/></div>
            <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="code text-[11px] font-bold text-[#33434a]">{candidateCodeLabel(candidate.code)}</span><span className="text-[12px] font-semibold text-[#35434a]">{candidate.name}</span>{index === 0 && <Badge variant="info">Top 1</Badge>}</div><div className="mt-1 text-[10px] leading-4 text-[#849098]">{candidate.description || "暂无缺陷描述"}</div><div className="mt-2 flex flex-wrap gap-3 text-[9px] text-[#96a0a7]"><span>名称 {(candidate.name_similarity ?? candidate.similarity).toFixed(3)}</span><span>原声 {candidate.description_similarity == null ? "—" : candidate.description_similarity.toFixed(3)}</span><span>{candidate.classification || "未分类"}</span></div></div>
            <div className="pt-1"><div className="mb-1 flex justify-end text-[11px] font-bold tabular-nums text-[#52635a]">{(candidate.similarity * 100).toFixed(1)}%</div><div className="metric-track"><div className="metric-fill" style={{ width: `${Math.max(0, Math.min(100, candidate.similarity * 100))}%` }}/></div></div>
          </div>)}
          {!step1.candidates?.length && <div className="p-7 text-center text-[11px] text-[#98a2a9]">未返回标准缺陷候选，请检查 Milvus 字典索引。</div>}
        </Card>
        <Card className="mt-4"><CardHeader><div><CardTitle>人工确认标准市场缺陷</CardTitle><p className="mt-1 text-[10px] text-[#89949c]">选中候选后可修改编码；若未匹配，请输入经业务确认的既有缺陷编码。</p></div><ShieldCheck size={17} className="text-[#16815b]"/></CardHeader><CardContent><div className="grid grid-cols-[1fr_auto] gap-2"><Input value={selectedCode.startsWith("NAME::") ? `按名称定位：${selectedCode.slice(6)}` : selectedCode} onChange={(e) => setSelectedCode(e.target.value)} placeholder="选择候选编码 / 名称定位，或手工输入真实 MktDefect ID"/><Button onClick={onConfirm} disabled={!selectedCode.trim() || busy === "confirm-text"}>{busy === "confirm-text" ? <Loader2 size={13} className="animate-spin"/> : <Check size={13}/>}确认编码</Button></div>{textConfirmedCode && <div className="mt-2 flex items-center gap-2 text-[10px] text-[#218052]"><CheckCircle2 size={13}/>已确认：<span className="code font-bold">{confirmedLabel}</span></div>}</CardContent></Card>
      </>}
    </>}
    <div className="action-footer"><Button variant="outline" onClick={onPrev}><ArrowLeft size={14}/>返回投诉接入</Button><div className="flex items-center gap-3"><span className="text-[10px] text-[#89949c]">确认标准缺陷后可进入下一步</span><Button onClick={onNext} disabled={!textConfirmedCode}>下一步：多模态裁决<ArrowRight size={14}/></Button></div></div>
  </>;
}
