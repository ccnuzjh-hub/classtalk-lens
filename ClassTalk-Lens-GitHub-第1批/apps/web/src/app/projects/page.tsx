import { listProjects } from "@classtalk-lens/database";
import Link from "next/link";

import { AppHeader } from "@/components/app-header";
import { getDatabase } from "@/lib/database";

export const dynamic = "force-dynamic";

const sourceLabels = {
  txt_upload: "TXT 上传",
  text_paste: "文本粘贴",
  seed: "示例数据",
};

export default function ProjectsPage() {
  const projects = listProjects(getDatabase());
  return (
    <main>
      <AppHeader />
      <div className="app-page">
        <header className="page-heading page-heading-row">
          <div>
            <p className="eyebrow">研究工作台</p>
            <h1>课堂项目</h1>
            <p>导入课堂转写，依次确认话语结构和编码结果，再查看统计。</p>
          </div>
          <Link className="button-link" href="/projects/new">新建课堂项目</Link>
        </header>

        {projects.length === 0 ? (
          <section className="empty-state">
            <h2>还没有课堂项目</h2>
            <p>先导入一段逐行标注说话人的课堂转写文本。</p>
            <Link className="button-link" href="/projects/new">开始导入</Link>
          </section>
        ) : (
          <section className="project-grid" aria-label="课堂项目列表">
            {projects.map((project) => (
              <article className="project-card" key={project.id}>
                <div className="project-card-meta">
                  <span>{sourceLabels[project.sourceFormat]}</span>
                  <span>{project.utteranceCount} 个话语单元</span>
                </div>
                <h2>{project.name}</h2>
                <p>最近更新：{new Date(project.updatedAt).toLocaleString("zh-CN")}</p>
                <div className="project-card-links">
                  <Link href={`/projects/${project.id}/structure`}>结构审核 →</Link>
                  <Link href={`/projects/${project.id}/coding`}>编码复核</Link>
                  <Link href={`/projects/${project.id}/statistics`}>结果与导出</Link>
                </div>
              </article>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
