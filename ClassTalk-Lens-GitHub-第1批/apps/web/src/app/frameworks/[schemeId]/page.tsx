import { getCodingFrameworkBundle, getSchemeKnowledgeBaseId, listKnowledgeBases } from "@classtalk-lens/database";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AppHeader } from "@/components/app-header";
import { FrameworkVersionAction } from "@/components/framework-version-action";
import { FrameworkWizard } from "@/components/framework-wizard";
import { getDatabase } from "@/lib/database";

export const dynamic = "force-dynamic";

export default async function FrameworkPage({ params }: { params: Promise<{ schemeId: string }> }) {
  const { schemeId } = await params;
  const database = getDatabase();
  const bundle = getCodingFrameworkBundle(database, schemeId);
  if (!bundle) notFound();
  const editable = bundle.scheme.origin === "custom" && bundle.scheme.status === "draft";
  return (
    <main>
      <AppHeader />
      <div className="app-page app-page-wide">
        <div className="breadcrumb"><Link href="/frameworks">编码框架</Link><span>/</span><span>{bundle.scheme.name}</span></div>
        <header className="page-heading page-heading-row"><div><p className="eyebrow">P04 · {editable ? "编辑草稿" : "只读版本"}</p><h1>{bundle.scheme.name}</h1><p>{bundle.scheme.purpose}</p></div><span className={`scheme-status scheme-status-${bundle.scheme.status}`}>{bundle.scheme.status === "draft" ? "草稿" : bundle.scheme.status === "published" ? "已发布" : "已归档"}</span></header>
        {editable ? <FrameworkWizard initialBundle={bundle} initialKnowledgeBaseId={getSchemeKnowledgeBaseId(database, schemeId)} mode="edit" /> : (
          <>
            <section className="framework-readonly-summary">
              <article className="panel"><p className="eyebrow">版本</p><strong>{bundle.scheme.version}</strong><small>负责人：{bundle.scheme.owner}</small></article>
              <article className="panel"><p className="eyebrow">维度</p><strong>{bundle.dimensions.length}</strong><small>均以话语单元为编码对象</small></article>
              <article className="panel"><p className="eyebrow">正式标签</p><strong>{bundle.labels.length}</strong><small>统计与导出的稳定值</small></article>
              <article className="panel"><p className="eyebrow">示例</p><strong>{bundle.examples.length}</strong><small>用于辅助判定</small></article>
            </section>
            {getSchemeKnowledgeBaseId(database, schemeId) && <section className="panel"><h2>关联知识库</h2><p>{listKnowledgeBases(database).find((base) => base.id === getSchemeKnowledgeBaseId(database, schemeId))?.name ?? "已关联"}</p><p>外部模型运行编码时将检索其中资料。</p></section>}
            <section className="wizard-stack framework-readonly-dimensions">{bundle.dimensions.map((dimension) => (
              <article className="panel" key={dimension.id}><p className="eyebrow">{dimension.code} · {dimension.cardinality === "single" ? "单选" : "多选"}</p><h2>{dimension.name}</h2><p>{dimension.researchMeaning}</p><dl><div><dt>适用条件</dt><dd>{dimension.applicability.description}</dd></div><div><dt>排除条件</dt><dd>{dimension.applicability.exclusionDescription}</dd></div><div><dt>必要关系</dt><dd>{dimension.applicability.requiredRelation?.type ?? "无"}</dd></div></dl><div className="readonly-label-grid">{bundle.labels.filter((label) => label.dimensionId === dimension.id).map((label) => <section key={label.id}><code>{label.code}</code><h3>{label.displayName}</h3><p>{label.operationalDefinition}</p><small>边界：{label.boundaryRule}</small></section>)}</div></article>
            ))}</section>
            {bundle.scheme.origin === "custom" && bundle.scheme.status === "published" && <FrameworkVersionAction schemeId={bundle.scheme.id} />}
          </>
        )}
      </div>
    </main>
  );
}
