/**
 * Single-label evaluation adapted from PACO src/evaluator.py (MIT, 2026 MMendikow).
 * See vendor/PACO-LICENSE. This port uses the same accuracy, macro-F1 and
 * weighted-F1 definitions without requiring Python/pandas at runtime.
 */
export interface PacoEvaluationPair {
  id: string;
  gold: string;
  predicted: string;
}

export interface PacoEvaluationResult {
  sampleCount: number;
  accuracy: number;
  macroF1: number;
  weightedF1: number;
  labels: Array<{ code: string; support: number; precision: number; recall: number; f1: number }>;
  errors: PacoEvaluationPair[];
}

export function evaluatePacoSingleLabel(
  pairs: PacoEvaluationPair[],
  labelUniverse: string[],
): PacoEvaluationResult {
  const labels = [...new Set(labelUniverse)];
  const allowed = new Set(labels);
  if (labels.length === 0) throw new Error("评测标签集不能为空。");
  const ids = new Set<string>();
  for (const pair of pairs) {
    if (!pair.id || ids.has(pair.id)) throw new Error("评测样本 ID 为空或重复。");
    ids.add(pair.id);
    if (!allowed.has(pair.gold) || !allowed.has(pair.predicted)) {
      throw new Error(`样本 ${pair.id} 包含标签集之外的分类。`);
    }
  }
  const perLabel = labels.map((code) => {
    const tp = pairs.filter((pair) => pair.gold === code && pair.predicted === code).length;
    const fp = pairs.filter((pair) => pair.gold !== code && pair.predicted === code).length;
    const fn = pairs.filter((pair) => pair.gold === code && pair.predicted !== code).length;
    const precision = tp + fp ? tp / (tp + fp) : 0;
    const recall = tp + fn ? tp / (tp + fn) : 0;
    const f1 = precision + recall ? 2 * precision * recall / (precision + recall) : 0;
    return { code, support: tp + fn, precision, recall, f1 };
  });
  const n = pairs.length;
  return {
    sampleCount: n,
    accuracy: n ? pairs.filter((pair) => pair.gold === pair.predicted).length / n : 0,
    macroF1: perLabel.reduce((sum, label) => sum + label.f1, 0) / labels.length,
    weightedF1: n ? perLabel.reduce((sum, label) => sum + label.f1 * label.support, 0) / n : 0,
    labels: perLabel,
    errors: pairs.filter((pair) => pair.gold !== pair.predicted),
  };
}
