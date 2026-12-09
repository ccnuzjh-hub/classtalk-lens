import { createHash, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import { getProjectCodingWorkspace } from "./coding-repositories";
import { getProjectStructure, listProjects } from "./repositories";

export type GoldSplit = "calibration" | "holdout";

export interface GoldLessonSelection {
  projectId: string;
  split: GoldSplit;
}

export interface GoldLessonReadiness {
  projectId: string;
  projectName: string;
  unitCount: number;
  relationCount: number;
  codingCount: number;
  issues: string[];
}

export interface GoldLessonSnapshot {
  schemaVersion: "gold_lesson_v1";
  projectId: string;
  projectName: string;
  sourceTurns: Array<{
    id: string; number: number; speaker: string; originalText: string;
  }>;
  units: Array<{
    id: string; utteranceId: string; sourceTurnId: string;
    sourceTurnNumber: number; sourceSegmentNumber: number; speaker: string;
    text: string; role: string; reviewedAt: string;
  }>;
  relations: Array<{
    id: string; sourceUnitId: string; targetUnitId: string; type: string; reviewedAt: string;
  }>;
  coding: Array<{
    assignmentId: string; unitId: string; dimensionId: string;
    dimensionCode: string; schemeId: string; schemeVersion: string;
    applicability: string; labelCodes: string[]; reviewedAt: string;
  }>;
  dimensions: Array<{
    id: string; code: string; schemeId: string; schemeVersion: string;
    labels: string[];
  }>;
}

export interface GoldDatasetSummary {
  id: string;
  name: string;
  reviewer: string;
  schemaVersion: string;
  createdAt: string;
  lessons: Array<{
    projectId: string; projectName: string; split: GoldSplit;
    sourceSha256: string; snapshotSha256: string;
    unitCount: number; relationCount: number; codingCount: number;
  }>;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function collectLesson(database: DatabaseSync, projectId: string): {
  readiness: GoldLessonReadiness;
  sourceSha256: string;
  snapshot: GoldLessonSnapshot | null;
} {
  const structure = getProjectStructure(database, projectId);
  if (!structure) throw new Error(`课堂项目不存在：${projectId}。`);
  const workspace = getProjectCodingWorkspace(database, projectId);
  if (!workspace) throw new Error(`编码工作区不存在：${projectId}。`);
  const issues: string[] = [];
  const units = structure.utteranceUnits;
  if (!structure.sourceTurns.length || !units.length) issues.push("缺少原始话轮或活动话语单元");
  if (units.some((unit) => unit.reviewStatus !== "human_confirmed" || !unit.finalStructuralRole)) {
    issues.push("仍有话语单元未由人工确认角色");
  }
  if (structure.relations.some((relation) => relation.reviewStatus !== "human_confirmed")) {
    issues.push("仍有指向关系未由人工确认");
  }
  if (!workspace.items.length) issues.push("缺少人工编码结果");
  if (workspace.items.some((item) =>
    item.reviewStatus !== "human_confirmed" || item.finalApplicability === null ||
    (item.finalApplicability === "applicable" ? item.finalLabels.length < 1 : item.finalLabels.length !== 0))) {
    issues.push("仍有编码结果未由人工确认或标签不完整");
  }
  const expectedBuiltIns: Record<string, string> = {
    question: "teacher_question_bloom",
    response: "student_response_solo",
    feedback: "teacher_feedback_type",
  };
  for (const unit of units) {
    const dimension = unit.finalStructuralRole ? expectedBuiltIns[unit.finalStructuralRole] : undefined;
    if (dimension && !workspace.items.some((item) =>
      item.unitId === unit.id && item.dimensionCode === dimension && item.reviewStatus === "human_confirmed")) {
      issues.push(`话语 ${unit.utteranceId} 缺少 ${dimension} 的人工标准答案`);
    }
  }
  const readiness: GoldLessonReadiness = {
    projectId, projectName: structure.project.name,
    unitCount: units.length, relationCount: structure.relations.length,
    codingCount: workspace.items.length, issues,
  };
  if (issues.length) return { readiness, sourceSha256: sha256(structure.project.rawText), snapshot: null };
  const snapshot: GoldLessonSnapshot = {
    schemaVersion: "gold_lesson_v1",
    projectId,
    projectName: structure.project.name,
    sourceTurns: structure.sourceTurns.map((turn) => ({
      id: turn.id, number: turn.sourceTurnNumber, speaker: turn.speaker,
      originalText: turn.originalText,
    })),
    units: units.map((unit) => ({
      id: unit.id, utteranceId: unit.utteranceId, sourceTurnId: unit.sourceTurnId,
      sourceTurnNumber: unit.sourceTurnNumber, sourceSegmentNumber: unit.sourceSegmentNumber,
      speaker: unit.speaker, text: unit.text, role: unit.finalStructuralRole!,
      reviewedAt: unit.updatedAt,
    })),
    relations: structure.relations.map((relation) => ({
      id: relation.id, sourceUnitId: relation.sourceUtteranceUnitId,
      targetUnitId: relation.targetUtteranceUnitId, type: relation.relationType,
      reviewedAt: relation.updatedAt,
    })),
    coding: workspace.items.map((item) => ({
      assignmentId: item.id, unitId: item.unitId, dimensionId: item.dimensionId,
      dimensionCode: item.dimensionCode, schemeId: item.schemeId,
      schemeVersion: item.schemeVersion, applicability: item.finalApplicability!,
      labelCodes: item.finalLabels.map((label) => label.code), reviewedAt: item.updatedAt,
    })),
    dimensions: workspace.dimensions.map((dimension) => ({
      id: dimension.id, code: dimension.code, schemeId: dimension.schemeId,
      schemeVersion: dimension.schemeVersion,
      labels: dimension.labels.map((label) => label.code),
    })),
  };
  return { readiness, sourceSha256: sha256(structure.project.rawText), snapshot };
}

export function listGoldLessonReadiness(database: DatabaseSync): GoldLessonReadiness[] {
  return listProjects(database).map((project) => collectLesson(database, project.id).readiness);
}

export function listGoldDatasets(database: DatabaseSync): GoldDatasetSummary[] {
  const datasets = database.prepare("SELECT * FROM gold_datasets ORDER BY created_at DESC, id DESC")
    .all() as Array<Record<string, unknown>>;
  const lessons = database.prepare("SELECT * FROM gold_dataset_lessons ORDER BY project_name, project_id")
    .all() as Array<Record<string, unknown>>;
  return datasets.map((dataset) => ({
    id: String(dataset.id), name: String(dataset.name), reviewer: String(dataset.reviewer),
    schemaVersion: String(dataset.schema_version), createdAt: String(dataset.created_at),
    lessons: lessons.filter((lesson) => lesson.dataset_id === dataset.id).map((lesson) => ({
      projectId: String(lesson.project_id), projectName: String(lesson.project_name),
      split: lesson.split as GoldSplit,
      sourceSha256: String(lesson.source_sha256), snapshotSha256: String(lesson.snapshot_sha256),
      unitCount: Number(lesson.unit_count), relationCount: Number(lesson.relation_count),
      codingCount: Number(lesson.coding_count),
    })),
  }));
}

export function getGoldLessonSnapshot(
  database: DatabaseSync, datasetId: string, projectId: string,
): GoldLessonSnapshot | null {
  const row = database.prepare(`SELECT snapshot_json, snapshot_sha256 FROM gold_dataset_lessons
    WHERE dataset_id = ? AND project_id = ?`).get(datasetId, projectId) as
    | { snapshot_json: string; snapshot_sha256: string } | undefined;
  if (!row) return null;
  if (sha256(row.snapshot_json) !== row.snapshot_sha256) {
    throw new Error("金标准快照校验失败，内容可能已被修改。");
  }
  return JSON.parse(row.snapshot_json) as GoldLessonSnapshot;
}

export function freezeGoldDataset(
  database: DatabaseSync,
  input: {
    name: string; reviewer: string; lessons: GoldLessonSelection[];
    relationsCompleteConfirmed: boolean; holdoutUnusedConfirmed: boolean;
  },
  now: string,
): GoldDatasetSummary {
  const name = input.name.trim();
  const reviewer = input.reviewer.trim();
  if (!name || name.length > 120) throw new Error("数据集名称需要 1–120 个字符。");
  if (!reviewer || reviewer.length > 80) throw new Error("请填写人工复核者标识。");
  if (!input.relationsCompleteConfirmed) throw new Error("请先确认每节课的指向关系已完整复核，包括不存在关系的情况。");
  if (!input.holdoutUnusedConfirmed) throw new Error("请先确认保留测试课程未参与提示词、规则或示例校准。");
  const lessons = input.lessons;
  if (lessons.length < 2 || new Set(lessons.map((item) => item.projectId)).size !== lessons.length) {
    throw new Error("至少选择两节不同的课，每节课只能出现一次。");
  }
  if (lessons.some((item) => item.split !== "calibration" && item.split !== "holdout") ||
      !lessons.some((item) => item.split === "calibration") ||
      !lessons.some((item) => item.split === "holdout")) {
    throw new Error("请按整节课指定校准集和保留测试集，且两组均不能为空。");
  }
  const collected = lessons.map((lesson) => ({ ...lesson, ...collectLesson(database, lesson.projectId) }));
  const unready = collected.filter((item) => item.readiness.issues.length);
  if (unready.length) {
    throw new Error(unready.map((item) => `${item.readiness.projectName}：${item.readiness.issues.join("；")}`).join("\n"));
  }
  const sourceHashes = new Set(collected.map((item) => item.sourceSha256));
  if (sourceHashes.size !== collected.length) throw new Error("选中的课堂存在相同原始文本，不能分入不同数据组。");
  const dimensionSignatures = new Set(collected.map((item) => JSON.stringify(
    item.snapshot!.dimensions.map((dimension) => [dimension.id, dimension.schemeVersion, dimension.labels]).sort(),
  )));
  if (dimensionSignatures.size !== 1) throw new Error("选中课堂的编码框架维度或版本不同，请先统一后再冻结。");
  const datasetId = `gold_dataset_${randomUUID()}`;
  database.exec("BEGIN IMMEDIATE;");
  try {
    database.prepare(`INSERT INTO gold_datasets
      (id, name, reviewer, schema_version, created_at) VALUES (?, ?, ?, 'gold_lesson_v1', ?)`)
      .run(datasetId, name, reviewer, now);
    const insert = database.prepare(`INSERT INTO gold_dataset_lessons
      (dataset_id, project_id, split, project_name, source_sha256, snapshot_sha256,
       snapshot_json, unit_count, relation_count, coding_count)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const lesson of collected) {
      const snapshot = lesson.snapshot!;
      const serialized = JSON.stringify(snapshot);
      insert.run(datasetId, lesson.projectId, lesson.split, snapshot.projectName,
        lesson.sourceSha256, sha256(serialized), serialized,
        snapshot.units.length, snapshot.relations.length, snapshot.coding.length);
    }
    database.exec("COMMIT;");
  } catch (error) {
    database.exec("ROLLBACK;");
    throw error;
  }
  return listGoldDatasets(database).find((dataset) => dataset.id === datasetId)!;
}
