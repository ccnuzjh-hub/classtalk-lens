import {
  getLatestStructureSuggestionRun,
  getProjectStructureSettings,
  getProjectStructure,
  listStructureRuleVersions,
} from "@classtalk-lens/database";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AppHeader } from "@/components/app-header";
import { ProjectWorkflowNav } from "@/components/project-workflow-nav";
import { StructureEditor } from "@/components/structure-editor";
import { getDatabase } from "@/lib/database";

export const dynamic = "force-dynamic";

interface StructurePageProps {
  params: Promise<{ projectId: string }>;
}

export default async function StructurePage({ params }: StructurePageProps) {
  const { projectId } = await params;
  const database = getDatabase();
  const structure = getProjectStructure(database, projectId);
  if (!structure) notFound();
  const suggestionRun = getLatestStructureSuggestionRun(database, projectId);
  const ruleVersions = listStructureRuleVersions(database);
  const structureSettings = getProjectStructureSettings(database, projectId);

  return (
    <main>
      <AppHeader />
      <div className="app-page app-page-wide">
        <div className="breadcrumb">
          <Link href="/projects">课堂项目</Link><span>/</span>
          <span>{structure.project.name}</span><span>/</span><span>结构审核</span>
        </div>
        <ProjectWorkflowNav projectId={projectId} current="structure" />
        <header className="page-heading">
          <p className="eyebrow">话语结构审核</p>
          <h1>{structure.project.name}</h1>
          <p>系统先给出切分、结构角色和指向关系建议；你负责核查、修改并保存人工最终结果。</p>
          <Link className="button-link coding-entry-link" href={`/projects/${projectId}/coding`}>
            继续到编码复核
          </Link>
        </header>
        <StructureEditor
          projectId={projectId}
          initialStructure={structure}
          initialSuggestionRun={suggestionRun}
          initialRuleVersions={ruleVersions}
          initialStructureSettings={structureSettings}
        />
      </div>
    </main>
  );
}
