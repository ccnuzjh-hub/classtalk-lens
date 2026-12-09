import { createHash, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { evaluatePacoSingleLabel, type PacoEvaluationPair, type PacoEvaluationResult } from "@classtalk-lens/domain";
import { getProjectCodingWorkspace, type ProjectCodingRunResult } from "./coding-repositories";

export interface EvaluationDatasetSummary {
  id: string;
  name: string;
  createdAt: string;
  calibrationCount: number;
  holdoutCount: number;
}

export interface EvaluationSnapshot {
  runId: string;
  modelProvider: string;
  modelName: string;
  engineVersion: string;
  completedAt: string;
  dimensions: Array<{
    dimensionId: string;
    holdoutCount: number;
    evaluatedCount: number;
    missingCount: number;
    result: PacoEvaluationResult | null;
  }>;
}

type FrozenCase = {
  id: string; coding_object_id: string; dimension_id: string;
  scheme_version: string; gold_label: string;
};

export function listEvaluationDatasets(database: DatabaseSync, projectId: string): EvaluationDatasetSummary[] {
  return database.prepare(`
    SELECT dataset.id, dataset.name, dataset.created_at,
      SUM(CASE WHEN item.split = 'calibration' THEN 1 ELSE 0 END) AS calibration_count,
      SUM(CASE WHEN item.split = 'holdout' THEN 1 ELSE 0 END) AS holdout_count
    FROM evaluation_datasets dataset
    JOIN evaluation_cases item ON item.dataset_id = dataset.id
    WHERE dataset.project_id = ? GROUP BY dataset.id ORDER BY dataset.created_at DESC
  `).all(projectId).map((row) => {
    const record = row as Record<string, unknown>;
    return { id: String(record.id), name: String(record.name), createdAt: String(record.created_at),
      calibrationCount: Number(record.calibration_count), holdoutCount: Number(record.holdout_count) };
  });
}

export function freezeEvaluationDataset(
  database: DatabaseSync, projectId: string, name: string,
  independenceConfirmed: boolean, now: string,
): EvaluationDatasetSummary {
  if (!independenceConfirmed) throw new Error("请先确认保留测试样本未用于规则或提示词校准。");
  if (!name.trim()) throw new Error("请填写数据集名称。");
  if (listEvaluationDatasets(database, projectId).length) throw new Error("该项目已有冻结数据集；请使用现有数据集进行版本对比。");
  const workspace = getProjectCodingWorkspace(database, projectId);
  if (!workspace) throw new Error("项目不存在。");
  const confirmed = workspace.items.filter((item) =>
    item.reviewStatus === "human_confirmed" &&
    ((item.finalApplicability === "applicable" && item.finalLabels.length === 1) ||
      item.finalApplicability === "uncertain"));
  if (confirmed.length < 2) throw new Error("至少需要 2 条人工确认的标准答案。");
  const datasetId = `evaluation_dataset_${randomUUID()}`;
  const seed = randomUUID();
  const universes = Object.fromEntries(workspace.dimensions.map((dimension) => [
    dimension.id, [...dimension.labels.map((label) => label.code), ...(dimension.allowUncertain ? ["n/a"] : [])],
  ]));
  const byDimension = new Map<string, typeof confirmed>();
  for (const item of confirmed) {
    const group = byDimension.get(item.dimensionId) ?? [];
    group.push(item);
    byDimension.set(item.dimensionId, group);
  }
  const cases = [...byDimension.values()].flatMap((items) => {
    const ranked = [...items].sort((left, right) =>
      createHash("sha256").update(`${seed}:${left.id}`).digest("hex").localeCompare(
        createHash("sha256").update(`${seed}:${right.id}`).digest("hex")));
    const holdoutCount = Math.max(1, Math.floor(ranked.length * 0.2));
    return ranked.map((item, index) => ({ item, split: index < holdoutCount ? "holdout" : "calibration" }));
  });
  database.exec("BEGIN IMMEDIATE;");
  try {
    database.prepare(`INSERT INTO evaluation_datasets
      (id, project_id, name, split_seed, label_universes_json, independence_confirmed, created_at)
      VALUES (?, ?, ?, ?, ?, 1, ?)`)
      .run(datasetId, projectId, name.trim(), seed, JSON.stringify(universes), now);
    const insert = database.prepare(`INSERT INTO evaluation_cases
      (id, dataset_id, project_id, assignment_id, coding_object_id, dimension_id,
       scheme_version, utterance_id, text_snapshot, gold_label, final_updated_at, split)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const { item, split } of cases) {
      insert.run(`evaluation_case_${randomUUID()}`, datasetId, projectId, item.id,
        item.unitId, item.dimensionId, item.schemeVersion, item.utteranceId,
        item.text, item.finalApplicability === "uncertain" ? "n/a" : item.finalLabels[0]!.code,
        item.updatedAt, split);
    }
    database.exec("COMMIT;");
  } catch (error) { database.exec("ROLLBACK;"); throw error; }
  return listEvaluationDatasets(database, projectId)[0]!;
}

export function evaluateCodingRunOnHoldout(
  database: DatabaseSync, datasetId: string, runId: string, now: string,
): EvaluationSnapshot {
  const dataset = database.prepare("SELECT * FROM evaluation_datasets WHERE id = ?").get(datasetId) as
    | { id: string; project_id: string; label_universes_json: string } | undefined;
  if (!dataset) throw new Error("冻结数据集不存在。");
  const run = database.prepare(`SELECT id, project_id, model_provider, model_name, raw_output, completed_at
    FROM run_records WHERE id = ? AND run_type = 'coding' AND status = 'succeeded'`).get(runId) as
    | { id: string; project_id: string; model_provider: string; model_name: string; raw_output: string | null; completed_at: string } | undefined;
  if (!run || run.project_id !== dataset.project_id || !run.raw_output) throw new Error("编码运行不存在或不属于该项目。");
  const output = JSON.parse(run.raw_output) as ProjectCodingRunResult;
  const cases = database.prepare("SELECT * FROM evaluation_cases WHERE dataset_id = ? AND split = 'holdout'")
    .all(datasetId) as FrozenCase[];
  const universes = JSON.parse(dataset.label_universes_json) as Record<string, string[]>;
  const dimensions = [...new Set(cases.map((item) => item.dimension_id))].map((dimensionId) => {
    const dimensionCases = cases.filter((item) => item.dimension_id === dimensionId);
    const pairs: PacoEvaluationPair[] = [];
    for (const item of dimensionCases) {
      const suggestion = output.suggestions.find((candidate) =>
        candidate.codingObjectId === item.coding_object_id && candidate.dimensionId === dimensionId &&
        candidate.schemeVersion === item.scheme_version);
      if (!suggestion) continue;
      const predicted = suggestion.applicability === "uncertain" ? "n/a" :
        suggestion.applicability === "applicable" ? suggestion.labelCode : null;
      if (predicted === null) continue;
      pairs.push({ id: item.id, gold: item.gold_label, predicted });
    }
    const universe = universes[dimensionId];
    if (!universe) throw new Error(`冻结标签集缺失：${dimensionId}。`);
    return { dimensionId, holdoutCount: dimensionCases.length, evaluatedCount: pairs.length,
      missingCount: dimensionCases.length - pairs.length,
      result: pairs.length ? evaluatePacoSingleLabel(pairs, universe) : null };
  });
  const snapshot: EvaluationSnapshot = {
    runId, modelProvider: run.model_provider, modelName: run.model_name,
    engineVersion: output.engineVersion, completedAt: run.completed_at, dimensions,
  };
  database.prepare(`INSERT INTO evaluation_snapshots (id, dataset_id, run_id, result_json, created_at)
    VALUES (?, ?, ?, ?, ?) ON CONFLICT(dataset_id, run_id) DO UPDATE SET result_json = excluded.result_json,
    created_at = excluded.created_at`).run(`evaluation_snapshot_${randomUUID()}`, datasetId, runId, JSON.stringify(snapshot), now);
  return snapshot;
}

export function listCodingRunsForEvaluation(database: DatabaseSync, projectId: string) {
  return database.prepare(`SELECT id, model_provider, model_name, completed_at FROM run_records
    WHERE project_id = ? AND run_type = 'coding' AND status = 'succeeded' AND raw_output IS NOT NULL
    ORDER BY completed_at DESC`).all(projectId).map((row) => {
      const record = row as Record<string, unknown>;
      return {
        id: String(record.id),
        model_provider: String(record.model_provider),
        model_name: String(record.model_name),
        completed_at: String(record.completed_at),
      };
    });
}

export function listEvaluationSnapshots(database: DatabaseSync, datasetId: string): EvaluationSnapshot[] {
  return database.prepare(`SELECT result_json FROM evaluation_snapshots WHERE dataset_id = ? ORDER BY created_at DESC`)
    .all(datasetId).map((row) => JSON.parse((row as { result_json: string }).result_json) as EvaluationSnapshot);
}
