import type { Metadata } from "next";
import Link from "next/link";
import { ShowcaseHeader } from "@/components/showcase-header";
import styles from "./showcase.module.css";

export const metadata: Metadata = {
  title: "ClassTalk Lens · AI 产品案例",
  description: "课堂话语智能编码产品案例，展示研究工作流、量化评测与人机协同迭代。",
};

const metrics = [
  { value: "89.5%", label: "话轮切分正确率", detail: "348 / 389 个话轮完全切分正确" },
  { value: "87.9%", label: "话语角色 Micro-F1", detail: "切分与角色均匹配" },
  { value: "83.2%", label: "Bloom 分类准确率", detail: "Claude API · 120 / 190 条提问" },
  { value: "86.0%", label: "SOLO 分类准确率", detail: "Claude API · 135 / 185 条回答" },
];

const decisions = [
  {
    title: "让研究者先确认话语结构",
    question: "谁在说、哪一句算提问、回答指向哪一问？",
    body: "把转写切分、角色标注和关系审核放在编码之前。研究者可以更正问题与回答的对应关系，再让模型在明确的上下文中判断回答层次。",
  },
  {
    title: "用错例确定模型用在哪里",
    question: "什么时候该用程序，什么时候该用大模型？",
    body: "本地基线把 66 条分析型提问判成理解型，也把 66 条关联结构回答判成单点结构。保留结构识别规则，让 Claude 负责 Bloom 和 SOLO 语义分类，并以同一批人工标签评分。",
  },
  {
    title: "让规则修正可以验证和回退",
    question: "一节课里的纠错能迁移到另一节课吗？",
    body: "将人工修正生成候选结构规则，先回归评估，再由研究者决定是否发布。两轮跨课实验跑通了发布与回滚，候选规则在另一节课上的指标没有变化。",
  },
];

export default function Home() {
  return (
    <main className={styles.showcase}>
      <ShowcaseHeader />
      <div className={styles.container}>
        <section className={styles.hero}>
          <div className={styles.heroText}>
            <p className={styles.kicker}>AI 产品案例 / 教育研究</p>
            <h1>让课堂对话<br />成为可复核的<span>研究数据</span></h1>
            <p className={styles.lede}>ClassTalk Lens 帮助研究者从课堂转写中识别提问、回答和反馈，并按选定的理论框架完成 AI 编码与人工复核。</p>
            <div className={styles.actions}>
              <Link className={styles.primary} href="/projects" prefetch={false}>体验课堂编码 <span aria-hidden="true">↗</span></Link>
              <a className={styles.secondary} href="#results">查看评测结果 <span aria-hidden="true">↓</span></a>
            </div>
            <div className={styles.demoCallout}>
              <Link className={styles.secondary} href="/demo">虚拟互动演示 <span aria-hidden="true">↗</span></Link>
              <p>用一段虚构课堂对话体验结构审核、编码复核和回归评估。</p>
            </div>
            <p className={styles.heroNote}>我的职责：独立完成 PRD、编码流程设计与金标准评测，使用 Codex 实现产品。</p>
          </div>

          <div className={styles.heroVisual}>
            <div className={styles.preview}>
              <div className={styles.previewHead}>
                <span className={styles.previewStatus}>课堂片段<span> / </span>纸桥实验</span>
                <span className={styles.sample}>虚构演示</span>
              </div>
              <div className={styles.previewBody}>
                <div className={styles.previewItem}>
                  <span className={styles.role}>教师提问</span>
                  <p>平纸桥和折纸桥的承重差异，跟它们的结构有什么关系？</p>
                </div>
                <div className={styles.previewRelation}><span aria-hidden="true">↓</span> 提问与回答已关联</div>
                <div className={styles.previewItem}>
                  <span className={styles.role}>学生回答</span>
                  <p>折边让纸面更难弯曲，所以同样的纸能承受更大的重量。</p>
                </div>
                <div className={styles.previewReview}>
                  <div><small>模型建议</small><strong>多点结构</strong></div>
                  <span aria-hidden="true">→</span>
                  <div><small>人工确认</small><strong>关联结构</strong></div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className={styles.section} id="results" aria-labelledby="results-title">
          <div className={styles.sectionHeading}>
            <div><p className={styles.kicker}>真实课堂评测</p><h2 id="results-title">按环节验证产品效果</h2></div>
            <p>两节真实课堂，389 个原始话轮。结构识别由程序运行，Bloom 和 SOLO 在人工确认的结构上调用 Claude API。</p>
          </div>
          <dl className={styles.metrics}>
            {metrics.map((metric) => (
              <div className={styles.metric} key={metric.label}>
                <dt>{metric.label}</dt>
                <dd><strong>{metric.value}</strong><span>{metric.detail}</span></dd>
              </div>
            ))}
          </dl>
          <p className={styles.footnote}>这两节课曾用于错例分析，结果属于探索性评测。未返回有效标签的请求计入错误。</p>
        </section>

        <section className={styles.section} aria-labelledby="decisions-title">
          <div className={styles.sectionHeading}>
            <div><p className={styles.kicker}>产品决策</p><h2 id="decisions-title">把模型建议变成可检查的流程</h2></div>
            <p>课堂话语研究需要反复标注，研究团队还可能采用不同的编码框架。通用框架与人工复核机制让同一工作流适用于不同研究任务。</p>
          </div>
          <div className={styles.decisions}>
            {decisions.map((decision) => (
              <article key={decision.title}>
                <h3>{decision.title}</h3>
                <p className={styles.question}>{decision.question}</p>
                <p>{decision.body}</p>
              </article>
            ))}
          </div>
        </section>

        <footer className={styles.footer}>
          <strong>ClassTalk Lens</strong>
          <Link className={styles.primary} href="/demo">虚拟互动演示 <span aria-hidden="true">↗</span></Link>
        </footer>
      </div>
    </main>
  );
}
