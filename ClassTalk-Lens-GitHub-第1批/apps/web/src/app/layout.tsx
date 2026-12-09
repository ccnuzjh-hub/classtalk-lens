import type { Metadata } from "next";
import type { ReactNode } from "react";

import { BackToTopButton } from "@/components/back-to-top-button";

import "./globals.css";

export const metadata: Metadata = {
  title: "ClassTalk Lens",
  description: "课堂师生话语结构分析与编码工作台",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>
        {children}
        <BackToTopButton />
      </body>
    </html>
  );
}
