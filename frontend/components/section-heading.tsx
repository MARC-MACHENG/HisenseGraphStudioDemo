import type { ReactNode } from "react";
export function SectionHeading({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex items-start justify-between gap-4">
      <div>
        {eyebrow && <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#16815b]">{eyebrow}</div>}
        <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[#18232b]">{title}</h1>
        {description && <p className="mt-1.5 max-w-3xl text-[13px] leading-5 text-[#68747e]">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
