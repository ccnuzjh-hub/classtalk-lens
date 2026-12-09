import Link from "next/link";

import { AppHeader } from "@/components/app-header";
import { ProjectImportForm } from "@/components/project-import-form";

export default function NewProjectPage() {
  return (
    <main>
      <AppHeader />
      <div className="app-page app-page-narrow">
        <div className="breadcrumb">
          <Link href="/projects">课堂项目</Link><span>/</span><span>新建项目</span>
        </div>
        <header className="page-heading">
          <p className="eyebrow">M1 · 文本导入</p>
          <h1>导入课堂转写文本</h1>
          <p>每行写成“说话人：发言内容”。导入后系统会自动建议切分、提问/回答/反馈角色以及指向关系，再由你在 P03 核查。</p>
        </header>
        <section className="panel"><ProjectImportForm /></section>
      </div>
    </main>
  );
}
