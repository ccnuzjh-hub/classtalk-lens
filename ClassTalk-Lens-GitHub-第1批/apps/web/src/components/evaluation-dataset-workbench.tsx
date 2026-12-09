"use client";

import { useState } from "react";
import type { EvaluationDatasetSummary, EvaluationSnapshot } from "@classtalk-lens/database";

interface CodingRunOption { id: string; model_provider: string; model_name: string; completed_at: string }

export function EvaluationDatasetWorkbench({ projectId, initialDatasets, runs, initialSnapshots }: {
  projectId: string;
  initialDatasets: EvaluationDatasetSummary[];
  runs: CodingRunOption[];
  initialSnapshots: EvaluationSnapshot[];
}) {
  const [datasets, setDatasets] = useState(initialDatasets);
  const [snapshots, setSnapshots] = useState(initialSnapshots);
  const [name, setName] = useState("课堂编码标准答案 v1");
  const [confirmed, setConfirmed] = useState(false);
  const [datasetId, setDatasetId] = useState(initialDatasets[0]?.id ?? "");
  const [runId, setRunId] = useState(runs[0]?.id ?? "");
  const [baselineId, setBaselineId] = useState(initialSnapshots[1]?.runId ?? initialSnapshots[0]?.runId ?? "");
  const [candidateId, setCandidateId] = useState(initialSnapshots[0]?.runId ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

  async function submit(path: string, body: object) {
    const response = await fetch(`/api/projects/${projectId}/evaluation/${path}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const payload = await response.json() as { message?: string; dataset?: EvaluationDatasetSummary; snapshot?: EvaluationSnapshot };
    if (!response.ok) throw new Error(payload.message ?? "操作失败。");
    return payload;
  }

  async function freeze() {
    setBusy(true); setMessage("");
    try {
      const payload = await submit("datasets", { name, independenceConfirmed: confirmed });
      if (!payload.dataset) throw new Error("数据集创建失败。");
      setDatasets([payload.dataset]); setDatasetId(payload.dataset.id);
      setMessage("人工标准答案与校准/保留测试分组已冻结。");
    } catch (error) { setMessage(error instanceof Error ? error.message : "冻结失败。"); }
    finally { setBusy(false); }
  }

  async function evaluate() {
    setBusy(true); setMessage("");
    try {
      const payload = await submit("snapshots", { datasetId, runId });
      if (!payload.snapshot) throw new Error("评测结果缺失。");
      setSnapshots((current) => [payload.snapshot!, ...current.filter((item) => item.runId !== runId)]);
      setCandidateId(runId);
      setMessage("已保存该运行版本在冻结测试集上的评测快照。");
    } catch (error) { setMessage(error instanceof Error ? error.message : "评测失败。"); }
    finally { setBusy(false); }
  }

  const baseline = snapshots.find((item) => item.runId === baselineId);
  const candidate = snapshots.find((item) => item.runId === candidateId);

  return <section className="panel">
    <h2>冻结数据集与版本对比</h2>
    <p>从当前人工确认编码生成不可编辑的标准答案；按维度将约 20% 分配为保留测试组，其余为校准组。仅保留测试组用于下方版本评测。</p>
    {datasets.length === 0 ? <div>
      <label><span>数据集名称</span><input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} /></label>
      <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> 我确认拟作为保留测试集的样本未用于规则或提示词校准</label>
      <button className="primary-button" type="button" disabled={!confirmed || busy} onClick={freeze}>冻结当前人工标准答案</button>
    </div> : <div>
      <p>数据集：{datasets[0]!.name} · 校准 {datasets[0]!.calibrationCount} 条 · 保留测试 {datasets[0]!.holdoutCount} 条</p>
      <label><span>选择历史编码运行</span><select value={runId} onChange={(event) => setRunId(event.target.value)}>
        {runs.map((run) => <option key={run.id} value={run.id}>{run.model_provider} · {run.model_name} · {new Date(run.completed_at).toLocaleString("zh-CN")}</option>)}
      </select></label>
      <button className="secondary-button" type="button" disabled={!runId || busy} onClick={evaluate}>在保留测试集上评测并保存快照</button>
    </div>}
    {message && <p className="helper-copy">{message}</p>}
    {snapshots.map((snapshot) => <article key={snapshot.runId}>
      <h3>{snapshot.modelProvider} · {snapshot.modelName} · {snapshot.engineVersion}</h3>
      <p>编码运行：{new Date(snapshot.completedAt).toLocaleString("zh-CN")}</p>
      <ul>{snapshot.dimensions.map((dimension) => <li key={dimension.dimensionId}>
        {dimension.dimensionId}：覆盖 {dimension.evaluatedCount}/{dimension.holdoutCount}，缺失 {dimension.missingCount}；
        {dimension.result ? `Accuracy ${percent(dimension.result.accuracy)} · Macro F1 ${percent(dimension.result.macroF1)} · 错误 ${dimension.result.errors.length} 条` : "无可评测预测"}
      </li>)}</ul>
    </article>)}
    {snapshots.length >= 2 && <div>
      <h3>两个运行版本的直接对比</h3>
      <label><span>旧版本</span><select value={baselineId} onChange={(event) => setBaselineId(event.target.value)}>
        {snapshots.map((item) => <option key={item.runId} value={item.runId}>{item.modelName} · {item.runId}</option>)}
      </select></label>
      <label><span>新版本</span><select value={candidateId} onChange={(event) => setCandidateId(event.target.value)}>
        {snapshots.map((item) => <option key={item.runId} value={item.runId}>{item.modelName} · {item.runId}</option>)}
      </select></label>
      {baseline && candidate && baselineId !== candidateId && <ul>{candidate.dimensions.map((next) => {
        const previous = baseline.dimensions.find((item) => item.dimensionId === next.dimensionId);
        if (!previous?.result || !next.result) return <li key={next.dimensionId}>{next.dimensionId}：有版本缺少可评测预测，无法比较指标。</li>;
        const previousErrors = new Set(previous.result.errors.map((item) => item.id));
        const newErrors = next.result.errors.filter((item) => !previousErrors.has(item.id)).length;
        const delta = (next.result.accuracy - previous.result.accuracy) * 100;
        return <li key={next.dimensionId}>
          {next.dimensionId}：Accuracy {percent(previous.result.accuracy)} → {percent(next.result.accuracy)}
          （{delta >= 0 ? "+" : ""}{delta.toFixed(1)} 个百分点）；新增错误 {newErrors} 条；
          覆盖 {previous.evaluatedCount}/{previous.holdoutCount} → {next.evaluatedCount}/{next.holdoutCount}
        </li>;
      })}</ul>}
    </div>}
  </section>;
}
