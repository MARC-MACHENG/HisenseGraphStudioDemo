import { cn } from "@/lib/utils";

export function HealthItem({ label, active, detail }: { label: string; active?: boolean; detail?: string }) {
  return <div className="flex items-center gap-1.5" title={detail || label}>
    <span className={cn("status-dot", active ? "bg-[#65a77b]" : "bg-[#c0c8ce]")}/>
    <span className="text-[10px] text-[#68747d]">{label}</span>
  </div>;
}
