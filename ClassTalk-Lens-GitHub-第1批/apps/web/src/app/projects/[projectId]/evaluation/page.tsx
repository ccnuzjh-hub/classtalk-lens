import { getProjectPacoEvaluation } from "@classtalk-lens/database";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { ProjectWorkflowNav } from "@/components/project-workflow-nav";
import { PacoNativeEvaluation } from "@/components/paco-native-evaluation";
import { getDatabase } from "@/lib/database";

export const dynamic = "force-dynamic";

export default async function EvaluationPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const database = getDatabase();
  const evaluation = getProjectPacoEvaluation(database, projectId);
  if (!evaluation) notFound();
  const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
  return <main>
    <AppHeader />
    <div className="app-page app-page-wide">
      <div className="breadcrumb"><Link href="/projects">课堂项目</Link><span>/</span><Link href={`/projects/${projectId}/coding`}>{evaluation.project.name}</Link><span>/</span><span>编码评测</span></div>
        <ProjectWorkflowNav projectId={projectId} current="evaluation" />
      <header className="page-heading page-heading-row"><div>
        <p className="eyebrow">PACO 单标签评测逻辑 · TypeScript 移植</p>
        <h1>{evaluation.project.name} · 编码效果</h1>
        <p>比较当前 AI 建议与人工确认结果；仅纳入两者均有编码的样本。此处不是独立保留测试集，也不代表新旧配置对比。</p>
      </div><Link className="secondary-button" href={`/projects/${projectId}/coding`}>返回编码复核</Link></header>
      <PacoNativeEvaluation projectId={projectId} />
      <section className="panel">
        <h2>跨课堂金标准</h2>
        <p>可信评测请使用按整节课隔离的金标准课堂集。此页的即时指标仅用于核对当前项目的人工复核结果。</p>
        <Link href="/evaluation">打开金标准课堂集 →</Link>
      </section>
      {evaluation.dimensions.map((dimension) => <section className="panel" key={dimension.dimensionId}>
        <h2>{dimension.dimensionName}</h2>
        <p>框架版本：{dimension.schemeVersion} · 人工确认 {dimension.confirmedCount} 条 · 缺少 AI 结果 {dimension.missingPredictionCount} 条</p>
        {dimension.result ? <>
          <div className="coding-summary">
            <div><strong>{dimension.result.sampleCount}</strong><span>可评测样本</span></div>
            <div><strong>{percent(dimension.result.accuracy)}</strong><span>Accuracy</span></div>
            <div><strong>{percent(dimension.result.macroF1)}</strong><span>Macro F1</span></div>
            <div><strong>{percent(dimension.result.weightedF1)}</strong><span>Weighted F1</span></div>
          </div>
          <h3>错误样本（{dimension.errors.length}）</h3>
          {dimension.errors.length ? <ul>{dimension.errors.map((error) => <li key={error.id}>
            <strong>{error.utteranceId}</strong>：人工 {error.gold} / AI {error.predicted} · {error.text}
          </li>)}</ul> : <p>当前样本没有不一致项。</p>}
        </> : <p>暂无可评测样本。请先完成 AI 编码与人工复核。</p>}
      </section>)}
      <p className="helper-copy">评测公式改编自 PACO（MIT，2026 MMendikow）；页面按钮可调用 PACO 原版 Python 评测函数，但不会调用外部模型。</p>
    </div>
  </main>;
}
