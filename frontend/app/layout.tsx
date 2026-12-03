import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "质量根因分析工作台 | Quality Loop POC",
  description: "市场投诉质量闭环智能体 POC"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
