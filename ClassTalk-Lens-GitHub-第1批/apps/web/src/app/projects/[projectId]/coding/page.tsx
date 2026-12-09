import { getProjectCodingWorkspace } from "@classtalk-lens/database";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AppHeader } from "@/components/app-header";
import { ProjectWorkflowNav } from "@/components/project-workflow-nav";
import { CodingReviewWorkspace } from "@/components/coding-review-workspace";
import { getDatabase } from "@/lib/database";

export const dynamic = "force-dynamic";

interface CodingPageProps {
  params: Promise<{ projectId: string }>;
}

export default async function CodingPage({ params }: CodingPageProps) {
  const { projectId } = await params;
  const workspace = getProjectCodingWorkspace(getDatabase(), projectId);
  if (!workspace) notFound();
  return (
    <main>
      <AppHeader />
      <div className="app-page app-page-wide">
        <div className="breadcrumb">
          <Link href="/projects">课堂项目</Link><span>/</span>
          <Link href={`/projects/${projectId}/structure`}>{workspace.project.name}</Link>
          <span>/</span><span>编码复核</span>
        </div>
        <ProjectWorkflowNav projectId={projectId} current="coding" />
        <header className="page-heading page-heading-row">
          <div>
            <p className="eyebrow">语义编码与复核</p>
            <h1>{workspace.project.name}</h1>
            <p>依据已确认的话语结构生成编码建议。检查适用性、分类与判断依据，再保存最终标签。</p>
          </div>
          <div className="page-heading-actions">
            <Link className="primary-button" href={`/projects/${projectId}/statistics`}>
              查看结果与导出
            </Link>
          </div>
        </header>
        <CodingReviewWorkspace projectId={projectId} initialWorkspace={workspace} />
      </div>
    </main>
  );
}
