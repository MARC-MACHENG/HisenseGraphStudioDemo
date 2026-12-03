"use client";
import dynamic from "next/dynamic";
import { Network } from "lucide-react";
import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import type { GraphResult, WorkOrder } from "@/lib/types";

const ForceGraph2D = dynamic(() => import("react-force-graph-2d"), { ssr: false }) as any;

type GraphNode = { id: string; name: string; kind: string; color: string; status?: string; detail?: string; x?: number; y?: number };
type GraphLink = { source: string; target: string; label?: string };

function graphColor(status?: string | null) {
  if (["valid", "pass", "有效", "合格"].includes(status || "")) return "#82b366";
  if (["invalid", "fail", "验证未通过"].includes(status || "")) return "#c0392b";
  if (["pending", "待验证"].includes(status || "")) return "#d79b00";
  return "#9aa4ad";
}

export function KnowledgeGraph({ graph, workOrders = [], selectedCode, validation = [] }: {
  graph: GraphResult | null;
  workOrders?: WorkOrder[];
  selectedCode?: string | null;
  validation?: Record<string, unknown>[];
}) {
  const data = useMemo(() => {
    if (!graph?.market_defect && !graph?.root_causes?.length) return { nodes: [] as GraphNode[], links: [] as GraphLink[] };
    const nodes: GraphNode[] = [];
    const links: GraphLink[] = [];
    const marketId = `market:${graph.market_defect?.id || selectedCode || "unknown"}`;
    nodes.push({ id: marketId, name: graph.market_defect?.name || "市场缺陷", kind: "市场缺陷", color: graphColor(graph.market_defect?.status), status: graph.market_defect?.status ?? "待处理", detail: graph.market_defect?.id || selectedCode || "" });
    const manufacturingNodeById = new Map<string, string>();
    (graph.manufacturing_defects || []).forEach((mfg, idx) => {
      const id = `mfg:${mfg.id}:${idx}`;
      manufacturingNodeById.set(String(mfg.id), id);
      nodes.push({ id, name: mfg.name || mfg.id, kind: "制造缺陷", color: graphColor(mfg.status), status: mfg.status || "待处理", detail: mfg.id });
      links.push({ source: marketId, target: id, label: "关联" });
    });
    (graph.root_causes || []).forEach((root) => {
      const id = `root:${root.source_type}:${root.source_id || root.id}`;
      const validationRoot = validation.find((v) => v.source_type === root.source_type && String(v.source_id) === String(root.source_id || root.id));
      nodes.push({ id, name: root.name, kind: `根因 · ${root.dimension}`, color: graphColor(String(validationRoot?.validation_status || root.status || "")), status: String(validationRoot?.validation_status || root.status || "待处理"), detail: root.id });
      const linkedManufacturingIds = root.manufacturing_defect_ids || [];
      const linkedManufacturingNodes = linkedManufacturingIds.map((mfgId) => manufacturingNodeById.get(String(mfgId))).filter(Boolean) as string[];
      if (linkedManufacturingNodes.length) linkedManufacturingNodes.forEach((mfgNodeId) => links.push({ source: mfgNodeId, target: id, label: "历史根因" }));
      else links.push({ source: marketId, target: id, label: "历史根因" });
      (root.long_term_actions || []).forEach((action) => {
        const actionId = `action:${action.source_type}:${action.source_id || action.id}`;
        const validationAction = validation.find((v) => v.source_type === action.source_type && String(v.source_id) === String(action.source_id || action.id));
        nodes.push({ id: actionId, name: action.name, kind: "长期措施", color: graphColor(String(validationAction?.validation_status || action.validation_status || "")), status: String(validationAction?.validation_status || action.validation_status || "待处理"), detail: action.id });
        links.push({ source: id, target: actionId, label: "整改措施" });
      });
    });
    workOrders.forEach((order) => {
      const id = `order:${order.work_order_no}`;
      nodes.push({ id, name: order.work_order_no, kind: "MOM 工单", color: graphColor(order.work_result), status: order.work_result, detail: order.work_order_type });
      const linkedRoot = order.root_causes?.[0];
      if (linkedRoot) links.push({ source: `root:${linkedRoot.source_type}:${linkedRoot.source_id}`, target: id, label: "触发工单" });
      order.actions?.forEach((action) => links.push({ source: `action:${action.source_type}:${action.source_id}`, target: id, label: "验证任务" }));
    });
    return { nodes, links };
  }, [graph, workOrders, selectedCode, validation]);

  const hasData = data.nodes.length > 0;
  return (
    <div className="flex h-full min-h-[440px] flex-col">
      <div className="flex items-center justify-between border-b border-[#edf0f2] px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#e9f3ee] text-[#0b8055]"><Network size={15} /></div>
          <div>
            <div className="text-[13px] font-semibold text-[#202930]">知识图谱</div>
            <div className="text-[10px] text-[#88939b]">GraphStudio 本体关系 / POC 状态覆盖</div>
          </div>
        </div>
        <Badge variant={hasData ? "success" : "outline"}>{hasData ? `${data.nodes.length} 个实体` : "等待查询"}</Badge>
      </div>
      {hasData ? (
        <div className="relative min-h-[330px] flex-1 bg-[#fbfcfc]">
          <ForceGraph2D
            graphData={data}
            width={410}
            height={355}
            backgroundColor="#fbfcfc"
            nodeRelSize={5.5}
            nodeVal={(node: GraphNode) => node.kind === "市场缺陷" ? 8 : node.kind === "制造缺陷" ? 5 : 4}
            nodeColor={(node: GraphNode) => node.color}
            nodeCanvasObjectMode={() => "replace"}
            nodeCanvasObject={(node: GraphNode, ctx: CanvasRenderingContext2D, globalScale: number) => {
              const x = node.x || 0;
              const y = node.y || 0;
              const radius = node.kind === "市场缺陷" ? 6.5 : 4.7;
              ctx.beginPath();
              ctx.arc(x, y, radius, 0, 2 * Math.PI, false);
              ctx.fillStyle = node.color;
              ctx.fill();
              ctx.lineWidth = 1 / globalScale;
              ctx.strokeStyle = "#ffffff";
              ctx.stroke();
              const label = node.name.length > 18 ? `${node.name.slice(0, 18)}…` : node.name;
              ctx.font = `${Math.max(9, 10 / globalScale)}px sans-serif`;
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillStyle = "#44515a";
              ctx.fillText(label, x, y + radius + 8 / globalScale);
            }}
            nodeLabel={(node: GraphNode) => `${node.kind}\n${node.name}\n${node.detail || ""}`}
            linkColor={() => "rgba(111,126,136,0.35)"}
            linkWidth={1.2}
            linkDirectionalArrowLength={4}
            linkDirectionalArrowRelPos={1}
            linkLabel={(link: GraphLink) => link.label || ""}
            cooldownTicks={90}
            d3AlphaDecay={0.045}
            d3VelocityDecay={0.35}
            enableZoomInteraction
          />
          <div className="absolute bottom-3 left-3 flex flex-wrap gap-x-3 gap-y-1 rounded-md border border-[#e3e8eb] bg-white/95 px-2.5 py-2 text-[10px] text-[#67737d] shadow-sm">
            <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-[#9aa4ad]"/>待处理</span>
            <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-[#82b366]"/>验证有效</span>
            <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-[#d79b00]"/>待验证</span>
            <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-[#c0392b]"/>验证未通过</span>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center px-7 py-12 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-[#e4e9ec] bg-[#f7f9fa] text-[#9aa5ad]"><Network size={21}/></div>
          <div className="text-sm font-semibold text-[#52606a]">等待 GraphStudio 查询结果</div>
          <p className="mt-1.5 max-w-[250px] text-xs leading-5 text-[#8a959e]">确认最终市场缺陷后，执行知识图谱查询。此处将展示真实的市场缺陷、制造缺陷、根因、长期措施和工单关系。</p>
          <div className="mt-6 w-full space-y-2">
            {["市场缺陷", "制造缺陷", "候选根因", "长期整改措施", "MOM 工单 / 验证状态"].map((item, i) => (
              <div key={item} className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full border border-[#cbd3d9] bg-white" />
                <div className="h-[1px] flex-1 bg-[#e7ecef]" />
                <span className="min-w-[108px] text-left text-[10px] text-[#a1abb2]">{item}</span>
                {i < 4 && <span className="text-[9px] text-[#bec6cb]">→</span>}
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="grid grid-cols-3 border-t border-[#edf0f2] bg-white px-3 py-2.5 text-center">
        <div><div className="text-base font-semibold text-[#243039]">{graph?.root_causes?.length || 0}</div><div className="text-[10px] text-[#89949d]">根因</div></div>
        <div><div className="text-base font-semibold text-[#243039]">{graph?.root_causes?.reduce((n, x) => n + (x.long_term_actions?.length || 0), 0) || 0}</div><div className="text-[10px] text-[#89949d]">措施</div></div>
        <div><div className="text-base font-semibold text-[#243039]">{workOrders.length}</div><div className="text-[10px] text-[#89949d]">工单</div></div>
      </div>
    </div>
  );
}
