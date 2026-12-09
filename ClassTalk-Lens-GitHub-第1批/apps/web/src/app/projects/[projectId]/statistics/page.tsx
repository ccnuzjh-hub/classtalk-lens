import { getProjectStatistics } from "@classtalk-lens/database";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AppHeader } from "@/components/app-header";
import { ProjectWorkflowNav } from "@/components/project-workflow-nav";
import { getDatabase } from "@/lib/database";

export const dynamic = "force-dynamic";

const dimensionShortNames: Record<string, string> = {
  teacher_question_bloom: "Bloom 教师提问",
  student_response_solo: "SOLO 学生回答",
  teacher_feedback_type: "教师反馈类型",
};

export default async function StatisticsPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const statistics = getProjectStatistics(getDatabase(), projectId);
  if (!statistics) notFound();

  return (
    <main>
      <AppHeader />
      <div className="app-page app-page-wide">
        <div className="breadcrumb">
          <Link href="/projects">课堂项目</Link><span>/</span>
          <Link href={`/projects/${projectId}/coding`}>{statistics.project.name}</Link>
          <span>/</span><span>结果与导出</span>
        </div>
        <ProjectWorkflowNav projectId={projectId} current="statistics" />

        <header className="page-heading page-heading-row">
          <div>
            <p className="eyebrow">描述统计与导出</p>
            <h1>{statistics.project.name}</h1>
            <p>所有比例均由人工最终编码确定性计算；AI 建议和待复核结果不进入标签分布。</p>
          </div>
          <div className="page-heading-actions">
            <Link className="secondary-button" href={`/projects/${projectId}/coding`}>
              返回编码复核
            </Link>
            {statistics.exportRows.length > 0 ? (
              <a
                className="primary-button"
                href={`/api/projects/${projectId}/statistics/export`}
              >导出最终编码 CSV</a>
            ) : (
              <span className="primary-button button-disabled" aria-disabled="true">
                暂无可导出结果
              </span>
            )}
          </div>
        </header>

        <section className="coding-summary" aria-label="最终编码完成概况">
          <div><strong>{statistics.summary.total}</strong><span>适用编码单元</span></div>
          <div><strong>{statistics.summary.confirmed}</strong><span>纳入统计的人工最终结果</span></div>
          <div><strong>{statistics.summary.pending}</strong><span>待完成或需重新复核</span></div>
          <div><strong>{statistics.summary.completionPercentage}%</strong><span>总体复核完成度</span></div>
        </section>

        {statistics.summary.pending > 0 && (
          <section className="panel statistics-notice">
            <strong>当前统计仍是阶段性结果</strong>
            <p>
              还有 {statistics.summary.pending} 条适用编码未形成有效人工最终结果。
              标签比例的分母仅为各维度已经确认的结果。
            </p>
          </section>
        )}

        {statistics.summary.total === 0 ? (
          <section className="empty-state">
            <h2>还没有正式编码结果</h2>
            <p>请先返回编码复核 运行预编码并完成人工复核。</p>
            <Link className="button-link" href={`/projects/${projectId}/coding`}>
              进入编码复核
            </Link>
          </section>
        ) : (
          <section className="statistics-dimensions" aria-label="各编码维度标签分布">
            {statistics.dimensions.map((dimension) => (
              <article className="panel statistics-dimension" key={dimension.id}>
                <header>
                  <div>
                    <p className="eyebrow">{dimension.schemeVersion}</p>
                    <h2>{dimensionShortNames[dimension.code] ?? dimension.name}</h2>
                  </div>
                  <div className="statistics-dimension-meta">
                    <strong>{dimension.confirmed} / {dimension.total}</strong>
                    <span>人工已确认</span>
                  </div>
                </header>

                <div className="statistics-progress" aria-label={`完成度 ${dimension.total === 0 ? 0 : Math.round((dimension.confirmed / dimension.total) * 100)}%`}>
                  <span style={{ width: `${dimension.total === 0 ? 0 : (dimension.confirmed / dimension.total) * 100}%` }} />
                </div>

                <div className="statistics-table-wrap">
                  <table className="statistics-table">
                    <thead>
                      <tr><th>主分类</th><th>数量</th><th>占已确认结果</th><th>分布</th></tr>
                    </thead>
                    <tbody>
                      {dimension.labels.map((label) => (
                        <tr key={label.code}>
                          <th scope="row">{label.name}</th>
                          <td>{label.count}</td>
                          <td>{label.percentage}%</td>
                          <td>
                            <span className="distribution-bar" aria-hidden="true">
                              <span style={{ width: `${label.percentage}%` }} />
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </article>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
