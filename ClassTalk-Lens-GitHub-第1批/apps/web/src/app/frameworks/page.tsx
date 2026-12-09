import { listCodingFrameworks } from "@classtalk-lens/database";
import Link from "next/link";

import { AppHeader } from "@/components/app-header";
import { getDatabase } from "@/lib/database";

export const dynamic = "force-dynamic";

const statusNames = { draft: "草稿", published: "已发布", archived: "已归档" };

export default function FrameworksPage() {
  const frameworks = listCodingFrameworks(getDatabase());
  const builtIns = frameworks.filter((framework) => framework.origin === "built_in");
  const custom = frameworks.filter((framework) => framework.origin === "custom");
  return (
    <main>
      <AppHeader />
      <div className="app-page app-page-wide">
        <header className="page-heading page-heading-row">
          <div>
            <p className="eyebrow">M3 · P04 编码框架向导</p>
            <h1>编码框架</h1>
            <p>查看内置框架，或通过向导定义自己的维度、主标签、适用条件和判定示例。</p>
          </div>
          <Link className="primary-button" href="/frameworks/new">新建自定义框架</Link>
        </header>

        <section className="framework-library-section">
          <div className="section-heading"><div><p className="eyebrow">只读基线</p><h2>内置框架</h2></div><p>Bloom、SOLO 与教师反馈框架由项目维护，不能原地修改。</p></div>
          <div className="framework-card-grid">{builtIns.map((framework) => (
            <article className="framework-card" key={framework.id}>
              <div className="framework-card-meta"><span>内置</span><span>{statusNames[framework.status]}</span></div>
              <h3>{framework.name}</h3><code>{framework.version}</code><p>{framework.purpose}</p>
              <dl><div><dt>维度</dt><dd>{framework.dimensionCount}</dd></div><div><dt>标签</dt><dd>{framework.labelCount}</dd></div><div><dt>示例</dt><dd>{framework.exampleCount}</dd></div></dl>
              <Link href={`/frameworks/${framework.id}`}>查看框架详情 →</Link>
            </article>
          ))}</div>
        </section>

        <section className="framework-library-section">
          <div className="section-heading"><div><p className="eyebrow">研究者维护</p><h2>自定义框架</h2></div><p>草稿可以继续编辑；已发布版本只读，并可复制为新版本。</p></div>
          {custom.length === 0 ? <div className="empty-state"><h2>还没有自定义框架</h2><p>向导会区分发布必填项和提高准确度的建议项。</p><Link className="button-link" href="/frameworks/new">开始创建</Link></div> : (
            <div className="framework-card-grid">{custom.map((framework) => (
              <article className="framework-card" key={framework.id}>
                <div className="framework-card-meta"><span>自定义</span><span className={`scheme-status scheme-status-${framework.status}`}>{statusNames[framework.status]}</span></div>
                <h3>{framework.name}</h3><code>{framework.version}</code><p>{framework.purpose}</p>
                <dl><div><dt>维度</dt><dd>{framework.dimensionCount}</dd></div><div><dt>标签</dt><dd>{framework.labelCount}</dd></div><div><dt>示例</dt><dd>{framework.exampleCount}</dd></div></dl>
                <Link href={`/frameworks/${framework.id}`}>{framework.status === "draft" ? "继续编辑草稿" : "查看已发布版本"} →</Link>
              </article>
            ))}</div>
          )}
        </section>
      </div>
    </main>
  );
}
