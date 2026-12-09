"use client";

import { useState } from "react";
import Link from "next/link";
import type {
  GoldDatasetSummary, GoldLessonReadiness, GoldSplit,
} from "@classtalk-lens/database";

type Choice = GoldSplit | "exclude";

export function GoldDatasetWorkbench({ initialLessons, initialDatasets }: {
  initialLessons: GoldLessonReadiness[];
  initialDatasets: GoldDatasetSummary[];
}) {
  const [datasets, setDatasets] = useState(initialDatasets);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [name, setName] = useState("");
  const [reviewer, setReviewer] = useState("");
  const [relationsConfirmed, setRelationsConfirmed] = useState(false);
  const [holdoutConfirmed, setHoldoutConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const selected = initialLessons.flatMap((lesson) => {
    const split = choices[lesson.projectId];
    return split && split !== "exclude" ? [{ projectId: lesson.projectId, split }] : [];
  });
  const calibrationCount = selected.filter((item) => item.split === "calibration").length;
  const holdoutCount = selected.filter((item) => item.split === "holdout").length;

  async function freeze() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/evaluation/gold", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name, reviewer, lessons: selected,
          relationsCompleteConfirmed: relationsConfirmed,
          holdoutUnusedConfirmed: holdoutConfirmed,
        }),
      });
      const payload = await response.json() as { dataset?: GoldDatasetSummary; message?: string };
      if (!response.ok || !payload.dataset) throw new Error(payload.message ?? "金标准冻结失败。");
      setDatasets((current) => [payload.dataset!, ...current]);
      setChoices({});
      setRelationsConfirmed(false);
      setHoldoutConfirmed(false);
      setName("");
      setMessage("已冻结金标准快照。后续人工编辑不会改写这份快照。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "金标准冻结失败。");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <section className="panel">
      <h2>课程复核与分组</h2>
      <p>每个项目视为一整节课。只有结构角色与编码结果全部人工确认的课堂可纳入。指向关系的完整性需由研究者另行确认。</p>
      {initialLessons.length === 0 ? <p>还没有课堂项目。请先导入并完成人工复核。</p> :
        <div className="model-profile-list">{initialLessons.map((lesson) =>
          <article className="model-profile-card" key={lesson.projectId}>
            <h3>{lesson.projectName}</h3>
            <p>话语 {lesson.unitCount} · 指向关系 {lesson.relationCount} · 编码记录 {lesson.codingCount}</p>
            {lesson.issues.length > 0 ? <>
              <p>待处理 {lesson.issues.length} 项：</p>
              <ul>{lesson.issues.slice(0, 5).map((issue) => <li key={issue}>{issue}</li>)}</ul>
              {lesson.issues.length > 5 && <p>其余 {lesson.issues.length - 5} 项可在课堂复核页逐条处理。</p>}
              <p><Link href={`/projects/${lesson.projectId}/structure`}>结构复核</Link> · <Link href={`/projects/${lesson.projectId}/coding`}>编码复核</Link></p>
            </> :
              <p>结构角色与现有编码记录已人工确认。</p>}
            <label><span>数据分组</span><select value={choices[lesson.projectId] ?? "exclude"}
              disabled={lesson.issues.length > 0 || busy}
              onChange={(event) => setChoices((current) => ({
                ...current, [lesson.projectId]: event.target.value as Choice,
              }))}>
              <option value="exclude">不纳入</option>
              <option value="calibration">校准集</option>
              <option value="holdout">保留测试集</option>
            </select></label>
          </article>)}</div>}
    </section>

    <section className="panel">
      <h2>冻结人工金标准</h2>
      <p>当前选择：校准 {calibrationCount} 节课，保留测试 {holdoutCount} 节课。分组由你明确指定，系统不会在同一节课内随机抽样。</p>
      <label><span>数据集名称</span><input value={name} maxLength={120}
        onChange={(event) => setName(event.target.value)} /></label>
      <label><span>复核者标识</span><input value={reviewer} maxLength={80}
        onChange={(event) => setReviewer(event.target.value)} /></label>
      <label><input type="checkbox" checked={relationsConfirmed}
        onChange={(event) => setRelationsConfirmed(event.target.checked)} />
        我已逐节课核查所有指向关系，包括确认没有关系的情况</label>
      <label><input type="checkbox" checked={holdoutConfirmed}
        onChange={(event) => setHoldoutConfirmed(event.target.checked)} />
        保留测试课程未用于规则、提示词或示例校准</label>
      <button className="primary-button" type="button"
        disabled={busy || !name.trim() || !reviewer.trim() || !relationsConfirmed ||
          !holdoutConfirmed || calibrationCount === 0 || holdoutCount === 0}
        onClick={freeze}>{busy ? "正在冻结…" : "冻结金标准快照"}</button>
      {message && <p className="helper-copy" role="status">{message}</p>}
    </section>

    <section className="panel">
      <h2>已冻结的数据集</h2>
      {datasets.length === 0 ? <p>暂无金标准数据集。</p> : datasets.map((dataset) => <article key={dataset.id}>
        <h3>{dataset.name}</h3>
        <p>复核者：{dataset.reviewer} · 冻结于 {new Date(dataset.createdAt).toLocaleString("zh-CN")}</p>
        <ul>{dataset.lessons.map((lesson) => <li key={lesson.projectId}>
          {lesson.projectName} · {lesson.split === "calibration" ? "校准集" : "保留测试集"}
          · 话语 {lesson.unitCount} · 关系 {lesson.relationCount} · 编码 {lesson.codingCount}
        </li>)}</ul>
      </article>)}
    </section>
  </>;
}
