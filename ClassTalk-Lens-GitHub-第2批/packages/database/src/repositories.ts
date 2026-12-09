import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import {
  validateProjectGraph,
  type DiscourseRelation,
  type Project,
  type ProjectStructureSettings,
  type ReviewStatus,
  type SourceTurn,
  type StructureRuleVersion,
  type StructuralRole,
  type UtteranceUnit,
} from "@classtalk-lens/domain";
import type { StructureSuggestion } from "@classtalk-lens/text-parser";

export interface ProjectSummary {
  id: string;
  name: string;
  status: Project["status"];
  sourceFormat: Project["sourceFormat"];
  utteranceCount: number;
  updatedAt: string;
}

export interface ProjectStructure {
  project: Project;
  sourceTurns: SourceTurn[];
  utteranceUnits: UtteranceUnit[];
  relations: DiscourseRelation[];
}

export interface StructureUnitUpdate {
  id: string;
  finalStructuralRole: StructuralRole | null;
  reviewStatus: ReviewStatus;
}

export interface StructureSaveInput {
  units: StructureUnitUpdate[];
  relations: DiscourseRelation[];
  updatedAt: string;
}

export interface StructureRoleSaveResult {
  invalidatedRelationCount: number;
}

export type StructureSuggestionRun = StructureSuggestion & {
  runId: string;
  ruleVersionId: string;
  appliedAt: string | null;
};

export interface ApplyStructureSuggestionOptions {
  ruleVersionId?: string;
  existingRunId?: string;
}

function mapProject(row: Record<string, unknown>): Project {
  return {
    id: String(row.id),
    name: String(row.name),
    sourceFormat: row.source_format as Project["sourceFormat"],
    rawText: String(row.raw_text),
    status: row.status as Project["status"],
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapSourceTurn(row: Record<string, unknown>): SourceTurn {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    sourceTurnNumber: Number(row.source_turn_number),
    sourceLineNumber: Number(row.source_line_number),
    speaker: row.speaker as SourceTurn["speaker"],
    speakerDisplay: String(row.speaker_display),
    originalText: String(row.original_text),
    createdAt: String(row.created_at),
  };
}

function mapUtteranceUnit(row: Record<string, unknown>): UtteranceUnit {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    sourceTurnId: String(row.source_turn_id),
    utteranceId: String(row.utterance_id),
    sourceTurnNumber: Number(row.source_turn_number),
    sourceSegmentNumber: Number(row.source_segment_number),
    speaker: row.speaker as UtteranceUnit["speaker"],
    text: String(row.text),
    active: Number(row.is_active) === 1,
    aiStructuralRole: (row.ai_structural_role ?? null) as UtteranceUnit["aiStructuralRole"],
    finalStructuralRole: (row.final_structural_role ?? null) as UtteranceUnit["finalStructuralRole"],
    reviewStatus: row.review_status as UtteranceUnit["reviewStatus"],
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapRelation(row: Record<string, unknown>): DiscourseRelation {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    sourceUtteranceUnitId: String(row.source_utterance_unit_id),
    targetUtteranceUnitId: String(row.target_utterance_unit_id),
    relationType: row.relation_type as DiscourseRelation["relationType"],
    active: Number(row.is_active) === 1,
    aiSuggested: Number(row.ai_suggested) === 1,
    reviewStatus: row.review_status as DiscourseRelation["reviewStatus"],
    runId: row.run_id === null ? null : String(row.run_id),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listProjects(database: DatabaseSync): ProjectSummary[] {
  const rows = database.prepare(`
    SELECT project.id, project.name, project.status, project.source_format,
           project.updated_at, COUNT(unit.id) AS utterance_count
    FROM projects project
    LEFT JOIN utterance_units unit
      ON unit.project_id = project.id AND unit.is_active = 1
    GROUP BY project.id
    ORDER BY project.updated_at DESC
  `).all() as Array<Record<string, unknown>>;

  return rows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    status: row.status as Project["status"],
    sourceFormat: row.source_format as Project["sourceFormat"],
    utteranceCount: Number(row.utterance_count),
    updatedAt: String(row.updated_at),
  }));
}

export function createProjectWithTranscript(
  database: DatabaseSync,
  project: Project,
  sourceTurns: SourceTurn[],
  utteranceUnits: UtteranceUnit[],
): void {
  const insertProject = database.prepare(`
    INSERT INTO projects
      (id, name, source_format, raw_text, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const insertSourceTurn = database.prepare(`
    INSERT INTO source_turns
      (id, project_id, source_turn_number, source_line_number, speaker,
       speaker_display, original_text, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertUnit = database.prepare(`
    INSERT INTO utterance_units
      (id, project_id, source_turn_id, utterance_id, source_turn_number,
       source_segment_number, speaker, text, is_active, ai_structural_role,
       final_structural_role, review_status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertStructureSettings = database.prepare(`
    INSERT INTO project_structure_settings
      (project_id, selected_rule_version_id, updated_at)
    VALUES (?, 'local_rules_v1', ?)
  `);

  database.exec("BEGIN IMMEDIATE;");
  try {
    insertProject.run(
      project.id, project.name, project.sourceFormat, project.rawText,
      project.status, project.createdAt, project.updatedAt,
    );
    insertStructureSettings.run(project.id, project.createdAt);
    for (const turn of sourceTurns) {
      insertSourceTurn.run(
        turn.id, turn.projectId, turn.sourceTurnNumber, turn.sourceLineNumber,
        turn.speaker, turn.speakerDisplay, turn.originalText, turn.createdAt,
      );
    }
    for (const unit of utteranceUnits) {
      insertUnit.run(
        unit.id, unit.projectId, unit.sourceTurnId, unit.utteranceId,
        unit.sourceTurnNumber, unit.sourceSegmentNumber, unit.speaker,
        unit.text, unit.active ? 1 : 0, unit.aiStructuralRole,
        unit.finalStructuralRole, unit.reviewStatus, unit.createdAt, unit.updatedAt,
      );
    }
    database.exec("COMMIT;");
  } catch (error) {
    database.exec("ROLLBACK;");
    throw error;
  }
}

export function getProjectStructure(
  database: DatabaseSync,
  projectId: string,
): ProjectStructure | null {
  const projectRow = database
    .prepare("SELECT * FROM projects WHERE id = ?")
    .get(projectId) as Record<string, unknown> | undefined;
  if (!projectRow) return null;

  const sourceTurns = database.prepare(`
    SELECT * FROM source_turns WHERE project_id = ? ORDER BY source_turn_number
  `).all(projectId) as Array<Record<string, unknown>>;
  const utteranceUnits = database.prepare(`
    SELECT * FROM utterance_units
    WHERE project_id = ? AND is_active = 1
    ORDER BY source_turn_number, source_segment_number
  `).all(projectId) as Array<Record<string, unknown>>;
  const relations = database.prepare(`
    SELECT * FROM discourse_relations
    WHERE project_id = ? AND is_active = 1
    ORDER BY created_at, id
  `).all(projectId) as Array<Record<string, unknown>>;

  return {
    project: mapProject(projectRow),
    sourceTurns: sourceTurns.map(mapSourceTurn),
    utteranceUnits: utteranceUnits.map(mapUtteranceUnit),
    relations: relations.map(mapRelation),
  };
}

export function saveProjectStructureRoles(
  database: DatabaseSync,
  projectId: string,
  units: StructureUnitUpdate[],
  updatedAt: string,
): StructureRoleSaveResult {
  const current = getProjectStructure(database, projectId);
  if (!current) throw new Error("项目不存在。");
  const updates = new Map(units.map((unit) => [unit.id, unit]));
  if (updates.size !== current.utteranceUnits.length || units.length !== updates.size) {
    throw new Error("保存角色时必须包含全部活动话语单元且不能重复。");
  }
  const proposedUnits = current.utteranceUnits.map((unit) => {
    const update = updates.get(unit.id);
    if (!update) throw new Error(`缺少话语单元：${unit.id}`);
    return { ...unit, ...update, updatedAt };
  });
  const proposedById = new Map(proposedUnits.map((unit) => [unit.id, unit]));
  const invalidatedRelations = current.relations.filter((relation) => {
    const source = proposedById.get(relation.sourceUtteranceUnitId);
    const target = proposedById.get(relation.targetUtteranceUnitId);
    if (source && target && (source.finalStructuralRole === null || target.finalStructuralRole === null)) {
      return false;
    }
    return !(
      (relation.relationType === "responds_to" &&
        source?.finalStructuralRole === "response" && target?.finalStructuralRole === "question") ||
      (relation.relationType === "feedback_on" &&
        source?.finalStructuralRole === "feedback" && target?.finalStructuralRole === "response")
    );
  });

  database.exec("BEGIN IMMEDIATE;");
  try {
    const updateUnit = database.prepare(`
      UPDATE utterance_units
      SET final_structural_role = ?, review_status = ?, updated_at = ?
      WHERE id = ? AND project_id = ? AND is_active = 1
    `);
    for (const unit of proposedUnits) {
      updateUnit.run(unit.finalStructuralRole, unit.reviewStatus, updatedAt, unit.id, projectId);
    }
    const deactivateRelation = database.prepare(`
      UPDATE discourse_relations SET is_active = 0, updated_at = ?
      WHERE id = ? AND project_id = ? AND is_active = 1
    `);
    for (const relation of invalidatedRelations) {
      deactivateRelation.run(updatedAt, relation.id, projectId);
    }
    database.prepare(`
      UPDATE discourse_relations SET review_status = 'needs_review', updated_at = ?
      WHERE project_id = ? AND is_active = 1 AND review_status = 'human_confirmed'
    `).run(updatedAt, projectId);
    database.prepare(`
      UPDATE code_assignments
      SET review_status = 'needs_review', updated_at = ?
      WHERE project_id = ? AND review_status = 'human_confirmed'
    `).run(updatedAt, projectId);
    database.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").run(updatedAt, projectId);
    database.prepare(`
      INSERT INTO audit_events
        (id, project_id, entity_type, entity_id, action, before_json, after_json, created_at)
      VALUES (?, ?, 'project', ?, 'update', ?, ?, ?)
    `).run(
      randomUUID(), projectId, `${projectId}:roles`,
      JSON.stringify({ units: current.utteranceUnits, relations: current.relations }),
      JSON.stringify({ units: proposedUnits, invalidatedRelationIds: invalidatedRelations.map((relation) => relation.id) }),
      updatedAt,
    );
    database.exec("COMMIT;");
  } catch (error) {
    database.exec("ROLLBACK;");
    throw error;
  }
  return { invalidatedRelationCount: invalidatedRelations.length };
}

export function saveProjectStructure(
  database: DatabaseSync,
  projectId: string,
  input: StructureSaveInput,
): void {
  const current = getProjectStructure(database, projectId);
  if (!current) throw new Error("项目不存在。");

  const updates = new Map(input.units.map((unit) => [unit.id, unit]));
  if (updates.size !== current.utteranceUnits.length) {
    throw new Error("保存内容必须包含项目中的全部活动话语单元。");
  }
  const proposedUnits = current.utteranceUnits.map((unit) => {
    const update = updates.get(unit.id);
    if (!update) throw new Error(`缺少话语单元：${unit.id}`);
    return {
      ...unit,
      finalStructuralRole: update.finalStructuralRole,
      reviewStatus: update.reviewStatus,
      updatedAt: input.updatedAt,
    };
  });
  const proposedRelations = input.relations.map((relation) => ({
    ...relation,
    projectId,
    active: true,
    updatedAt: input.updatedAt,
  }));
  const issues = validateProjectGraph({
    sourceTurns: current.sourceTurns,
    utteranceUnits: proposedUnits,
    relations: proposedRelations,
    codingSchemes: [],
    codeAssignments: [],
  });
  if (issues.length > 0) {
    throw new Error(issues.map((issue) => issue.message).join("；"));
  }

  const existingRelationIds = new Set(
    (database.prepare(
      "SELECT id FROM discourse_relations WHERE project_id = ?",
    ).all(projectId) as Array<{ id: string }>).map((row) => row.id),
  );
  const submittedRelationIds = new Set<string>();
  const updateUnit = database.prepare(`
    UPDATE utterance_units
    SET final_structural_role = ?, review_status = ?, updated_at = ?
    WHERE id = ? AND project_id = ? AND is_active = 1
  `);
  const upsertRelation = database.prepare(`
    INSERT INTO discourse_relations
      (id, project_id, source_utterance_unit_id, target_utterance_unit_id,
       relation_type, is_active, ai_suggested, review_status, run_id,
       created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      source_utterance_unit_id = excluded.source_utterance_unit_id,
      target_utterance_unit_id = excluded.target_utterance_unit_id,
      relation_type = excluded.relation_type,
      is_active = 1,
      ai_suggested = excluded.ai_suggested,
      review_status = excluded.review_status,
      run_id = excluded.run_id,
      updated_at = excluded.updated_at
  `);
  const deactivateRelation = database.prepare(`
    UPDATE discourse_relations
    SET is_active = 0, updated_at = ?
    WHERE id = ? AND project_id = ? AND is_active = 1
  `);
  const findMatchingRelation = database.prepare(`
    SELECT id, created_at
    FROM discourse_relations
    WHERE project_id = ?
      AND source_utterance_unit_id = ?
      AND target_utterance_unit_id = ?
      AND relation_type = ?
  `);
  const insertAudit = database.prepare(`
    INSERT INTO audit_events
      (id, project_id, entity_type, entity_id, action,
       before_json, after_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  database.exec("BEGIN IMMEDIATE;");
  try {
    for (const unit of proposedUnits) {
      updateUnit.run(
        unit.finalStructuralRole, unit.reviewStatus, input.updatedAt,
        unit.id, projectId,
      );
    }
    for (const relation of proposedRelations) {
      const matching = findMatchingRelation.get(
        projectId,
        relation.sourceUtteranceUnitId,
        relation.targetUtteranceUnitId,
        relation.relationType,
      ) as { id: string; created_at: string } | undefined;
      const persistedId = matching?.id ?? relation.id;
      submittedRelationIds.add(persistedId);
      upsertRelation.run(
        persistedId, projectId, relation.sourceUtteranceUnitId,
        relation.targetUtteranceUnitId, relation.relationType,
        relation.aiSuggested ? 1 : 0, relation.reviewStatus, relation.runId,
        matching?.created_at ?? relation.createdAt, relation.updatedAt,
      );
    }
    for (const relationId of existingRelationIds) {
      if (!submittedRelationIds.has(relationId)) {
        deactivateRelation.run(input.updatedAt, relationId, projectId);
      }
    }
    database.prepare(`
      UPDATE code_assignments
      SET review_status = 'needs_review', updated_at = ?
      WHERE project_id = ? AND review_status = 'human_confirmed'
    `).run(input.updatedAt, projectId);
    database.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").run(
      input.updatedAt, projectId,
    );
    insertAudit.run(
      randomUUID(), projectId, "relation", `${projectId}:structure`, "update",
      JSON.stringify({ units: current.utteranceUnits, relations: current.relations }),
      JSON.stringify({ units: proposedUnits, relations: proposedRelations }),
      input.updatedAt,
    );
    database.exec("COMMIT;");
  } catch (error) {
    database.exec("ROLLBACK;");
    throw error;
  }
}

export function replaceSourceTurnUnits(
  database: DatabaseSync,
  projectId: string,
  sourceTurnId: string,
  units: UtteranceUnit[],
  action: "split" | "merge",
  updatedAt: string,
): void {
  const current = getProjectStructure(database, projectId);
  if (!current) throw new Error("项目不存在。");
  const sourceTurn = current.sourceTurns.find((turn) => turn.id === sourceTurnId);
  if (!sourceTurn) throw new Error("来源话轮不存在。");
  const beforeUnits = current.utteranceUnits.filter(
    (unit) => unit.sourceTurnId === sourceTurnId,
  );
  if (units.some((unit) => unit.sourceTurnId !== sourceTurnId)) {
    throw new Error("替换单元必须属于同一来源话轮。");
  }
  if (units.map((unit) => unit.text).join("") !== sourceTurn.originalText) {
    throw new Error("替换单元无法完整还原来源话轮。");
  }

  const deactivateUnit = database.prepare(`
    UPDATE utterance_units
    SET is_active = 0, source_segment_number = 1000000000 + rowid, updated_at = ?
    WHERE project_id = ? AND source_turn_id = ? AND is_active = 1
  `);
  const upsertUnit = database.prepare(`
    INSERT INTO utterance_units
      (id, project_id, source_turn_id, utterance_id, source_turn_number,
       source_segment_number, speaker, text, is_active, ai_structural_role,
       final_structural_role, review_status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      source_segment_number = excluded.source_segment_number,
      speaker = excluded.speaker,
      text = excluded.text,
      is_active = 1,
      ai_structural_role = excluded.ai_structural_role,
      final_structural_role = excluded.final_structural_role,
      review_status = excluded.review_status,
      updated_at = excluded.updated_at
  `);
  const insertAudit = database.prepare(`
    INSERT INTO audit_events
      (id, project_id, entity_type, entity_id, action,
       before_json, after_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  database.exec("BEGIN IMMEDIATE;");
  try {
    deactivateUnit.run(updatedAt, projectId, sourceTurnId);
    for (const unit of units) {
      upsertUnit.run(
        unit.id, unit.projectId, unit.sourceTurnId, unit.utteranceId,
        unit.sourceTurnNumber, unit.sourceSegmentNumber, unit.speaker,
        unit.text, unit.aiStructuralRole, unit.finalStructuralRole,
        unit.reviewStatus, unit.createdAt, unit.updatedAt,
      );
    }
    const oldUnitIds = beforeUnits.map((unit) => unit.id);
    for (const oldUnitId of oldUnitIds) {
      database.prepare(`
        UPDATE discourse_relations
        SET is_active = 0, updated_at = ?
        WHERE project_id = ? AND is_active = 1
          AND (source_utterance_unit_id = ? OR target_utterance_unit_id = ?)
      `).run(updatedAt, projectId, oldUnitId, oldUnitId);
      database.prepare(`
        UPDATE code_assignments
        SET review_status = 'needs_review', updated_at = ?
        WHERE project_id = ? AND coding_object_type = 'utterance'
          AND coding_object_id = ?
      `).run(updatedAt, projectId, oldUnitId);
    }
    database.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").run(
      updatedAt, projectId,
    );
    insertAudit.run(
      randomUUID(), projectId, "utterance_unit", sourceTurnId, action,
      JSON.stringify(beforeUnits), JSON.stringify(units), updatedAt,
    );
    database.exec("COMMIT;");
  } catch (error) {
    database.exec("ROLLBACK;");
    throw error;
  }
}

function mapStructureRuleVersion(row: Record<string, unknown>): StructureRuleVersion {
  return {
    id: String(row.id),
    name: String(row.name),
    version: String(row.version),
    status: row.status as StructureRuleVersion["status"],
    engineType: row.engine_type as StructureRuleVersion["engineType"],
    engineKey: String(row.engine_key),
    configurationJson: String(row.configuration_json),
    baseVersionId: row.base_version_id === null ? null : String(row.base_version_id),
    description: String(row.description),
    createdAt: String(row.created_at),
    publishedAt: row.published_at === null ? null : String(row.published_at),
  };
}

export function listStructureRuleVersions(
  database: DatabaseSync,
): StructureRuleVersion[] {
  const rows = database.prepare(`
    SELECT * FROM structure_rule_versions
    WHERE status IN ('published', 'candidate')
    ORDER BY CASE status WHEN 'published' THEN 0 ELSE 1 END, created_at DESC
  `).all() as Array<Record<string, unknown>>;
  return rows.map(mapStructureRuleVersion);
}

export function listAllStructureRuleVersions(
  database: DatabaseSync,
): StructureRuleVersion[] {
  const rows = database.prepare(`
    SELECT * FROM structure_rule_versions
    ORDER BY CASE status
      WHEN 'candidate' THEN 0
      WHEN 'published' THEN 1
      ELSE 2
    END, created_at DESC
  `).all() as Array<Record<string, unknown>>;
  return rows.map(mapStructureRuleVersion);
}

export function getStructureRuleVersion(
  database: DatabaseSync,
  ruleVersionId: string,
): StructureRuleVersion | null {
  const row = database.prepare(`
    SELECT * FROM structure_rule_versions WHERE id = ?
  `).get(ruleVersionId) as Record<string, unknown> | undefined;
  return row ? mapStructureRuleVersion(row) : null;
}

export function getProjectStructureSettings(
  database: DatabaseSync,
  projectId: string,
): ProjectStructureSettings | null {
  const row = database.prepare(`
    SELECT project_id, selected_rule_version_id, updated_at
    FROM project_structure_settings
    WHERE project_id = ?
  `).get(projectId) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    projectId: String(row.project_id),
    selectedRuleVersionId: String(row.selected_rule_version_id),
    updatedAt: String(row.updated_at),
  };
}

export function selectProjectStructureRuleVersion(
  database: DatabaseSync,
  projectId: string,
  ruleVersionId: string,
  updatedAt: string,
): ProjectStructureSettings {
  const ruleVersion = getStructureRuleVersion(database, ruleVersionId);
  if (!ruleVersion || ruleVersion.status === "archived") {
    throw new Error("所选结构规则版本不存在或已归档。");
  }
  const project = database.prepare("SELECT 1 FROM projects WHERE id = ?").get(projectId);
  if (!project) throw new Error("项目不存在。");
  database.prepare(`
    INSERT INTO project_structure_settings
      (project_id, selected_rule_version_id, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(project_id) DO UPDATE SET
      selected_rule_version_id = excluded.selected_rule_version_id,
      updated_at = excluded.updated_at
  `).run(projectId, ruleVersionId, updatedAt);
  return { projectId, selectedRuleVersionId: ruleVersionId, updatedAt };
}

export function getLatestStructureSuggestionRun(
  database: DatabaseSync,
  projectId: string,
): StructureSuggestionRun | null {
  const row = database.prepare(`
    SELECT id, raw_output, structure_rule_version_id, applied_at
    FROM run_records
    WHERE project_id = ? AND run_type = 'structure' AND status = 'succeeded'
      AND raw_output IS NOT NULL
    ORDER BY created_at DESC, id DESC
    LIMIT 1
  `).get(projectId) as {
    id: string;
    raw_output: string;
    structure_rule_version_id: string | null;
    applied_at: string | null;
  } | undefined;
  if (!row) return null;
  try {
    return {
      ...(JSON.parse(row.raw_output) as StructureSuggestion),
      runId: row.id,
      ruleVersionId: row.structure_rule_version_id ?? "local_rules_v1",
      appliedAt: row.applied_at,
    };
  } catch {
    return null;
  }
}

export function createStructureSuggestionPreview(
  database: DatabaseSync,
  projectId: string,
  ruleVersionId: string,
  suggestion: StructureSuggestion,
  createdAt: string,
): StructureSuggestionRun {
  const current = getProjectStructure(database, projectId);
  if (!current) throw new Error("项目不存在。");
  const ruleVersion = getStructureRuleVersion(database, ruleVersionId);
  if (!ruleVersion || ruleVersion.status === "archived") {
    throw new Error("所选结构规则版本不存在或已归档。");
  }
  const runId = `run_structure_${randomUUID()}`;
  database.prepare(`
    INSERT INTO run_records
      (id, project_id, run_type, status, model_provider, model_name,
       configuration_json, input_version, raw_output, error_message,
       started_at, completed_at, created_at, structure_rule_version_id, applied_at)
    VALUES (?, ?, 'structure', 'succeeded', 'local', ?, ?, ?, ?, NULL, ?, ?, ?, ?, NULL)
  `).run(
    runId,
    projectId,
    ruleVersion.engineKey,
    ruleVersion.configurationJson,
    current.project.updatedAt,
    JSON.stringify(suggestion),
    suggestion.generatedAt,
    createdAt,
    createdAt,
    ruleVersionId,
  );
  return {
    ...suggestion,
    runId,
    ruleVersionId,
    appliedAt: null,
  };
}

export function applyStructureSuggestionRun(
  database: DatabaseSync,
  projectId: string,
  runId: string,
  updatedAt: string,
): StructureSuggestionRun {
  const row = database.prepare(`
    SELECT raw_output, structure_rule_version_id, applied_at
    FROM run_records
    WHERE id = ? AND project_id = ? AND run_type = 'structure'
      AND status = 'succeeded' AND raw_output IS NOT NULL
  `).get(runId, projectId) as {
    raw_output: string;
    structure_rule_version_id: string | null;
    applied_at: string | null;
  } | undefined;
  if (!row) throw new Error("结构建议预览不存在。");
  if (row.applied_at) {
    const suggestion = JSON.parse(row.raw_output) as StructureSuggestion;
    return {
      ...suggestion,
      runId,
      ruleVersionId: row.structure_rule_version_id ?? "local_rules_v1",
      appliedAt: row.applied_at,
    };
  }
  const suggestion = JSON.parse(row.raw_output) as StructureSuggestion;
  return applyStructureSuggestion(database, projectId, suggestion, updatedAt, {
    existingRunId: runId,
    ruleVersionId: row.structure_rule_version_id ?? "local_rules_v1",
  });
}

export function applyStructureSuggestion(
  database: DatabaseSync,
  projectId: string,
  suggestion: StructureSuggestion,
  updatedAt: string,
  options: ApplyStructureSuggestionOptions = {},
): StructureSuggestionRun {
  const current = getProjectStructure(database, projectId);
  if (!current) throw new Error("项目不存在。");
  const sourceTurnIds = new Set(current.sourceTurns.map((turn) => turn.id));
  const suggestedUnitIds = new Set<string>();

  for (const unit of suggestion.utteranceUnits) {
    if (
      unit.projectId !== projectId ||
      !sourceTurnIds.has(unit.sourceTurnId) ||
      unit.aiStructuralRole === null ||
      suggestedUnitIds.has(unit.id)
    ) {
      throw new Error("结构建议包含无效或重复的话语单元。");
    }
    suggestedUnitIds.add(unit.id);
  }
  for (const turn of current.sourceTurns) {
    const units = suggestion.utteranceUnits
      .filter((unit) => unit.sourceTurnId === turn.id)
      .sort((left, right) => left.sourceSegmentNumber - right.sourceSegmentNumber);
    if (
      units.length === 0 ||
      units.some((unit, index) => unit.sourceSegmentNumber !== index + 1) ||
      units.map((unit) => unit.text).join("") !== turn.originalText
    ) {
      throw new Error(`来源话轮 ${turn.sourceTurnNumber} 的结构建议无法还原原文。`);
    }
  }
  for (const relation of suggestion.relations) {
    const source = suggestion.utteranceUnits.find(
      (unit) => unit.id === relation.sourceUtteranceUnitId,
    );
    const target = suggestion.utteranceUnits.find(
      (unit) => unit.id === relation.targetUtteranceUnitId,
    );
    const valid =
      relation.projectId === projectId &&
      ((relation.relationType === "responds_to" &&
        source?.aiStructuralRole === "response" &&
        target?.aiStructuralRole === "question") ||
        (relation.relationType === "feedback_on" &&
          source?.aiStructuralRole === "feedback" &&
          target?.aiStructuralRole === "response"));
    if (!valid) throw new Error("结构建议包含角色不匹配的话语关系。");
  }

  const ruleVersionId = options.ruleVersionId ?? "local_rules_v1";
  const ruleVersion = getStructureRuleVersion(database, ruleVersionId);
  if (!ruleVersion || ruleVersion.status === "archived") {
    throw new Error("所选结构规则版本不存在或已归档。");
  }
  const runId = options.existingRunId ?? `run_structure_${randomUUID()}`;
  const existingUnits = database.prepare(`
    SELECT id, text, final_structural_role, review_status, created_at
    FROM utterance_units
    WHERE project_id = ?
  `).all(projectId) as Array<{
    id: string;
    text: string;
    final_structural_role: StructuralRole | null;
    review_status: ReviewStatus;
    created_at: string;
  }>;
  const existingUnitsById = new Map(existingUnits.map((unit) => [unit.id, unit]));
  const activeHumanRelations = database.prepare(`
    SELECT * FROM discourse_relations
    WHERE project_id = ? AND is_active = 1 AND review_status = 'human_confirmed'
  `).all(projectId) as Array<Record<string, unknown>>;

  const deactivateUnits = database.prepare(`
    UPDATE utterance_units
    SET is_active = 0, source_segment_number = 1000000000 + rowid, updated_at = ?
    WHERE project_id = ? AND is_active = 1
  `);
  const upsertUnit = database.prepare(`
    INSERT INTO utterance_units
      (id, project_id, source_turn_id, utterance_id, source_turn_number,
       source_segment_number, speaker, text, is_active, ai_structural_role,
       final_structural_role, review_status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      source_turn_id = excluded.source_turn_id,
      utterance_id = excluded.utterance_id,
      source_turn_number = excluded.source_turn_number,
      source_segment_number = excluded.source_segment_number,
      speaker = excluded.speaker,
      text = excluded.text,
      is_active = 1,
      ai_structural_role = excluded.ai_structural_role,
      final_structural_role = excluded.final_structural_role,
      review_status = excluded.review_status,
      updated_at = excluded.updated_at
  `);
  const deactivateRelations = database.prepare(`
    UPDATE discourse_relations
    SET is_active = 0, updated_at = ?
    WHERE project_id = ? AND is_active = 1
  `);
  const findMatchingRelation = database.prepare(`
    SELECT id, review_status, created_at
    FROM discourse_relations
    WHERE project_id = ?
      AND source_utterance_unit_id = ?
      AND target_utterance_unit_id = ?
      AND relation_type = ?
  `);
  const upsertRelation = database.prepare(`
    INSERT INTO discourse_relations
      (id, project_id, source_utterance_unit_id, target_utterance_unit_id,
       relation_type, is_active, ai_suggested, review_status, run_id,
       created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      source_utterance_unit_id = excluded.source_utterance_unit_id,
      target_utterance_unit_id = excluded.target_utterance_unit_id,
      relation_type = excluded.relation_type,
      is_active = 1,
      ai_suggested = 1,
      review_status = excluded.review_status,
      run_id = excluded.run_id,
      updated_at = excluded.updated_at
  `);
  const insertAudit = database.prepare(`
    INSERT INTO audit_events
      (id, project_id, entity_type, entity_id, action,
       before_json, after_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  database.exec("BEGIN IMMEDIATE;");
  try {
    if (!options.existingRunId) {
      database.prepare(`
        INSERT INTO run_records
          (id, project_id, run_type, status, model_provider, model_name,
           configuration_json, input_version, raw_output, error_message,
           started_at, completed_at, created_at, structure_rule_version_id, applied_at)
        VALUES (?, ?, 'structure', 'succeeded', 'local', ?, ?, ?, ?, NULL, ?, ?, ?, ?, NULL)
      `).run(
        runId,
        projectId,
        ruleVersion.engineKey,
        ruleVersion.configurationJson,
        current.project.updatedAt,
        JSON.stringify(suggestion),
        suggestion.generatedAt,
        updatedAt,
        updatedAt,
        ruleVersionId,
      );
    }

    deactivateUnits.run(updatedAt, projectId);
    for (const unit of suggestion.utteranceUnits) {
      const existing = existingUnitsById.get(unit.id);
      const canPreserveHumanResult = existing?.text === unit.text;
      const finalRole = canPreserveHumanResult
        ? existing.final_structural_role
        : null;
      const reviewStatus = finalRole === null
        ? "unreviewed"
        : existing?.review_status ?? "needs_review";
      upsertUnit.run(
        unit.id,
        projectId,
        unit.sourceTurnId,
        unit.utteranceId,
        unit.sourceTurnNumber,
        unit.sourceSegmentNumber,
        unit.speaker,
        unit.text,
        unit.aiStructuralRole,
        finalRole,
        reviewStatus,
        existing?.created_at ?? unit.createdAt,
        updatedAt,
      );
    }

    deactivateRelations.run(updatedAt, projectId);
    const suggestedRelationKeys = new Set<string>();
    for (const relation of suggestion.relations) {
      const key = `${relation.sourceUtteranceUnitId}:${relation.relationType}:${relation.targetUtteranceUnitId}`;
      suggestedRelationKeys.add(key);
      const matching = findMatchingRelation.get(
        projectId,
        relation.sourceUtteranceUnitId,
        relation.targetUtteranceUnitId,
        relation.relationType,
      ) as { id: string; review_status: ReviewStatus; created_at: string } | undefined;
      upsertRelation.run(
        matching?.id ?? `relation_${randomUUID()}`,
        projectId,
        relation.sourceUtteranceUnitId,
        relation.targetUtteranceUnitId,
        relation.relationType,
        matching?.review_status === "human_confirmed" ? "human_confirmed" : "unreviewed",
        runId,
        matching?.created_at ?? updatedAt,
        updatedAt,
      );
    }
    for (const relation of activeHumanRelations) {
      const sourceId = String(relation.source_utterance_unit_id);
      const targetId = String(relation.target_utterance_unit_id);
      const key = `${sourceId}:${String(relation.relation_type)}:${targetId}`;
      if (
        suggestedUnitIds.has(sourceId) &&
        suggestedUnitIds.has(targetId) &&
        !suggestedRelationKeys.has(key)
      ) {
        database.prepare(`
          UPDATE discourse_relations SET is_active = 1, updated_at = ? WHERE id = ?
        `).run(updatedAt, String(relation.id));
      }
    }

    database.prepare(`
      UPDATE code_assignments
      SET review_status = 'needs_review', updated_at = ?
      WHERE project_id = ? AND review_status = 'human_confirmed'
    `).run(updatedAt, projectId);
    database.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").run(
      updatedAt,
      projectId,
    );
    database.prepare("UPDATE run_records SET applied_at = ? WHERE id = ?").run(
      updatedAt,
      runId,
    );
    insertAudit.run(
      randomUUID(),
      projectId,
      "project",
      projectId,
      "update",
      JSON.stringify({ units: current.utteranceUnits, relations: current.relations }),
      JSON.stringify({
        runId,
        engineVersion: suggestion.engineVersion,
        units: suggestion.utteranceUnits,
        relations: suggestion.relations,
      }),
      updatedAt,
    );
    database.exec("COMMIT;");
  } catch (error) {
    database.exec("ROLLBACK;");
    throw error;
  }

  return {
    ...suggestion,
    runId,
    ruleVersionId,
    appliedAt: updatedAt,
  };
}
