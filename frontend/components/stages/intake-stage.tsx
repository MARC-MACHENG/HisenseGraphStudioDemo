"use client";
import { ArrowRight, CloudUpload, Database, FileSpreadsheet, Image as ImageIcon, Loader2, RefreshCw, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { Complaint, IntegrationHealth } from "@/lib/types";

export function IntakeStage(props: {
  complaints: Complaint[]; selectedId: string; filteredComplaints: Complaint[];
  csvFile: File | null; setCsvFile: (file: File | null) => void;
  imageFiles: File[]; setImageFiles: (files: File[]) => void;
  indexFile: File | null; setIndexFile: (file: File | null) => void;
  health: IntegrationHealth | null; busy: string;
  onUpload: () => void; onSeedIndex: () => void; onRebuildIndex: () => void; onImportIndex: () => void;
  onSelectComplaint: (id: string) => void; onRefresh: () => void; onNext: () => void;
}) {
  const { complaints, selectedId, filteredComplaints, csvFile, setCsvFile, imageFiles, setImageFiles,
    indexFile, setIndexFile, health, busy, onUpload, onSeedIndex, onRebuildIndex, onImportIndex, onSelectComplaint, onRefresh, onNext } = props;
  return <>
    <div className="mb-5 flex items-start justify-between gap-4"><div><div className="mb-1 text-[10px] font-bold uppercase tracking-[.14em] text-[#16815b]">STEP 01 · INTAKE</div><h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[#18232b]">投诉接入与数据准备</h1><p className="mt-1.5 max-w-3xl text-[13px] leading-5 text-[#68747e]">导入 VOC 投诉 CSV 和关联图片。选择单条投诉后，后续步骤会始终沿用同一条全局业务上下文。</p></div><Badge variant="info">VOC → POC</Badge></div>
    <div className="grid grid-cols-2 gap-3">
      <Card>
        <CardHeader><div><CardTitle>导入市场投诉数据</CardTitle><p className="mt-1 text-[10px] text-[#89949c]">支持海信 VOC 中文字段，图片支持 JPG / JPEG / PNG</p></div><FileSpreadsheet size={17} className="text-[#16815b]"/></CardHeader>
        <CardContent>
          <label className="dropzone flex min-h-[130px] cursor-pointer flex-col items-center justify-center px-4 py-5 text-center">
            <CloudUpload size={25} className="mb-2 text-[#18865d]"/><span className="text-[12px] font-semibold text-[#405049]">{csvFile ? csvFile.name : "选择 VOC CSV 文件"}</span>
            <span className="mt-1 text-[10px] text-[#8b9790]">支持 UTF-8 / GB18030，CSV 表头自动映射</span>
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => setCsvFile(e.target.files?.[0] || null)}/>
          </label>
          <div className="mt-3 flex items-center justify-between gap-3"><label className="flex cursor-pointer items-center gap-2 text-[11px] text-[#5f6b73]"><ImageIcon size={14} className="text-[#7f8c94]"/><span>选择关联图片（多选）</span><input type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" multiple className="hidden" onChange={(e) => setImageFiles(Array.from(e.target.files || []))}/></label><span className="text-[10px] text-[#8f9aa1]">{imageFiles.length ? `${imageFiles.length} 张图片` : "未选择图片"}</span></div>
          {imageFiles.length > 0 && <div className="mt-2 max-h-16 overflow-auto rounded border border-[#edf0f2] bg-[#fafbfb] p-2 text-[10px] text-[#7c8790]">{imageFiles.map((file) => <div key={`${file.name}-${file.size}`} className="truncate">{file.name}</div>)}</div>}
          <Button className="mt-4 w-full" onClick={onUpload} disabled={!csvFile || busy === "upload"}>{busy === "upload" ? <Loader2 size={14} className="animate-spin"/> : <Upload size={14}/>}导入投诉数据</Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><div><CardTitle>标准缺陷字典索引</CardTitle><p className="mt-1 text-[10px] text-[#89949c]">GraphStudio MktDefect → Embedding → Milvus</p></div><Database size={17} className="text-[#16815b]"/></CardHeader>
        <CardContent>
          <div className="rounded-md border border-[#e6ece8] bg-[#f7faf8] p-3"><div className="flex items-center justify-between"><span className="text-[11px] font-semibold text-[#475850]">Milvus Collection</span><Badge variant={health?.milvus?.collection_exists ? "success" : "warning"}>{health?.milvus?.collection_exists ? "已建立" : "待初始化"}</Badge></div><div className="mt-2 code text-[11px] text-[#53665c]">{health?.milvus?.collection || "hisense_mkt_defects"}</div><div className="mt-3 grid grid-cols-2 gap-3"><div><div className="micro-label">Embedding 模型</div><div className="mt-1 truncate text-[11px] text-[#52615a]">{health?.embedding?.model || "待配置"}</div></div><div><div className="micro-label">向量维度</div><div className="mt-1 text-[11px] text-[#52615a]">{health?.embedding?.dimensions || "—"}</div></div></div></div>
          <Button className="mt-3 w-full" onClick={onSeedIndex} disabled={busy === "index"}><Database size={13} className={busy === "index" ? "animate-pulse" : ""}/>初始化海信缺陷字典（131 条）</Button>
          <Button className="mt-2 w-full" variant="secondary" onClick={onRebuildIndex} disabled={busy === "index"}><RefreshCw size={13} className={busy === "index" ? "animate-spin" : ""}/>从 GraphStudio 重建索引</Button>
          <div className="mt-3 border-t border-[#edf0f2] pt-3"><label className="field-label">可选：导入真实 MktDefect 导出文件（CSV / JSON）</label><div className="flex gap-2"><Input type="file" accept=".csv,.json" className="h-8 text-[10px]" onChange={(e) => setIndexFile(e.target.files?.[0] || null)}/><Button size="sm" variant="outline" onClick={onImportIndex} disabled={!indexFile || busy === "index"}>导入索引</Button></div></div>
        </CardContent>
      </Card>
    </div>
    <Card className="mt-4">
      <CardHeader><div><CardTitle>投诉记录池</CardTitle><p className="mt-1 text-[10px] text-[#89949c]">选择一条记录开始根因分析流程</p></div><div className="flex items-center gap-2"><Badge variant="outline">{complaints.length} 条记录</Badge><Button size="sm" variant="ghost" onClick={onRefresh}><RefreshCw size={13}/>刷新</Button></div></CardHeader>
      <div className="overflow-x-auto"><table className="data-table"><thead><tr><th>投诉 ID</th><th>缺陷名称 / 标签</th><th>用户原声</th><th>产品型号</th><th>品牌 / 平台</th><th>图片</th><th>状态</th><th/></tr></thead><tbody>
        {complaints.slice(0, 100).map((item) => <tr key={item.complaint_id} className={selectedId === item.complaint_id ? "bg-[#f3f8f5]" : ""}><td className="code font-semibold text-[#41515a]">{item.complaint_id}</td><td className="max-w-[150px] truncate">{item.provided_defect_name || "—"}</td><td className="max-w-[230px] truncate">{item.raw_text || "—"}</td><td>{item.product_model || "—"}</td><td>{[item.brand, item.platform].filter(Boolean).join(" / ") || "—"}</td><td>{item.image_count || 0} 张</td><td>{item.final_defect_code ? <Badge variant="success">已裁决</Badge> : item.standard_market_defect_code ? <Badge variant="warning">文本已确认</Badge> : <Badge variant="outline">待处理</Badge>}</td><td><Button size="sm" variant={selectedId === item.complaint_id ? "soft" : "outline"} onClick={() => onSelectComplaint(item.complaint_id)}>{selectedId === item.complaint_id ? "当前选中" : "选择"}</Button></td></tr>)}
        {!complaints.length && <tr><td colSpan={8} className="py-10 text-center text-[#9aa4ab]">暂无数据，请先上传 CSV 投诉包。</td></tr>}
        {!filteredComplaints.length && !!complaints.length && <tr><td colSpan={8} className="py-6 text-center text-[#9aa4ab]">没有匹配的投诉记录，请调整左侧搜索条件。</td></tr>}
      </tbody></table></div>
    </Card>
    <div className="action-footer"><div className="text-[11px] text-[#7d8991]">{selectedId ? <>当前选中：<span className="code font-semibold text-[#3f5148]">{selectedId}</span></> : "请先导入并选择一条投诉记录"}</div><Button onClick={onNext} disabled={!selectedId}>进入文本标准化<ArrowRight size={14}/></Button></div>
  </>;
}
