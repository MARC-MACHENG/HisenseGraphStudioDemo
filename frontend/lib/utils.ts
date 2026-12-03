import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(value?: string | null) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString("zh-CN", { hour12: false });
}

export function pretty(value: unknown) {
  return JSON.stringify(value, null, 2);
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "请求失败，请检查后端服务和网络连接。";
}
