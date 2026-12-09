import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import type {
  RelationType,
  SourceTurn,
  SpeakerRole,
  StructuralRole,
  StructureRuleVersion,
} from "@classtalk-lens/domain";
import {
  suggestStructure,
  type SourceTurnStructureOverride,
  type SourceTurnStructurePattern,
  type StructureSuggestion,
} from "@classtalk-lens/text-parser";

import {
  getProjectStructure,
  getStructureRuleVersion,
} from "./repositories";

export type CorrectionDatasetSplit = "calibration" | "evaluation";

interface SnapshotUnit {
  utteranceId: string;
  text: string;
  role: StructuralRole | null;
}

interface SnapshotRelation {
  sourceUtteranceId: string;
  targetUtteranceId: string;
  relationType: RelationType;
}

interface StructureCaseSnapshot {
  units: SnapshotUnit[];
  relations: SnapshotRelation[];
}

export interface StructureCorrectionCase {
  id: string;
  projectId: string;
  projectName: string;
  sourceTurnId: string;
  sourceTurnNumber: number;
  suggestionRunId: string;
  ruleVersionId: string;
  speaker: SpeakerRole;
  sourceText: string;
  contextJson: string;
  suggestionJson: string;
  humanJson: string;
  correctionTypes: Array<"split" | "role" | "relation">;
  datasetSplit: CorrectionDatasetSplit;
  approved: boolean;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface StructureRuleMetrics {
  caseCount: number;
  splitAccuracy: number;
  roleAccuracy: number;
  relationAccuracy: number;
  exactCaseAccuracy: number;
  learnedRuleMatchRate?: number;
}

export interface StructureRuleEvaluation {
  id: string;
  candidateRuleVersionId: string;
  baselineRuleVersionId: string;
  status: "completed" | "insufficient_data";
  caseCount: number;
  metrics: {
    baseline: StructureRuleMetrics;
    candidate: StructureRuleMetrics;
  };
  detailsJson: string;
  createdAt: string;
}

export interface StructureRuleReleaseEvent {
  id: string;
  ruleVersionId: string;
  action: "publish" | "rollback";
  targetVersionId: string | null;
  evaluationId: string | null;
  note: string;
  affectedProjectCount: number;
  createdAt: string;
}

export interface StructureRuleReleaseResult {
  ruleVersion: StructureRuleVersion;
  event: StructureRuleReleaseEvent;
}

function stableRelations(relations: SnapshotRelation[]): SnapshotRelation[] {
  return [...relations].sort((left, right) =>
    `${left.sourceUtteranceId}:${left.relationType}:${left.targetUtteranceId}`.localeCompare(
      `${right.sourceUtteranceId}:${right.relationType}:${right.targetUtteranceId}`,
    ),
  );
}

function suggestionSnapshotForTurn(
  suggestion: StructureSuggestion,
  sourceTurnId: string,
): StructureCaseSnapshot {
  const units = suggestion.utteranceUnits.filter(
    (unit) => unit.sourceTurnId === sourceTurnId,
  );
  const unitIds = new Set(units.map((unit) => unit.id));
  const allUnitsById = new Map(
    suggestion.utteranceUnits.map((unit) => [unit.id, unit]),
  );
  return {
    units: units.map((unit) => ({
      utteranceId: unit.utteranceId,
      text: unit.text,
      role: unit.aiStructuralRole,
    })),
    relations: stableRelations(
      suggestion.relations
        .filter((relation) =>
          unitIds.has(relation.sourceUtteranceUnitId) ||
          unitIds.has(relation.targetUtteranceUnitId),
        )
        .map((relation) => ({
          sourceUtteranceId:
            allUnitsById.get(relation.sourceUtteranceUnitId)?.utteranceId ?? "missing",
          targetUtteranceId:
            allUnitsById.get(relation.targetUtteranceUnitId)?.utteranceId ?? "missing",
          relationType: relation.relationType,
        })),
    ),
  };
}

function currentSnapshotForTurn(
  structure: NonNullable<ReturnType<typeof getProjectStructure>>,
  sourceTurnId: string,
): StructureCaseSnapshot {
  const units = structure.utteranceUnits.filter(
    (unit) => unit.sourceTurnId === sourceTurnId,
  );
  const unitIds = new Set(units.map((unit) => unit.id));
  const allUnitsById = new Map(
    structure.utteranceUnits.map((unit) => [unit.id, unit]),
  );
  return {
    units: units.map((unit) => ({
      utteranceId: unit.utteranceId,
      text: unit.text,
      role: unit.finalStructuralRole,
    })),
    relations: stableRelations(
      structure.relations
        .filter((relation) =>
          unitIds.has(relation.sourceUtteranceUnitId) ||
          unitIds.has(relation.targetUtteranceUnitId),
        )
        .map((relation) => ({
          sourceUtteranceId:
            allUnitsById.get(relation.sourceUtteranceUnitId)?.utteranceId ?? "missing",
          targetUtteranceId:
            allUnitsById.get(relation.targetUtteranceUnitId)?.utteranceId ?? "missing",
          relationType: relation.relationType,
        })),
    ),
  };
}

function correctionTypes(
  suggestion: StructureCaseSnapshot,
  human: StructureCaseSnapshot,
): StructureCorrectionCase["correctionTypes"] {
  const types: StructureCorrectionCase["correctionTypes"] = [];
  if (
    JSON.stringify(suggestion.units.map((unit) => unit.text)) !==
    JSON.stringify(human.units.map((unit) => unit.text))
  ) types.push("split");
  if (
    JSON.stringify(suggestion.units.map((unit) => [unit.text, unit.role])) !==
    JSON.stringify(human.units.map((unit) => [unit.text, unit.role]))
  ) types.push("role");
  if (JSON.stringify(suggestion.relations) !== JSON.stringify(human.relations)) {
    types.push("relation");
  }
  return types;
}

export function captureStructureCorrectionCases(
  database: DatabaseSync,
  projectId: string,
  updatedAt: string,
): number {
  const structure = getProjectStructure(database, projectId);
  if (!structure) throw new Error("项目不存在。");
  const run = database.prepare(`
    SELECT id, raw_output, structure_rule_version_id
    FROM run_records
    WHERE project_id = ? AND run_type = 'structure' AND status = 'succeeded'
      AND applied_at IS NOT NULL AND raw_output IS NOT NULL
    ORDER BY applied_at DESC, created_at DESC
    LIMIT 1
  `).get(projectId) as {
    id: string;
    raw_output: string;
    structure_rule_version_id: string | null;
  } | undefined;
  if (!run) return 0;
  const suggestion = JSON.parse(run.raw_output) as StructureSuggestion;
  const findExisting = database.prepare(`
    SELECT id FROM structure_correction_cases
    WHERE project_id = ? AND source_turn_id = ? AND suggestion_run_id = ?
  `);
  const upsert = database.prepare(`
    INSERT INTO structure_correction_cases
      (id, project_id, source_turn_id, suggestion_run_id, rule_version_id,
       speaker, source_text, context_json, suggestion_json, human_json,
       correction_types_json, dataset_split, approved, note, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'calibration', 0, '', ?, ?)
    ON CONFLICT(project_id, source_turn_id, suggestion_run_id) DO UPDATE SET
      suggestion_json = excluded.suggestion_json,
      human_json = excluded.human_json,
      correction_types_json = excluded.correction_types_json,
      approved = CASE
        WHEN structure_correction_cases.human_json = excluded.human_json
          THEN structure_correction_cases.approved
        ELSE 0
      END,
      updated_at = excluded.updated_at
  `);
  let captured = 0;
  for (const turn of structure.sourceTurns) {
    const suggested = suggestionSnapshotForTurn(suggestion, turn.id);
    const human = currentSnapshotForTurn(structure, turn.id);
    const types = correctionTypes(suggested, human);
    const existing = findExisting.get(projectId, turn.id, run.id) as
      | { id: string }
      | undefined;
    if (types.length === 0) {
      if (existing) {
        database.prepare("DELETE FROM structure_correction_cases WHERE id = ?").run(existing.id);
      }
      continue;
    }
    upsert.run(
      existing?.id ?? `structure_case_${randomUUID()}`,
      projectId,
      turn.id,
      run.id,
      run.structure_rule_version_id ?? "local_rules_v1",
      turn.speaker,
      turn.originalText,
      JSON.stringify(structure.sourceTurns),
      JSON.stringify(suggested),
      JSON.stringify(human),
      JSON.stringify(types),
      updatedAt,
      updatedAt,
    );
    captured += 1;
  }
  return captured;
}

function mapCorrectionCase(row: Record<string, unknown>): StructureCorrectionCase {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    projectName: String(row.project_name),
    sourceTurnId: String(row.source_turn_id),
    sourceTurnNumber: Number(row.source_turn_number),
    suggestionRunId: String(row.suggestion_run_id),
    ruleVersionId: String(row.rule_version_id),
    speaker: row.speaker as SpeakerRole,
    sourceText: String(row.source_text),
    contextJson: String(row.context_json),
    suggestionJson: String(row.suggestion_json),
    humanJson: String(row.human_json),
    correctionTypes: JSON.parse(String(row.correction_types_json)) as StructureCorrectionCase["correctionTypes"],
    datasetSplit: row.dataset_split as CorrectionDatasetSplit,
    approved: Number(row.approved) === 1,
    note: String(row.note),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listStructureCorrectionCases(
  database: DatabaseSync,
): StructureCorrectionCase[] {
  const rows = database.prepare(`
    SELECT case_record.*, project.name AS project_name,
           source_turn.source_turn_number
    FROM structure_correction_cases case_record
    JOIN projects project ON project.id = case_record.project_id
    JOIN source_turns source_turn ON source_turn.id = case_record.source_turn_id
    ORDER BY case_record.updated_at DESC
  `).all() as Array<Record<string, unknown>>;
  return rows.map(mapCorrectionCase);
}

export function updateStructureCorrectionCase(
  database: DatabaseSync,
  caseId: string,
  input: {
    approved: boolean;
    datasetSplit: CorrectionDatasetSplit;
    note: string;
    updatedAt: string;
  },
): StructureCorrectionCase {
  database.prepare(`
    UPDATE structure_correction_cases
    SET approved = ?, dataset_split = ?, note = ?, updated_at = ?
    WHERE id = ?
  `).run(
    input.approved ? 1 : 0,
    input.datasetSplit,
    input.note,
    input.updatedAt,
    caseId,
  );
  const row = database.prepare(`
    SELECT case_record.*, project.name AS project_name,
           source_turn.source_turn_number
    FROM structure_correction_cases case_record
    JOIN projects project ON project.id = case_record.project_id
    JOIN source_turns source_turn ON source_turn.id = case_record.source_turn_id
    WHERE case_record.id = ?
  `).get(caseId) as Record<string, unknown> | undefined;
  if (!row) throw new Error("修正案例不存在。");
  return mapCorrectionCase(row);
}

function parseRuleConfiguration(rule: StructureRuleVersion): {
  overrides: SourceTurnStructureOverride[];
  patterns: SourceTurnStructurePattern[];
} {
  try {
    const config = JSON.parse(rule.configurationJson) as {
      sourceTurnOverrides?: SourceTurnStructureOverride[];
      sourceTurnPatterns?: SourceTurnStructurePattern[];
    };
    return {
      overrides: config.sourceTurnOverrides ?? [],
      patterns: config.sourceTurnPatterns ?? [],
    };
  } catch {
    return { overrides: [], patterns: [] };
  }
}

export function generateCandidateStructureRuleVersion(
  database: DatabaseSync,
  baseRuleVersionId: string,
  createdAt: string,
): StructureRuleVersion {
  const baseRule = getStructureRuleVersion(database, baseRuleVersionId);
  if (!baseRule || baseRule.status !== "published") {
    throw new Error("基础规则版本不存在或尚未发布。");
  }
  const rows = database.prepare(`
    SELECT speaker, source_text, human_json
    FROM structure_correction_cases
    WHERE approved = 1 AND dataset_split = 'calibration'
    ORDER BY updated_at
  `).all() as Array<{
    speaker: SpeakerRole;
    source_text: string;
    human_json: string;
  }>;
  const overridesByKey = new Map<string, SourceTurnStructureOverride>();
  const patternsByKey = new Map<string, SourceTurnStructurePattern>();
  const baseConfiguration = parseRuleConfiguration(baseRule);
  for (const override of baseConfiguration.overrides) {
    const key = `${override.speaker}:${override.sourceText}`;
    overridesByKey.set(key, override);
    patternsByKey.set(key, {
      speaker: override.speaker,
      exampleSourceText: override.sourceText,
      minSimilarity: 0.65,
      segments: override.segments.map((segment) => ({
        exampleText: segment.text,
        role: segment.role,
      })),
    });
  }
  for (const pattern of baseConfiguration.patterns) {
    patternsByKey.set(`${pattern.speaker}:${pattern.exampleSourceText}`, pattern);
  }
  for (const row of rows) {
    const human = JSON.parse(row.human_json) as StructureCaseSnapshot;
    if (human.units.length === 0 || human.units.some((unit) => unit.role === null)) continue;
    const override: SourceTurnStructureOverride = {
      speaker: row.speaker,
      sourceText: row.source_text,
      segments: human.units.map((unit) => ({
        text: unit.text,
        role: unit.role!,
      })),
    };
    overridesByKey.set(`${row.speaker}:${row.source_text}`, override);
    patternsByKey.set(`${row.speaker}:${row.source_text}`, {
      speaker: row.speaker,
      exampleSourceText: row.source_text,
      minSimilarity: 0.65,
      segments: override.segments.map((segment) => ({
        exampleText: segment.text,
        role: segment.role,
      })),
    });
  }
  if (overridesByKey.size === 0) {
    throw new Error("至少需要一个已批准且角色完整的校准案例。");
  }
  const timestamp = createdAt.replace(/\D/g, "").slice(0, 14);
  const id = `local_rules_candidate_${randomUUID()}`;
  const version = `${baseRule.version}-candidate-${timestamp}-${randomUUID().slice(0, 6)}`;
  const configurationJson = JSON.stringify({
    baseEngineKey: baseRule.engineKey,
    sourceTurnOverrides: [...overridesByKey.values()],
    sourceTurnPatterns: [...patternsByKey.values()],
    generalizationPolicy: {
      algorithm: "normalized_character_bigram_jaccard",
      minimumSimilarity: 0.65,
      requireSameSpeaker: true,
      requireSameSegmentCount: true,
      shortSegmentsRequireExactMatch: true,
    },
  });
  database.prepare(`
    INSERT INTO structure_rule_versions
      (id, name, version, status, engine_type, engine_key,
       configuration_json, base_version_id, description, created_at, published_at)
    VALUES (?, ?, ?, 'candidate', ?, ?, ?, ?, ?, ?, NULL)
  `).run(
    id,
    `${baseRule.name}候选版`,
    version,
    baseRule.engineType,
    baseRule.engineKey,
    configurationJson,
    baseRule.id,
    `由 ${overridesByKey.size} 条已批准校准案例生成；包含精确覆盖与 ${patternsByKey.size} 条严格相似模式（阈值 65%），不自动发布。`,
    createdAt,
  );
  return getStructureRuleVersion(database, id)!;
}

function snapshotFromSuggestion(
  suggestion: StructureSuggestion,
  sourceTurnId: string,
): StructureCaseSnapshot {
  return suggestionSnapshotForTurn(suggestion, sourceTurnId);
}

function emptyMetrics(): StructureRuleMetrics {
  return {
    caseCount: 0,
    splitAccuracy: 0,
    roleAccuracy: 0,
    relationAccuracy: 0,
    exactCaseAccuracy: 0,
    learnedRuleMatchRate: 0,
  };
}

function evaluateRule(
  rule: StructureRuleVersion,
  cases: StructureCorrectionCase[],
  now: string,
): { metrics: StructureRuleMetrics; details: unknown[] } {
  if (cases.length === 0) return { metrics: emptyMetrics(), details: [] };
  let splitCorrect = 0;
  let roleCorrect = 0;
  let roleTotal = 0;
  let relationCorrect = 0;
  let exactCorrect = 0;
  let learnedRuleMatches = 0;
  const details: unknown[] = [];
  const configuration = parseRuleConfiguration(rule);
  for (const caseRecord of cases) {
    const context = JSON.parse(caseRecord.contextJson) as SourceTurn[];
    const expected = JSON.parse(caseRecord.humanJson) as StructureCaseSnapshot;
    const suggestion = suggestStructure(context, {
      now,
      overrides: configuration.overrides,
      patterns: configuration.patterns,
    });
    const predicted = snapshotFromSuggestion(
      suggestion,
      caseRecord.sourceTurnId,
    );
    const matchedLearnedRule = suggestion.utteranceUnits
      .filter((unit) => unit.sourceTurnId === caseRecord.sourceTurnId)
      .some((unit) => {
        const reason = suggestion.unitReasons[unit.id] ?? "";
        return reason.includes("校准案例") || reason.includes("受控相似案例");
      });
    if (matchedLearnedRule) learnedRuleMatches += 1;
    const splitMatches =
      JSON.stringify(predicted.units.map((unit) => unit.text)) ===
      JSON.stringify(expected.units.map((unit) => unit.text));
    if (splitMatches) splitCorrect += 1;
    let caseRolesCorrect = 0;
    for (const [index, expectedUnit] of expected.units.entries()) {
      roleTotal += 1;
      const predictedUnit = predicted.units[index];
      if (
        predictedUnit?.text === expectedUnit.text &&
        predictedUnit.role === expectedUnit.role
      ) {
        roleCorrect += 1;
        caseRolesCorrect += 1;
      }
    }
    const relationsMatch =
      JSON.stringify(predicted.relations) === JSON.stringify(expected.relations);
    if (relationsMatch) relationCorrect += 1;
    const exact = splitMatches &&
      caseRolesCorrect === expected.units.length &&
      relationsMatch;
    if (exact) exactCorrect += 1;
    details.push({
      caseId: caseRecord.id,
      splitMatches,
      roleMatches: caseRolesCorrect,
      roleTotal: expected.units.length,
      relationsMatch,
      exact,
      matchedLearnedRule,
    });
  }
  const round = (value: number) => Number(value.toFixed(4));
  return {
    metrics: {
      caseCount: cases.length,
      splitAccuracy: round(splitCorrect / cases.length),
      roleAccuracy: round(roleTotal === 0 ? 0 : roleCorrect / roleTotal),
      relationAccuracy: round(relationCorrect / cases.length),
      exactCaseAccuracy: round(exactCorrect / cases.length),
      learnedRuleMatchRate: round(learnedRuleMatches / cases.length),
    },
    details,
  };
}

export function evaluateCandidateStructureRuleVersion(
  database: DatabaseSync,
  candidateRuleVersionId: string,
  createdAt: string,
): StructureRuleEvaluation {
  const candidate = getStructureRuleVersion(database, candidateRuleVersionId);
  if (!candidate || candidate.status !== "candidate" || !candidate.baseVersionId) {
    throw new Error("候选规则版本不存在或缺少基础版本。");
  }
  const baseline = getStructureRuleVersion(database, candidate.baseVersionId);
  if (!baseline) throw new Error("候选规则的基础版本不存在。");
  const cases = listStructureCorrectionCases(database).filter(
    (caseRecord) => caseRecord.approved && caseRecord.datasetSplit === "evaluation",
  );
  const baselineResult = evaluateRule(baseline, cases, createdAt);
  const candidateResult = evaluateRule(candidate, cases, createdAt);
  const status = cases.length > 0 ? "completed" : "insufficient_data";
  const id = `structure_evaluation_${randomUUID()}`;
  const metrics = {
    baseline: baselineResult.metrics,
    candidate: candidateResult.metrics,
  };
  const detailsJson = JSON.stringify({
    baseline: baselineResult.details,
    candidate: candidateResult.details,
  });
  database.prepare(`
    INSERT INTO structure_rule_evaluations
      (id, candidate_rule_version_id, baseline_rule_version_id, status,
       case_count, metrics_json, details_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    candidate.id,
    baseline.id,
    status,
    cases.length,
    JSON.stringify(metrics),
    detailsJson,
    createdAt,
  );
  return {
    id,
    candidateRuleVersionId: candidate.id,
    baselineRuleVersionId: baseline.id,
    status,
    caseCount: cases.length,
    metrics,
    detailsJson,
    createdAt,
  };
}

function mapEvaluation(row: Record<string, unknown>): StructureRuleEvaluation {
  return {
    id: String(row.id),
    candidateRuleVersionId: String(row.candidate_rule_version_id),
    baselineRuleVersionId: String(row.baseline_rule_version_id),
    status: row.status as StructureRuleEvaluation["status"],
    caseCount: Number(row.case_count),
    metrics: JSON.parse(String(row.metrics_json)) as StructureRuleEvaluation["metrics"],
    detailsJson: String(row.details_json),
    createdAt: String(row.created_at),
  };
}

export function listStructureRuleEvaluations(
  database: DatabaseSync,
): StructureRuleEvaluation[] {
  const rows = database.prepare(`
    SELECT * FROM structure_rule_evaluations ORDER BY created_at DESC
  `).all() as Array<Record<string, unknown>>;
  return rows.map(mapEvaluation);
}

function mapReleaseEvent(row: Record<string, unknown>): StructureRuleReleaseEvent {
  return {
    id: String(row.id),
    ruleVersionId: String(row.rule_version_id),
    action: row.action as StructureRuleReleaseEvent["action"],
    targetVersionId:
      row.target_version_id === null ? null : String(row.target_version_id),
    evaluationId:
      row.evaluation_id === null ? null : String(row.evaluation_id),
    note: String(row.note),
    affectedProjectCount: Number(row.affected_project_count),
    createdAt: String(row.created_at),
  };
}

export function listStructureRuleReleaseEvents(
  database: DatabaseSync,
): StructureRuleReleaseEvent[] {
  const rows = database.prepare(`
    SELECT * FROM structure_rule_release_events
    ORDER BY created_at DESC, rowid DESC
  `).all() as Array<Record<string, unknown>>;
  return rows.map(mapReleaseEvent);
}

export function publishCandidateStructureRuleVersion(
  database: DatabaseSync,
  candidateRuleVersionId: string,
  note: string,
  createdAt: string,
): StructureRuleReleaseResult {
  const candidate = getStructureRuleVersion(database, candidateRuleVersionId);
  if (!candidate || candidate.status !== "candidate" || !candidate.baseVersionId) {
    throw new Error("只能发布已生成且尚未发布的候选规则版本。");
  }
  const evaluationRow = database.prepare(`
    SELECT * FROM structure_rule_evaluations
    WHERE candidate_rule_version_id = ? AND status = 'completed' AND case_count > 0
    ORDER BY created_at DESC, rowid DESC
    LIMIT 1
  `).get(candidate.id) as Record<string, unknown> | undefined;
  if (!evaluationRow) {
    throw new Error("发布前必须先完成至少包含一个独立案例的评估。");
  }
  const baseRule = getStructureRuleVersion(database, candidate.baseVersionId);
  if (!baseRule || baseRule.status !== "published") {
    throw new Error("候选规则的基础版本当前不可发布或回滚。");
  }
  const releaseNote = note.trim();
  if (!releaseNote) throw new Error("请填写发布说明。");
  const eventId = `structure_release_${randomUUID()}`;
  database.exec("BEGIN IMMEDIATE;");
  try {
    database.prepare(`
      UPDATE structure_rule_versions
      SET status = 'published', published_at = ?
      WHERE id = ? AND status = 'candidate'
    `).run(createdAt, candidate.id);
    database.prepare(`
      INSERT INTO structure_rule_release_events
        (id, rule_version_id, action, target_version_id, evaluation_id,
         note, affected_project_count, created_at)
      VALUES (?, ?, 'publish', ?, ?, ?, 0, ?)
    `).run(
      eventId,
      candidate.id,
      baseRule.id,
      String(evaluationRow.id),
      releaseNote,
      createdAt,
    );
    database.exec("COMMIT;");
  } catch (error) {
    database.exec("ROLLBACK;");
    throw error;
  }
  return {
    ruleVersion: getStructureRuleVersion(database, candidate.id)!,
    event: listStructureRuleReleaseEvents(database).find(
      (event) => event.id === eventId,
    )!,
  };
}

export function rollbackPublishedStructureRuleVersion(
  database: DatabaseSync,
  ruleVersionId: string,
  note: string,
  createdAt: string,
): StructureRuleReleaseResult {
  const ruleVersion = getStructureRuleVersion(database, ruleVersionId);
  if (!ruleVersion || ruleVersion.status !== "published" || !ruleVersion.baseVersionId) {
    throw new Error("只能回滚由候选版发布且当前仍处于发布状态的规则版本。");
  }
  const publishedChild = database.prepare(`
    SELECT version FROM structure_rule_versions
    WHERE base_version_id = ? AND status = 'published'
    LIMIT 1
  `).get(ruleVersion.id) as { version: string } | undefined;
  if (publishedChild) {
    throw new Error(`请先回滚后继版本 ${publishedChild.version}。`);
  }
  const baseRule = getStructureRuleVersion(database, ruleVersion.baseVersionId);
  if (!baseRule || baseRule.status !== "published") {
    throw new Error("基础版本当前不可用，无法安全回滚。");
  }
  const rollbackNote = note.trim();
  if (!rollbackNote) throw new Error("请填写回滚原因。");
  const eventId = `structure_release_${randomUUID()}`;
  let affectedProjectCount = 0;
  database.exec("BEGIN IMMEDIATE;");
  try {
    const updateProjects = database.prepare(`
      UPDATE project_structure_settings
      SET selected_rule_version_id = ?, updated_at = ?
      WHERE selected_rule_version_id = ?
    `).run(baseRule.id, createdAt, ruleVersion.id);
    affectedProjectCount = Number(updateProjects.changes);
    database.prepare(`
      UPDATE structure_rule_versions SET status = 'archived' WHERE id = ?
    `).run(ruleVersion.id);
    database.prepare(`
      INSERT INTO structure_rule_release_events
        (id, rule_version_id, action, target_version_id, evaluation_id,
         note, affected_project_count, created_at)
      VALUES (?, ?, 'rollback', ?, NULL, ?, ?, ?)
    `).run(
      eventId,
      ruleVersion.id,
      baseRule.id,
      rollbackNote,
      affectedProjectCount,
      createdAt,
    );
    database.exec("COMMIT;");
  } catch (error) {
    database.exec("ROLLBACK;");
    throw error;
  }
  return {
    ruleVersion: getStructureRuleVersion(database, ruleVersion.id)!,
    event: listStructureRuleReleaseEvents(database).find(
      (event) => event.id === eventId,
    )!,
  };
}
