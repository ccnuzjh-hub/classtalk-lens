"use client";

import { useState } from "react";

interface NativeResult {
  engine: string;
  dimensions: Array<{ dimensionId: string; metrics: { accuracy: number; macro_f1: number; weighted_f1: number } | null }>;
}

export function PacoNativeEvaluation({ projectId }: { projectId: string }) {
  const [result, setResult] = useState<NativeResult | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/projects/${projectId}/evaluation`, { method: "POST" });
      const body = await response.json() as NativeResult & { message?: string };
      if (!response.ok) throw new Error(body.message ?? "运行失败。");
      setResult(body);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "运行失败。");
    } finally { setBusy(false); }
  }
  return <section className="panel">
    <h2>PACO 原生 Python 评测</h2>
    <p>使用项目内 `.venv-paco` 和 PACO 原版单标签评测函数；只传递样本 ID 与标签，不传送课堂原文或调用模型。</p>
    <button className="primary-button" type="button" disabled={busy} onClick={run}>{busy ? "正在评测…" : "运行 PACO 原生评测"}</button>
    {message && <p className="form-message form-message-error">{message}</p>}
    {result && <div><p>引擎：{result.engine}</p><ul>{result.dimensions.map((dimension) => <li key={dimension.dimensionId}>
      <strong>{dimension.dimensionId}</strong>：{dimension.metrics
        ? `Accuracy ${(dimension.metrics.accuracy * 100).toFixed(1)}% · Macro F1 ${(dimension.metrics.macro_f1 * 100).toFixed(1)}% · Weighted F1 ${(dimension.metrics.weighted_f1 * 100).toFixed(1)}%`
        : "暂无可评测样本"}
    </li>)}</ul></div>}
  </section>;
}
