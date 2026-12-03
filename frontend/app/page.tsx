"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Check, CheckCircle2, ChevronRight, Loader2, RefreshCw, Search, ShieldCheck, Workflow, X } from "lucide-react";
import { api } from "@/lib/api";
import { cn, errorMessage } from "@/lib/utils";
import type { BufferData, Complaint, ComplaintDetail, Dimension, GraphResult, IntegrationHealth, LongTermAction, RootCause, Stage, Step1Result, Step2Result, WorkOrder } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { KnowledgeGraph } from "@/components/knowledge-graph";
import { IntakeStage } from "@/components/stages/intake-stage";
import { TextStage } from "@/components/stages/text-stage";
import { MultimodalStage } from "@/components/stages/multimodal-stage";
import { GraphStage } from "@/components/stages/graph-stage";
import { WorkorderStage } from "@/components/stages/workorder-stage";
import { HealthItem } from "@/components/health-item";
import { getRootKey, getActionKey, normalizeGraph } from "@/lib/workflow-ui";

const steps = [
  { title: "投诉接入", subtitle: "VOC 数据导入" },
  { title: "缺陷标准化", subtitle: "Milvus Top-5 检索" },
  { title: "多模态裁决", subtitle: "YOLO + VLM" },
  { title: "根因与措施", subtitle: "GraphStudio 本体" },
  { title: "工单闭环", subtitle: "MOM 模拟 / 验证回流" }
];


export default function HomePage() {
  const [stage, setStage] = useState<Stage>(0);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [complaint, setComplaint] = useState<ComplaintDetail | null>(null);
  const [health, setHealth] = useState<IntegrationHealth | null>(null);
  const [step1, setStep1] = useState<Step1Result | null>(null);
  const [selectedTextCode, setSelectedTextCode] = useState("");
  const [textConfirmedCode, setTextConfirmedCode] = useState("");
  const [step2, setStep2] = useState<Step2Result | null>(null);
  const [selectedFinalCode, setSelectedFinalCode] = useState("");
  const [finalConfirmedCode, setFinalConfirmedCode] = useState("");
  const [graph, setGraph] = useState<GraphResult | null>(null);
  const [selectedRoots, setSelectedRoots] = useState<string[]>([]);
  const [selectedActions, setSelectedActions] = useState<Record<string, string[]>>({});
  const [buffer, setBuffer] = useState<BufferData>({ root_causes: [], actions: [], validation_overlay: [] });
  const [orders, setOrders] = useState<WorkOrder[]>([]);
  const [materialType, setMaterialType] = useState<"gbi" | "sqe">("gbi");
  const [flushResult, setFlushResult] = useState<{ preview_ready: boolean; sparql_update_preview: string } | null>(null);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [indexFile, setIndexFile] = useState<File | null>(null);
  const [rootName, setRootName] = useState("");
  const [rootDimension, setRootDimension] = useState<Dimension>("人");
  const [actionName, setActionName] = useState("");
  const [actionParent, setActionParent] = useState("");
  const [debugSparql, setDebugSparql] = useState<string | null>(null);
  const [debugMulti, setDebugMulti] = useState<unknown>(null);
  const [showSparql, setShowSparql] = useState(false);
  const [showMulti, setShowMulti] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [searchTerm, setSearchTerm] = useState("");

  const refreshHealth = useCallback(async () => {
    try { setHealth(await api.health()); } catch { setHealth(null); }
  }, []);
  const refreshComplaints = useCallback(async () => {
    try { setComplaints(await api.complaints()); } catch (e) { setError(errorMessage(e)); }
  }, []);
  const refreshBuffer = useCallback(async () => {
    try { setBuffer(await api.buffer()); } catch { /* buffer endpoint may be unavailable during early backend startup */ }
  }, []);
  const refreshAll = useCallback(async () => {
    await Promise.all([refreshHealth(), refreshComplaints(), refreshBuffer()]);
  }, [refreshHealth, refreshComplaints, refreshBuffer]);

  useEffect(() => { void refreshAll(); }, [refreshAll]);

  const selectComplaint = async (id: string) => {
    setSelectedId(id); setStage(0); setError(""); setNotice("");
    setStep1(null); setSelectedTextCode(""); setTextConfirmedCode(""); setStep2(null);
    setSelectedFinalCode(""); setFinalConfirmedCode(""); setGraph(null);
    setSelectedRoots([]); setSelectedActions({}); setOrders([]); setFlushResult(null);
    try { setComplaint(await api.complaint(id)); }
    catch (e) { setComplaint(null); setError(errorMessage(e)); }
  };

  const doUpload = async () => {
    if (!csvFile) return;
    setBusy("upload"); setError(""); setNotice("");
    try {
      const result = await api.upload(csvFile, imageFiles);
      await refreshComplaints();
      if (result.complaints?.[0]?.complaint_id) await selectComplaint(result.complaints[0].complaint_id);
      setNotice(`成功导入 ${result.imported_count} 条投诉记录。${result.unmatched_image_filenames?.length ? ` 有 ${result.unmatched_image_filenames.length} 张图片未能关联。` : ""}`);
      setCsvFile(null); setImageFiles([]);
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(""); }
  };

  const doSeedIndex = async () => {
    setBusy("index"); setError(""); setNotice("");
    try {
      const result = await api.seedIndex();
      setNotice(`海信市场缺陷字典初始化完成：${result.indexed_count} 条写入 ${result.collection}；其中 ${result.records_with_graph_codes || 0} 条有真实编码，${result.records_resolved_by_name || 0} 条将按缺陷名称定位图谱。`);
      await refreshHealth();
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(""); }
  };

  const doRebuildIndex = async () => {
    setBusy("index"); setError(""); setNotice("");
    try { const result = await api.rebuildIndex(); setNotice(`缺陷字典索引重建完成：${result.indexed_count} 条，Collection：${result.collection}`); await refreshHealth(); }
    catch (e) { setError(errorMessage(e)); }
    finally { setBusy(""); }
  };
  const doImportIndex = async () => {
    if (!indexFile) return;
    setBusy("index"); setError(""); setNotice("");
    try { const result = await api.importIndex(indexFile); setNotice(`字典导入并建立索引完成：${result.indexed_count} 条`); setIndexFile(null); await refreshHealth(); }
    catch (e) { setError(errorMessage(e)); }
    finally { setBusy(""); }
  };

  const runStep1 = async () => {
    if (!selectedId) return;
    setBusy("step1"); setError(""); setNotice("");
    try {
      const result = await api.step1(selectedId);
      setStep1(result); setSelectedTextCode(result.recommended_code || ""); setTextConfirmedCode("");
      setNotice(result.is_new_defect ? "最佳候选低于阈值，已标记为新缺陷；请人工判断候选或填写已知缺陷编码。" : "文本检索完成，请人工确认标准市场缺陷编码。");
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(""); }
  };
  const confirmTextDefect = async () => {
    if (!selectedId || !selectedTextCode.trim()) return;
    setBusy("confirm-text"); setError("");
    try {
      await api.confirmDefect(selectedId, selectedTextCode.trim());
      setTextConfirmedCode(selectedTextCode.trim()); setNotice(`已人工确认文本侧缺陷：${selectedTextCode.trim().startsWith("NAME::") ? `按名称定位 ${selectedTextCode.trim().slice(6)}` : selectedTextCode.trim()}`);
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(""); }
  };

  const runStep2 = async () => {
    if (!selectedId || !textConfirmedCode) return;
    setBusy("step2"); setError(""); setNotice("");
    try {
      const result = await api.step2(selectedId, textConfirmedCode);
      setStep2(result); setSelectedFinalCode(result.final_defect_code || textConfirmedCode); setFinalConfirmedCode("");
      setNotice(result.inference_status === "skipped_no_image" ? "该投诉没有关联图片，已按 PRD 规则沿用人工确认的文本缺陷。" : result.message || "多模态推理完成，请检查图片、YOLO 检测结果和 VLM 描述。");
      await refreshHealth();
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(""); }
  };
  const confirmFinalDefect = async () => {
    if (!selectedId || !selectedFinalCode.trim()) return;
    setBusy("confirm-final"); setError("");
    try {
      await api.confirmFinalDefect(selectedId, selectedFinalCode.trim());
      setFinalConfirmedCode(selectedFinalCode.trim()); setNotice(`已人工锁定最终市场缺陷：${selectedFinalCode.trim().startsWith("NAME::") ? `按名称定位 ${selectedFinalCode.trim().slice(6)}` : selectedFinalCode.trim()}`);
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(""); }
  };

  const queryGraph = async () => {
    if (!finalConfirmedCode) return;
    setBusy("graph"); setError(""); setNotice("");
    try {
      const graphResponse = await api.graph(finalConfirmedCode, selectedId);
      const result = normalizeGraph(graphResponse);
      if (result.market_defect?.id) setFinalConfirmedCode(result.market_defect.id);
      setGraph(result); setSelectedRoots([]); setSelectedActions({});
      setNotice(`GraphStudio 查询完成：${result.root_causes?.length || 0} 条候选根因，${result.root_causes?.reduce((n, r) => n + (r.long_term_actions?.length || 0), 0) || 0} 条长期措施。${graphResponse.resolved_from_name ? `已将名称定位结果解析为 Hidata ID：${result.market_defect?.id}` : ""}`);
      await refreshBuffer();
      try { const dbg = await api.debugSparql(); setDebugSparql(dbg.sparql || ""); } catch { setDebugSparql(null); }
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(""); }
  };

  const addRootCause = async () => {
    if (!selectedId || !rootName.trim()) return;
    setBusy("add-root"); setError("");
    try {
      const result = await api.addRoot({ complaint_id: selectedId, name: rootName.trim(), dimension: rootDimension });
      const root: RootCause = { id: String(result.source_id), source_type: "ui_new", source_id: String(result.source_id), name: rootName.trim(), dimension: rootDimension, long_term_actions: [] };
      setGraph((current) => ({ ...(current || { root_causes: [] }), root_causes: [...(current?.root_causes || []), root] }));
      setSelectedRoots((current) => [...new Set([...current, getRootKey(root)])]);
      setActionParent(getRootKey(root)); setRootName(""); setNotice("新增根因已写入 SQLite POC 缓冲，尚未写入 GraphStudio。");
      await refreshBuffer();
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(""); }
  };

  const allRoots = graph?.root_causes || [];
  const addLongTermAction = async () => {
    if (!selectedId || !actionName.trim() || !actionParent) return;
    const parent = allRoots.find((r) => getRootKey(r) === actionParent);
    if (!parent) return;
    setBusy("add-action"); setError("");
    try {
      const result = await api.addAction({ complaint_id: selectedId, name: actionName.trim(), root_cause_source_type: parent.source_type, root_cause_source_id: parent.source_id });
      const action: LongTermAction = { id: String(result.source_id), source_type: "ui_new", source_id: String(result.source_id), name: actionName.trim(), validation_status: "pending" };
      setGraph((current) => current ? ({ ...current, root_causes: current.root_causes.map((root) => getRootKey(root) === actionParent ? { ...root, long_term_actions: [...root.long_term_actions, action] } : root) }) : current);
      setSelectedRoots((current) => [...new Set([...current, actionParent])]);
      setSelectedActions((current) => ({ ...current, [actionParent]: [...new Set([...(current[actionParent] || []), getActionKey(action)])] }));
      setActionName(""); setNotice("新增长期措施已写入 SQLite，并绑定到所选根因。");
      await refreshBuffer();
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(""); }
  };

  const toggleRoot = (root: RootCause, checked: boolean) => {
    const key = getRootKey(root);
    setSelectedRoots((current) => checked ? [...new Set([...current, key])] : current.filter((x) => x !== key));
    if (checked) setActionParent(key);
  };
  const toggleAction = (root: RootCause, action: LongTermAction, checked: boolean) => {
    const rootKey = getRootKey(root), actionKey = getActionKey(action);
    setSelectedActions((current) => ({ ...current, [rootKey]: checked ? [...new Set([...(current[rootKey] || []), actionKey])] : (current[rootKey] || []).filter((x) => x !== actionKey) }));
    if (checked) setSelectedRoots((current) => [...new Set([...current, rootKey])]);
  };

  const selectedRootPayload = useMemo(() => allRoots.filter((root) => selectedRoots.includes(getRootKey(root))).map((root) => ({
    source_type: root.source_type, source_id: root.source_id, name: root.name, dimension: root.dimension,
    actions: root.long_term_actions.filter((action) => (selectedActions[getRootKey(root)] || []).includes(getActionKey(action))).map((action) => ({ source_type: action.source_type, source_id: action.source_id, name: action.name }))
  })), [allRoots, selectedRoots, selectedActions]);
  const hasMaterial = selectedRootPayload.some((root) => root.dimension === "料");
  const canGenerateOrders = selectedRootPayload.length > 0 && selectedRootPayload.every((root) => root.actions.length > 0) && (!hasMaterial || !!materialType);

  const generateOrders = async () => {
    if (!selectedId || !canGenerateOrders) return;
    setBusy("orders"); setError(""); setNotice("");
    try {
      const result = await api.createOrders({ complaint_id: selectedId, selected_root_causes: selectedRootPayload, ...(hasMaterial ? { material_work_order_type: materialType } : {}) });
      setOrders(result); setNotice(`已创建 ${result.length} 张模拟 MOM 工单。请人工录入每张工单的执行结果。`);
      await refreshBuffer();
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(""); }
  };
  const submitOrderResult = async (orderNo: string, result: "pass" | "pending" | "fail") => {
    setBusy(`result-${orderNo}`); setError("");
    try {
      await api.submitOrder(orderNo, result);
      setOrders((current) => current.map((order) => order.work_order_no === orderNo ? { ...order, work_result: result } : order));
      setNotice(`工单 ${orderNo} 的人工验证结果已提交。`);
      await refreshBuffer();
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(""); }
  };
  const generateFlushPreview = async () => {
    setBusy("flush"); setError("");
    try { const result = await api.flush(); setFlushResult(result); setNotice(result.preview_ready ? "SPARQL Update 预览已生成；本操作没有执行图库写入。" : "缓冲数据已读取，但本体 IRI 映射尚不完整，当前仅提供待配置清单。"); }
    catch (e) { setError(errorMessage(e)); }
    finally { setBusy(""); }
  };

  const fetchDebugMulti = async () => {
    setBusy("debug-multi");
    try { setDebugMulti(await api.debugMultimodal()); }
    catch (e) { setDebugMulti({ error: errorMessage(e) }); }
    finally { setBusy(""); }
  };
  const fetchDebugSparql = async () => {
    setBusy("debug-sparql");
    try { const result = await api.debugSparql(); setDebugSparql(result.sparql || "暂无已记录的 SPARQL 查询"); }
    catch (e) { setDebugSparql(errorMessage(e)); }
    finally { setBusy(""); }
  };

  const accessStage = (target: Stage) => {
    if (target === 0 || target === 1) return !!selectedId;
    if (target === 2) return !!textConfirmedCode;
    if (target === 3) return !!finalConfirmedCode;
    if (target === 4) return !!graph;
    return false;
  };
  const goNext = () => {
    if (stage === 0 && selectedId) setStage(1);
    else if (stage === 1 && textConfirmedCode) setStage(2);
    else if (stage === 2 && finalConfirmedCode) setStage(3);
    else if (stage === 3 && graph) setStage(4);
  };
  const filteredComplaints = complaints.filter((item) => {
    const term = searchTerm.trim().toLowerCase();
    return !term || [item.complaint_id, item.provided_defect_name, item.raw_text, item.product_model, item.brand].some((value) => String(value || "").toLowerCase().includes(term));
  });
  const currentStepTitle = steps[stage].title;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#007a53] text-white shadow-sm"><Workflow size={17}/></div>
          <div className="flex items-baseline gap-2">
            <span className="text-[14px] font-bold tracking-[-.02em] text-[#1c2a32]">Quality Loop</span>
            <span className="text-[10px] font-medium uppercase tracking-[.12em] text-[#8c979e]">ROOT CAUSE POC</span>
          </div>
          <div className="ml-4 hidden h-5 w-px bg-[#e3e8eb] xl:block"/>
          <span className="hidden text-xs text-[#697680] xl:block">市场投诉质量闭环智能体</span>
        </div>
        <div className="flex items-center gap-5">
          <div className="flex items-center gap-3 border-r border-[#e8ecef] pr-5">
            <HealthItem label="Milvus" active={!!health?.milvus?.connected && !!health?.milvus?.collection_exists} detail={health?.milvus?.collection || health?.milvus?.error}/>
            <HealthItem label="Embedding" active={!!health?.embedding?.configured} detail={health?.embedding?.model}/>
            <HealthItem label="GraphStudio" active={!!health?.graphstudio_mcp?.url} detail={health?.graphstudio_mcp?.url}/>
            <HealthItem label="YOLO / VLM" active={!!health?.yolo?.configured && !!health?.vlm?.configured}/>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-[#66737d]"><span className="h-2 w-2 rounded-full bg-[#65a77b]"/>POC 演示环境</div>
          <Button variant="ghost" size="icon" onClick={() => void refreshAll()} title="刷新状态"><RefreshCw size={15}/></Button>
        </div>
      </header>

      <div className="workbench">
        <aside className="left-rail">
          <div>
            <div className="mb-3 flex items-center justify-between">
              <div className="panel-label">Workflow</div>
              <Badge variant="success">单用户会话</Badge>
            </div>
            <div className="space-y-1">
              {steps.map((item, index) => {
                const target = index as Stage; const locked = target > 0 && !accessStage(target);
                const done = (target === 0 && !!selectedId) || (target === 1 && !!textConfirmedCode) || (target === 2 && !!finalConfirmedCode) || (target === 3 && !!graph) || (target === 4 && orders.length > 0);
                return <button key={item.title} type="button" disabled={locked} onClick={() => setStage(target)} className={cn("step-button", stage === target && "active", done && stage !== target && "done", locked && "locked")}>
                  <span className="step-index">{done && stage !== target ? <Check size={13}/> : index + 1}</span>
                  <span className="min-w-0 flex-1"><span className="block text-[12px] font-semibold">{item.title}</span><span className="mt-0.5 block text-[10px] opacity-70">{item.subtitle}</span></span>
                  {stage === target && <ChevronRight size={14}/>}
                </button>;
              })}
            </div>
          </div>

          <div className="soft-divider"/>
          <div>
            <div className="mb-2 flex items-center justify-between"><div className="panel-label">Global Context</div><span className="text-[9px] font-semibold text-[#9aa4ab]">CONTEXT</span></div>
            {complaint ? (
              <div className="rounded-md border border-[#dce9e1] bg-[#f7fbf8] p-3">
                <div className="mb-2 flex items-center justify-between"><Badge variant="success">当前投诉</Badge><span className="code text-[#7c898f]">{complaint.image_urls?.length || complaint.image_count || 0} 图</span></div>
                <div className="code break-all text-[11px] font-bold text-[#1d4636]">{complaint.complaint_id}</div>
                <div className="mt-2 text-[12px] font-semibold text-[#29373f]">{complaint.provided_defect_name || "未提供三级缺陷标签"}</div>
                <div className="mt-1 line-clamp-3 text-[10px] leading-4 text-[#75818a]">{complaint.raw_text || "暂无用户原声"}</div>
                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[#e4eee8] pt-2">
                  <div><div className="micro-label">型号</div><div className="mt-0.5 truncate text-[10px] text-[#4e5b63]">{complaint.product_model || "—"}</div></div>
                  <div><div className="micro-label">品牌</div><div className="mt-0.5 truncate text-[10px] text-[#4e5b63]">{complaint.brand || "—"}</div></div>
                </div>
                {finalConfirmedCode && <div className="mt-2 border-t border-[#e4eee8] pt-2"><div className="micro-label">最终缺陷编码</div><div className="code mt-1 break-all font-bold text-[#087850]">{finalConfirmedCode}</div></div>}
              </div>
            ) : (
              <div className="rounded-md border border-dashed border-[#d8dfe3] bg-[#fafbfc] px-3 py-5 text-center text-[11px] text-[#9aa4ab]">选择一条投诉后<br/>这里将固定显示全局上下文</div>
            )}
          </div>

          <div className="soft-divider"/>
          <div className="min-h-0 flex-1">
            <div className="mb-2 flex items-center justify-between"><div className="panel-label">VOC Records</div><span className="text-[10px] text-[#9aa4ab]">{complaints.length} 条</span></div>
            <div className="relative mb-2"><Search size={13} className="absolute left-2.5 top-2.5 text-[#a0aab1]"/><Input value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="搜索投诉 / 缺陷 / 型号" className="h-8 pl-8 text-[11px]"/></div>
            <div className="space-y-1 overflow-y-auto" style={{ maxHeight: "300px" }}>
              {filteredComplaints.slice(0, 60).map((item) => <button key={item.complaint_id} onClick={() => void selectComplaint(item.complaint_id)} className={cn("w-full rounded-md border px-2.5 py-2 text-left transition-colors", selectedId === item.complaint_id ? "border-[#acd3bc] bg-[#f0f7f3]" : "border-transparent hover:bg-[#f6f8f9]")}>
                <div className="flex items-center justify-between gap-2"><span className="code truncate text-[10px] font-semibold text-[#48565f]">{item.complaint_id}</span><span className="text-[9px] text-[#9aa4ab]">{item.image_count || 0} 图</span></div>
                <div className="mt-1 truncate text-[11px] font-medium text-[#3c4850]">{item.provided_defect_name || item.raw_text || "未命名投诉"}</div>
              </button>)}
              {!filteredComplaints.length && <div className="px-2 py-5 text-center text-[10px] text-[#a0aab1]">暂无投诉记录</div>}
            </div>
          </div>
          <div className="rounded-md bg-[#f6f8f9] p-2.5">
            <div className="flex items-center gap-2 text-[10px] font-semibold text-[#64717a]"><ShieldCheck size={13} className="text-[#16815b]"/>安全边界</div>
            <p className="mt-1 text-[10px] leading-4 text-[#87929a]">GraphStudio 只读查询；人工确认根因与措施；Flush 仅生成预览，不写入生产图库。</p>
          </div>
        </aside>

        <main className="main-panel">
          {error && <div className="mb-4 flex items-start gap-2 rounded-md border border-[#f0cbc6] bg-[#fff7f6] px-3 py-2.5 text-[11px] text-[#a63c32]"><AlertCircle size={15} className="mt-0.5 shrink-0"/><span className="flex-1">{error}</span><button onClick={() => setError("")}><X size={13}/></button></div>}
          {notice && <div className="mb-4 flex items-start gap-2 rounded-md border border-[#d2e7d9] bg-[#f4faf6] px-3 py-2.5 text-[11px] text-[#23704e]"><CheckCircle2 size={15} className="mt-0.5 shrink-0"/><span className="flex-1">{notice}</span><button onClick={() => setNotice("")}><X size={13}/></button></div>}

          {stage === 0 && <IntakeStage
            complaints={complaints}
            selectedId={selectedId}
            filteredComplaints={filteredComplaints}
            csvFile={csvFile}
            setCsvFile={setCsvFile}
            imageFiles={imageFiles}
            setImageFiles={setImageFiles}
            indexFile={indexFile}
            setIndexFile={setIndexFile}
            health={health}
            busy={busy}
            onUpload={() => void doUpload()}
            onSeedIndex={() => void doSeedIndex()}
            onRebuildIndex={() => void doRebuildIndex()}
            onImportIndex={() => void doImportIndex()}
            onSelectComplaint={(id) => void selectComplaint(id)}
            onRefresh={() => void refreshComplaints()}
            onNext={goNext}
          />}
          {stage === 1 && <TextStage
            complaint={complaint}
            selectedId={selectedId}
            step1={step1}
            selectedCode={selectedTextCode}
            setSelectedCode={setSelectedTextCode}
            textConfirmedCode={textConfirmedCode}
            busy={busy}
            onRun={() => void runStep1()}
            onConfirm={() => void confirmTextDefect()}
            onPrev={() => setStage(0)}
            onNext={goNext}
          />}
          {stage === 2 && <MultimodalStage
            complaint={complaint}
            textConfirmedCode={textConfirmedCode}
            step1={step1}
            step2={step2}
            selectedFinalCode={selectedFinalCode}
            setSelectedFinalCode={setSelectedFinalCode}
            finalConfirmedCode={finalConfirmedCode}
            busy={busy}
            debugMulti={debugMulti}
            showMulti={showMulti}
            onRun={() => void runStep2()}
            onConfirm={() => void confirmFinalDefect()}
            onPrev={() => setStage(1)}
            onNext={goNext}
            onToggleDebug={setShowMulti}
            onRefreshDebug={() => void fetchDebugMulti()}
          />}
          {stage === 3 && <GraphStage
            selectedId={selectedId}
            finalConfirmedCode={finalConfirmedCode}
            graph={graph}
            roots={allRoots}
            selectedRoots={selectedRoots}
            selectedActions={selectedActions}
            busy={busy}
            rootName={rootName}
            setRootName={setRootName}
            rootDimension={rootDimension}
            setRootDimension={setRootDimension}
            actionName={actionName}
            setActionName={setActionName}
            actionParent={actionParent}
            setActionParent={setActionParent}
            showSparql={showSparql}
            debugSparql={debugSparql}
            onQuery={() => void queryGraph()}
            onToggleRoot={toggleRoot}
            onToggleAction={toggleAction}
            onAddRoot={() => void addRootCause()}
            onAddAction={() => void addLongTermAction()}
            onPrev={() => setStage(2)}
            onNext={goNext}
            onToggleDebug={(open) => { setShowSparql(open); if (open && debugSparql === null) void fetchDebugSparql(); }}
            onRefreshDebug={() => void fetchDebugSparql()}
          />}
          {stage === 4 && <WorkorderStage
            selectedRoots={selectedRootPayload}
            hasMaterial={hasMaterial}
            materialType={materialType}
            setMaterialType={setMaterialType}
            canGenerateOrders={canGenerateOrders}
            busy={busy}
            orders={orders}
            buffer={buffer}
            flushResult={flushResult}
            onGenerateOrders={() => void generateOrders()}
            onSubmitResult={(orderNo, result) => void submitOrderResult(orderNo, result)}
            onGenerateFlushPreview={() => void generateFlushPreview()}
            onPrev={() => setStage(3)}
          />}
        </main>

        <aside className="graph-panel">
          <KnowledgeGraph graph={graph} workOrders={orders} selectedCode={finalConfirmedCode || textConfirmedCode} validation={buffer.validation_overlay || []}/>
          <div className="border-t border-[#edf0f2] bg-[#fbfcfc] px-4 py-3">
            <div className="mb-2 flex items-center justify-between"><span className="text-[10px] font-bold uppercase tracking-[.1em] text-[#89949c]">Process Trace</span><Badge variant="outline">显式步骤推进</Badge></div>
            <div className="space-y-2">
              {steps.map((item, index) => {
                const complete = (index === 0 && !!selectedId) || (index === 1 && !!textConfirmedCode) || (index === 2 && !!finalConfirmedCode) || (index === 3 && !!graph) || (index === 4 && orders.length > 0);
                return <div key={item.title} className="flex items-center gap-2"><span className={cn("flex h-4 w-4 items-center justify-center rounded-full border", complete ? "border-[#9bc5aa] bg-[#e6f2eb] text-[#13764e]" : "border-[#d7dfe3] bg-white text-[#a2adb4]")}>{complete ? <Check size={9}/> : <span className="text-[8px]">{index + 1}</span>}</span><span className={cn("text-[10px]", complete ? "font-semibold text-[#53635b]" : "text-[#97a1a8]")}>{item.title}</span><div className="h-px flex-1 bg-[#edf0f2]"/>{stage === index && <span className="text-[9px] font-semibold text-[#16815b]">当前</span>}</div>;
              })}
            </div>
            <p className="mt-3 text-[9px] leading-4 text-[#9aa4ab]">图谱节点状态：灰色待处理 · 绿色验证有效 · 黄色待验证 · 橙色验证未通过。</p>
          </div>
        </aside>
      </div>
    </div>
  );
}

