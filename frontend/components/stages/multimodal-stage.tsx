"use client";
import { useMemo, useState } from "react";
import { AlertCircle, ArrowLeft, ArrowRight, Check, CheckCircle2, FileImage, Image as ImageIcon, Loader2, RefreshCw, ShieldCheck, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { ComplaintDetail, Step1Result, Step2Result } from "@/lib/types";
import { pretty } from "@/lib/utils";

function extractVlmText(payload: unknown): string {
  if (!payload) return "暂无 VLM 文本结果";
  if (typeof payload === "string") return payload;
  if (typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    for (const key of ["description", "text", "caption", "content", "answer", "result", "raw_text"]) {
      if (typeof obj[key] === "string") return obj[key] as string;
    }
    for (const key of Object.keys(obj)) {
      const found = extractVlmText(obj[key]);
      if (found !== "暂无 VLM 文本结果" && found.length > 0 && found.length < 3000) return found;
    }
  }
  return "未找到可展示的文本字段，原始响应请查看调试信息。";
}

type Detection = { x: number; y: number; width: number; height: number; label?: string; score?: number };
function extractDetections(payload: unknown): Detection[] {
  const found: Detection[] = [];
  const visited = new Set<unknown>();
  const parseBox = (item: any): Detection | null => {
    if (!item || typeof item !== "object") return null;
    let coords: number[] | null = null;
    const raw = item.bbox ?? item.box ?? item.xyxy ?? item.coordinates;
    if (Array.isArray(raw) && raw.length >= 4) coords = raw.slice(0, 4).map(Number);
    else if (raw && typeof raw === "object") {
      const a = raw.x1 ?? raw.left ?? raw.x;
      const b = raw.y1 ?? raw.top ?? raw.y;
      const c = raw.x2 ?? (raw.width !== undefined && a !== undefined ? Number(a) + Number(raw.width) : undefined);
      const d = raw.y2 ?? (raw.height !== undefined && b !== undefined ? Number(b) + Number(raw.height) : undefined);
      if ([a, b, c, d].every((v) => v !== undefined && Number.isFinite(Number(v)))) coords = [Number(a), Number(b), Number(c), Number(d)];
    } else {
      const a = item.x1 ?? item.left ?? item.x;
      const b = item.y1 ?? item.top ?? item.y;
      const c = item.x2 ?? (item.width !== undefined && a !== undefined ? Number(a) + Number(item.width) : undefined);
      const d = item.y2 ?? (item.height !== undefined && b !== undefined ? Number(b) + Number(item.height) : undefined);
      if ([a, b, c, d].every((v) => v !== undefined && Number.isFinite(Number(v)))) coords = [Number(a), Number(b), Number(c), Number(d)];
    }
    if (!coords || coords.some((n) => !Number.isFinite(n))) return null;
    const [x1, y1, x2, y2] = coords;
    return { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1), label: String(item.class_name ?? item.label ?? item.class ?? item.name ?? "缺陷"), score: Number(item.confidence ?? item.score ?? item.probability ?? NaN) };
  };
  const walk = (value: any, depth = 0) => {
    if (!value || typeof value !== "object" || depth > 7 || visited.has(value)) return;
    visited.add(value);
    if (Array.isArray(value)) {
      const batch = value.map(parseBox).filter(Boolean) as Detection[];
      if (batch.length) found.push(...batch);
      else value.forEach((child) => walk(child, depth + 1));
      return;
    }
    for (const [key, child] of Object.entries(value)) {
      if (["detections", "boxes", "predictions", "objects", "instances", "results"].includes(key.toLowerCase())) walk(child, depth + 1);
    }
  };
  walk(payload);
  return found;
}

function DetectionImage({ src, yolo, filename }: { src: string; yolo?: unknown; filename: string }) {
  const [size, setSize] = useState({ width: 1000, height: 700 });
  const boxes = useMemo(() => extractDetections(yolo), [yolo]);
  const normalized = boxes.length > 0 && boxes.every((b) => Math.max(Math.abs(b.x), Math.abs(b.y), Math.abs(b.x + b.width), Math.abs(b.y + b.height)) <= 1.01);
  const rendered = normalized ? boxes.map((b) => ({ ...b, x: b.x * size.width, y: b.y * size.height, width: b.width * size.width, height: b.height * size.height })) : boxes;
  return <div className="overflow-hidden rounded-md border border-[#e3e8eb] bg-white">
    <div className="flex items-center justify-between border-b border-[#edf0f2] px-3 py-2"><span className="flex min-w-0 items-center gap-2 text-[11px] font-semibold text-[#53616b]"><FileImage size={13} className="text-[#16815b]"/><span className="truncate">{filename}</span></span><Badge variant={boxes.length ? "success" : "outline"}>{boxes.length ? `${boxes.length} 个检测框` : "无可绘制框"}</Badge></div>
    <div className="image-stage flex min-h-[170px] items-center justify-center"><img src={src} alt={filename} onLoad={(event) => setSize({ width: event.currentTarget.naturalWidth || 1000, height: event.currentTarget.naturalHeight || 700 })}/>
      {boxes.length > 0 && <svg viewBox={`0 0 ${size.width} ${size.height}`} preserveAspectRatio="xMidYMid meet">{rendered.map((b, i) => <g key={i}><rect x={b.x} y={b.y} width={b.width} height={b.height} fill="rgba(4,137,90,0.06)" stroke="#00a66a" strokeWidth={Math.max(2, size.width / 550)}/><rect x={b.x} y={Math.max(0, b.y - 24)} width={Math.min(size.width - b.x, Math.max(88, (b.label || "缺陷").length * 13 + 26))} height={23} fill="#007a53"/><text x={b.x + 6} y={Math.max(16, b.y - 8)} fill="white" fontSize={Math.max(13, size.width / 65)} fontWeight="600">{b.label}{Number.isFinite(b.score) ? ` ${(b.score! * 100).toFixed(0)}%` : ""}</text></g>)}</svg>}
    </div><div className="px-3 py-2 text-[10px] text-[#8a959d]">{boxes.length ? "根据 YOLO 返回的 bbox / xyxy 字段绘制；坐标自动识别归一化或像素格式。" : "服务响应中未发现标准 bbox 字段，原始 JSON 可在多模态调试面板查看。"}</div>
  </div>;
}

export function MultimodalStage(props: {
  complaint: ComplaintDetail | null; textConfirmedCode: string; step1: Step1Result | null;
  step2: Step2Result | null; selectedFinalCode: string; setSelectedFinalCode: (code: string) => void;
  finalConfirmedCode: string; busy: string; debugMulti: unknown; showMulti: boolean;
  onRun: () => void; onConfirm: () => void; onPrev: () => void; onNext: () => void;
  onToggleDebug: (open: boolean) => void; onRefreshDebug: () => void;
}) {
  const { complaint, textConfirmedCode, step1, step2, selectedFinalCode, setSelectedFinalCode, finalConfirmedCode, busy, debugMulti, showMulti, onRun, onConfirm, onPrev, onNext, onToggleDebug, onRefreshDebug } = props;
  return <>
    <div className="mb-5 flex items-start justify-between gap-4"><div><div className="mb-1 text-[10px] font-bold uppercase tracking-[.14em] text-[#16815b]">STEP 03 · MULTIMODAL REVIEW</div><h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[#18232b]">多模态缺陷裁决</h1><p className="mt-1.5 max-w-3xl text-[13px] leading-5 text-[#68747e]">将投诉关联图片并行发送至远程 YOLO 目标检测和 VLM 图文理解服务。服务异常或无图片时按 PRD 降级，绝不伪造推理结果。</p></div><Badge variant={step2?.inference_status === "success" ? "success" : "info"}>{step2?.inference_status || "待执行"}</Badge></div>
    <Card className="mb-4"><CardHeader><div><CardTitle>文本侧已确认缺陷</CardTitle><p className="mt-1 text-[10px] text-[#89949c]">多模态裁决的输入基准</p></div><Badge variant="success">人工确认</Badge></CardHeader><CardContent><div className="flex items-center justify-between rounded-md bg-[#f5f8f6] px-3 py-2.5"><div><div className="code text-[12px] font-bold text-[#087850]">{textConfirmedCode || "—"}</div><div className="mt-0.5 text-[11px] text-[#64736a]">{step1?.candidates?.find((x) => x.code === textConfirmedCode)?.name || complaint?.provided_defect_name || "标准市场缺陷"}</div></div><Badge variant="outline">{complaint?.image_urls?.length || 0} 张关联图片</Badge></div></CardContent></Card>
    <div className="mb-3 flex items-center justify-between"><div><div className="text-[13px] font-semibold text-[#26343b]">图片与检测结果</div><p className="mt-1 text-[10px] text-[#89949c]">支持一条投诉多张图片；检测框从 YOLO 响应中的 bbox / xyxy 字段读取。</p></div><Button onClick={onRun} disabled={!textConfirmedCode || busy === "step2"}>{busy === "step2" ? <Loader2 size={14} className="animate-spin"/> : <Sparkles size={14}/>}调用 YOLO + VLM</Button></div>
    {complaint?.image_urls?.length ? <div className="grid grid-cols-2 gap-3">{complaint.image_urls.map((imageUrl, index) => {
      const result = step2?.images?.find((item) => item.image === imageUrl.split("/").pop()) || step2?.images?.[index];
      return <div key={imageUrl} className="space-y-2"><DetectionImage src={imageUrl} yolo={result?.yolo} filename={result?.image || `投诉图片 ${index + 1}`}/>{!!result?.vlm && <div className="rounded-md border border-[#e5eaed] bg-[#fbfcfc] p-2.5"><div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold text-[#56636c]"><Sparkles size={12} className="text-[#16815b]"/>VLM 图文理解</div><p className="text-[10px] leading-4 text-[#66737c]">{extractVlmText(result.vlm)}</p></div>}{result?.error && <div className="rounded border border-[#f1d0cb] bg-[#fff8f7] p-2 text-[10px] text-[#a84a40]">本图片推理失败：{result.error}</div>}</div>;
    })}</div> : <div className="rounded-md border border-dashed border-[#d9e1e5] bg-[#fafbfc] px-4 py-10 text-center"><ImageIcon size={24} className="mx-auto mb-2 text-[#a3adb4]"/><div className="text-[12px] font-semibold text-[#56636c]">该投诉没有关联图片</div><p className="mt-1 text-[10px] text-[#8b969e]">按 PRD 规则跳过图像推理，使用人工确认的文本缺陷编码继续流程。</p></div>}
    {step2 && <>
      <div className="mt-4 rounded-md border border-[#e3e8eb] bg-[#fafbfb] p-3"><div className="flex items-center justify-between"><div className="text-[11px] font-semibold text-[#43515a]">多模态处理状态</div><Badge variant={step2.inference_status === "success" ? "success" : step2.inference_status === "fallback" ? "warning" : "outline"}>{step2.inference_status}</Badge></div><div className="mt-1.5 text-[10px] leading-4 text-[#79858d]">{step2.message || "未返回处理说明"}</div>
        {step2.multimodal_candidates?.length ? <div className="mt-3 border-t border-[#e6ebee] pt-2"><div className="mb-2 text-[10px] font-semibold text-[#5e6a72]">图文联合检索候选</div>{step2.multimodal_candidates.map((candidate) => <button key={candidate.code} onClick={() => setSelectedFinalCode(candidate.code)} className={`flex w-full items-center justify-between rounded px-2.5 py-2 text-left ${selectedFinalCode === candidate.code ? "bg-[#eaf4ee]" : "hover:bg-[#f0f3f4]"}`}><span className="min-w-0"><span className="code mr-2 text-[10px] font-bold text-[#43544b]">{candidate.code}</span><span className="text-[11px] text-[#56636b]">{candidate.name}</span></span><span className="text-[10px] font-bold tabular-nums text-[#64766b]">{(candidate.similarity * 100).toFixed(1)}%</span></button>)}</div> : null}
      </div>
      <Card className="mt-4"><CardHeader><div><CardTitle>人工锁定最终缺陷编码</CardTitle><p className="mt-1 text-[10px] text-[#89949c]">多模态服务只提供证据和候选；最终编码仍由工程师确认。</p></div><ShieldCheck size={17} className="text-[#16815b]"/></CardHeader><CardContent><div className="grid grid-cols-[1fr_auto] gap-2"><Input value={selectedFinalCode} onChange={(e) => setSelectedFinalCode(e.target.value)} placeholder="输入 / 选择最终 MktDefect 编码"/><Button onClick={onConfirm} disabled={!selectedFinalCode.trim() || busy === "confirm-final"}>{busy === "confirm-final" ? <Loader2 size={13} className="animate-spin"/> : <Check size={13}/>}确认最终缺陷</Button></div>{finalConfirmedCode && <div className="mt-2 text-[10px] text-[#218052]"><CheckCircle2 size={13} className="mr-1 inline"/>已锁定：<span className="code font-bold">{finalConfirmedCode}</span></div>}</CardContent></Card>
    </>}
    <details className="debug-panel mt-4" open={showMulti} onToggle={(e) => onToggleDebug((e.currentTarget as HTMLDetailsElement).open)}><summary className="flex items-center justify-between">YOLO / VLM 接口调试信息 <span className="font-normal text-[#9aa4ab]">请求 / 响应 JSON</span></summary><div className="p-3"><div className="mb-2 flex justify-end"><Button size="sm" variant="outline" onClick={onRefreshDebug}><RefreshCw size={12}/>刷新</Button></div><pre className="json-box">{debugMulti === null ? "尚未读取调试信息" : pretty(debugMulti)}</pre></div></details>
    <div className="action-footer"><Button variant="outline" onClick={onPrev}><ArrowLeft size={14}/>返回文本标准化</Button><div className="flex items-center gap-3"><span className="text-[10px] text-[#89949c]">确认最终缺陷后查询知识图谱</span><Button onClick={onNext} disabled={!finalConfirmedCode}>下一步：根因分析<ArrowRight size={14}/></Button></div></div>
  </>;
}
