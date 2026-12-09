"use client";

import { useState } from "react";
import styles from "../app/showcase.module.css";

const steps = ["结构审核", "编码复核", "评估与发布"];
const levels = ["前结构", "单点结构", "多点结构", "关联结构", "抽象拓展"];
const feedback = "这个观察很细致。";
const question = "平纸桥和折纸桥的承重差异，跟它们的结构有什么关系？";
const answer = "折边让纸面更难弯曲，所以同样的纸能承受更大的重量。";
const candidateCases = [
  { id: "E01", text: "纸被折出边后更难弯曲，承重也就增加了。", gold: "关联结构", baseline: "多点结构", candidate: "关联结构" },
  { id: "E02", text: "它有两条折边。", gold: "单点结构", baseline: "单点结构", candidate: "单点结构" },
  { id: "E03", text: "我发现纸桥更高，桥面更窄。", gold: "多点结构", baseline: "多点结构", candidate: "关联结构" },
];

export function ShowcaseDemo() {
  const [step, setStep] = useState(0);
  const [unlocked, setUnlocked] = useState(0);
  const [split, setSplit] = useState(false);
  const [label, setLabel] = useState("多点结构");
  const [evaluated, setEvaluated] = useState(false);
  const [release, setRelease] = useState<"candidate" | "published" | "rolled-back">("candidate");

  function next(target: number) {
    setUnlocked(Math.max(unlocked, target));
    setStep(target);
  }

  function reset() {
    setStep(0);
    setUnlocked(0);
    setSplit(false);
    setLabel("多点结构");
    setEvaluated(false);
    setRelease("candidate");
  }

  const baselineCorrect = candidateCases.filter((item) => item.baseline === item.gold).length;
  const candidateCorrect = candidateCases.filter((item) => item.candidate === item.gold).length;

  return (
    <section className={styles.demo} aria-label="虚拟互动演示">
      <div className={styles.demoTop}>
        <ol className={styles.steps} aria-label="演示步骤">
          {steps.map((name, index) => (
            <li key={name}>
              <button type="button" aria-current={index === step ? "step" : undefined}
                disabled={index > unlocked} onClick={() => setStep(index)}>
                <span aria-hidden="true">0{index + 1}</span>{name}
              </button>
            </li>
          ))}
        </ol>
        <button type="button" className={styles.textButton} onClick={reset}>重新开始</button>
      </div>

      {step === 0 && (
        <div className={styles.demoPanel}>
          <h2>确认教师话轮的切分</h2>
          <p>先核对原始话轮和系统建议，确认切分位置，再提交结构审核。</p>
          <div className={styles.splitComparison}>
            <section className={styles.splitCard} aria-labelledby="original-turn">
              <h3 id="original-turn">原始话轮 <span>T002</span></h3>
              <p><strong>教师</strong> {feedback}{question}</p>
            </section>
            <section className={styles.splitSuggestion} aria-labelledby="suggested-split">
              <h3 id="suggested-split">{split ? "审核区" : "系统切分建议"} <span>2 个话语单元</span></h3>
              <ol className={styles.suggestionUnits}>
                <li><span className={styles.unitId}>U002A</span><span className={styles.role}>教师反馈</span><p>{feedback}</p></li>
                <li><span className={styles.unitId}>U002B</span><span className={styles.role}>教师提问</span><p>{question}</p></li>
              </ol>
              <p className={styles.splitReason}>建议在「细致。」后切开。前一句是对上一条回答的肯定，后一句提出了新问题。</p>
            </section>
          </div>
          <div className={styles.demoLines}>
            <div><span className={styles.role}>学生回答</span><p>{answer}</p></div>
          </div>
          <p className={styles.reviewStatus} role="status">
            {split ? "已应用建议。请确认两个话语单元，以及学生回答指向 U002B。" : "待应用建议。学生回答建议关联到 U002B。"}
          </p>
          <div className={styles.actions}>
            <button type="button" className={styles.secondary} disabled={split} onClick={() => setSplit(true)}>
              {split ? "已应用切分建议" : "应用切分建议"}
            </button>
            <button type="button" className={styles.primary} disabled={!split} onClick={() => next(1)}>确认结构并继续</button>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className={styles.demoPanel}>
          <h2>复核学生回答的 SOLO 层次</h2>
          <p>模型建议“多点结构”。结合提问和回答，检查学生有没有把多个相关信息整合成因果解释。</p>
          <div className={styles.demoLines}>
            <div><span className={styles.role}>对应提问</span><p>{question}</p></div>
            <div><span className={styles.role}>学生回答</span><p>{answer}</p></div>
          </div>
          <label className={styles.selectLabel}>人工最终标签
            <select value={label} onChange={(event) => {
              setLabel(event.target.value);
              setEvaluated(false);
              setRelease("candidate");
              setUnlocked(1);
            }}>
              {levels.map((level) => <option key={level}>{level}</option>)}
            </select>
          </label>
          <div className={styles.actions}>
            <button type="button" className={styles.primary} onClick={() => next(2)}>确认标签并继续</button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className={styles.demoPanel}>
          <h2>检查候选规则的回归结果</h2>
          <p>你确认的标签是“{label}”。示例答案是“关联结构”，因为学生用“更难弯曲”解释了结构和承重之间的联系。</p>
          <p>下面用三条独立的虚构样本演示评估与发布。候选版的预测为预设示例。</p>
          {evaluated && (
            <div aria-live="polite">
              <div className={styles.scoreRow}>
                <div><span>基础版</span><strong>{baselineCorrect} / {candidateCases.length}</strong></div>
                <div><span>候选版</span><strong>{candidateCorrect} / {candidateCases.length}</strong></div>
                <div><span>当前版本</span><strong>{release === "published" ? "v2 候选版已发布" : "v1 基础版"}</strong></div>
              </div>
              <div className={styles.tableWrap}>
                <table className={styles.demoTable}>
                  <thead><tr><th>虚构样本</th><th>人工标签</th><th>基础版</th><th>候选版</th><th>变化</th></tr></thead>
                  <tbody>
                    {candidateCases.map((item) => (
                      <tr key={item.id}>
                        <th scope="row">{item.text}</th><td>{item.gold}</td><td>{item.baseline}</td><td>{item.candidate}</td>
                        <td>{item.baseline === item.candidate ? "一致" : item.candidate === item.gold ? "修复" : "新增误判"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {release === "rolled-back" && <p role="status">回滚完成，当前已恢复到 v1。</p>}
            </div>
          )}
          <div className={styles.actions}>
            {!evaluated && <button type="button" className={styles.primary} onClick={() => setEvaluated(true)}>运行示例回归</button>}
            {evaluated && release === "candidate" && <button type="button" className={styles.primary} onClick={() => setRelease("published")}>模拟审批发布</button>}
            {release === "published" && <button type="button" className={styles.secondary} onClick={() => setRelease("rolled-back")}>回滚到 v1</button>}
          </div>
        </div>
      )}
    </section>
  );
}
