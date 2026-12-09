import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import type {
  BuiltInCodingRunResult,
  CodingApplicability,
  DynamicCodingRunResult,
  ReviewStatus,
  StructuralRole,
} from "@classtalk-lens/domain";

import { getCodingFrameworkBundle } from "./framework-repositories";
import {
  getActiveModelAdapterProfile,
  type ModelAdapterProfile,
} from "./model-adapter-repositories";
import { getProjectStructure } from "./repositories";

export interface CodingLabelOption {
  code: string;
  name: string;
}

export interface CodingDimensionOption {
  id: string;
  code: string;
  name: string;
  schemeId: string;
  schemeName: string;
  schemeVersion: string;
  origin: "built_in" | "custom";
  allowUncertain: boolean;
  labels: CodingLabelOption[];
}

export interface ProjectCodingSchemeOption {
  id: string;
  name: string;
  version: string;
  origin: "built_in" | "custom";
  selected: boolean;
  locked: boolean;
  dimensionCount: number;
  labelCount: number;
}

export interface ProjectCodingRunResult {
  engineVersion: string;
  suggestions: Array<{
    schemeId: string;
    schemeVersion: string;
    dimensionId: string;
    dimensionCode: string;
    codingObjectId: string;
    applicability: CodingApplicability | null;
    labelCode: string | null;
    rationale: string;
    contextText: string | null;
  }>;
  stats: {
    eligibleUnitCount: number;
    applicableCount: number;
    skippedOtherCount: number;
    selectedCustomSchemeCount: number;
    customHumanOnlyCount: number;
  };
}

export interface CodingReviewItem {
  id: string;
  unitId: string;
  utteranceId: string;
  sourceTurnNumber: number;
  speaker: string;
  text: string;
  structuralRole: StructuralRole;
  dimensionId: string;
  dimensionCode: string;
  dimensionName: string;
  schemeId: string;
  schemeName: string;
  schemeVersion: string;
  aiApplicability: CodingApplicability | null;
  aiLabels: CodingLabelOption[];
  aiRationale: string | null;
  finalApplicability: CodingApplicability | null;
  finalLabels: CodingLabelOption[];
  reviewStatus: ReviewStatus;
  contextText: string | null;
  contextRelationType: "responds_to" | "feedback_on" | null;
  updatedAt: string;
}

export interface ProjectCodingWorkspace {
  project: { id: string; name: string };
  codingAdapter: ModelAdapterProfile;
  structureReady: boolean;
  unfinishedStructureCount: number;
  schemeOptions: ProjectCodingSchemeOption[];
  dimensions: CodingDimensionOption[];
  items: CodingReviewItem[];
  latestRun: {
    id: string;
    engineVersion: string;
    provider: string;
    adapterProfileId: string | null;
    promptVersion: string | null;
    completedAt: string;
    stats: ProjectCodingRunResult["stats"];
  } | null;
}

export interface CodingReviewUpdate {
  assignmentId: string;
  finalApplicability: CodingApplicability;
  finalLabelCode: string | null;
}

export function listProjectCodingSchemeOptions(
  database: DatabaseSync,
  projectId: string,
): ProjectCodingSchemeOption[] {
  return database.prepare(`
    SELECT scheme.id, scheme.name, scheme.version, scheme.origin,
           COUNT(DISTINCT dimension.id) AS dimension_count,
           COUNT(DISTINCT label.id) AS label_count,
           CASE WHEN scheme.origin = 'built_in' OR selection.scheme_id IS NOT NULL
             THEN 1 ELSE 0 END AS selected
    FROM coding_schemes scheme
    LEFT JOIN scheme_dimensions dimension ON dimension.scheme_id = scheme.id
    LEFT JOIN label_definitions label ON label.dimension_id = dimension.id
    LEFT JOIN project_coding_schemes selection
      ON selection.project_id = ? AND selection.scheme_id = scheme.id
       AND selection.scheme_version = scheme.version
    WHERE scheme.status = 'published'
    GROUP BY scheme.id
    ORDER BY CASE scheme.origin WHEN 'built_in' THEN 0 ELSE 1 END, scheme.name
  `).all(projectId).map((row) => {
    const record = row as Record<string, unknown>;
    return {
      id: String(record.id),
      name: String(record.name),
      version: String(record.version),
      origin: record.origin as "built_in" | "custom",
      selected: Number(record.selected) === 1,
      locked: record.origin === "built_in",
      dimensionCount: Number(record.dimension_count),
      labelCount: Number(record.label_count),
    };
  });
}

function listDimensions(database: DatabaseSync, projectId: string): CodingDimensionOption[] {
  const dimensions = database.prepare(`
    SELECT dimension.id, dimension.code, dimension.name, dimension.missing_value_policy_json,
           scheme.id AS scheme_id, scheme.name AS scheme_name,
           scheme.version AS scheme_version, scheme.origin
    FROM scheme_dimensions dimension
    JOIN coding_schemes scheme ON scheme.id = dimension.scheme_id
    LEFT JOIN project_coding_schemes selection
      ON selection.project_id = ? AND selection.scheme_id = scheme.id
       AND selection.scheme_version = scheme.version
    WHERE scheme.status = 'published'
      AND (scheme.origin = 'built_in' OR selection.scheme_id IS NOT NULL)
    ORDER BY CASE scheme.origin WHEN 'built_in' THEN 0 ELSE 1 END,
             scheme.name, dimension.display_order, dimension.code
  `).all(projectId) as Array<{
    id: string; code: string; name: string; scheme_id: string;
    scheme_name: string; scheme_version: string; origin: "built_in" | "custom";
    missing_value_policy_json: string;
  }>;
  const labels = database.prepare(`
    SELECT dimension_id, code, display_name
    FROM label_definitions
    ORDER BY dimension_id, display_order
  `).all() as Array<{ dimension_id: string; code: string; display_name: string }>;
  return dimensions.map((dimension) => ({
    id: dimension.id,
    code: dimension.code,
    name: dimension.name,
    schemeId: dimension.scheme_id,
    schemeName: dimension.scheme_name,
    schemeVersion: dimension.scheme_version,
    origin: dimension.origin,
    allowUncertain: Boolean((JSON.parse(dimension.missing_value_policy_json) as { allowUncertain?: boolean }).allowUncertain),
    labels: labels
      .filter((label) => label.dimension_id === dimension.id)
      .map((label) => ({ code: label.code, name: label.display_name })),
  }));
}

export function getProjectCodingWorkspace(
  database: DatabaseSync,
  projectId: string,
): ProjectCodingWorkspace | null {
  const structure = getProjectStructure(database, projectId);
  if (!structure) return null;
  const dimensions = listDimensions(database, projectId);
  const dimensionById = new Map(dimensions.map((dimension) => [dimension.id, dimension]));
  const rows = database.prepare(`
    SELECT assignment.id, assignment.coding_object_id, assignment.dimension_id,
           assignment.ai_applicability, assignment.ai_rationale,
           assignment.final_applicability, assignment.review_status,
           assignment.updated_at,
           unit.utterance_id, unit.source_turn_number, unit.speaker, unit.text,
           unit.final_structural_role,
           dimension.code AS dimension_code, dimension.name AS dimension_name,
           scheme.id AS scheme_id, scheme.name AS scheme_name,
           assignment.scheme_version
    FROM code_assignments assignment
    JOIN utterance_units unit
      ON unit.id = assignment.coding_object_id AND unit.is_active = 1
    JOIN scheme_dimensions dimension ON dimension.id = assignment.dimension_id
    JOIN coding_schemes scheme ON scheme.id = assignment.scheme_id
    LEFT JOIN project_coding_schemes selection
      ON selection.project_id = assignment.project_id
       AND selection.scheme_id = assignment.scheme_id
       AND selection.scheme_version = assignment.scheme_version
    WHERE assignment.project_id = ? AND assignment.coding_object_type = 'utterance'
      AND (scheme.origin = 'built_in' OR selection.scheme_id IS NOT NULL)
    ORDER BY unit.source_turn_number, unit.source_segment_number, dimension.display_order
  `).all(projectId) as Array<Record<string, unknown>>;
  const labelRows = database.prepare(`
    SELECT assignment_label.assignment_id, assignment_label.stage,
           label.code, label.display_name
    FROM code_assignment_labels assignment_label
    JOIN label_definitions label ON label.id = assignment_label.label_id
    JOIN code_assignments assignment ON assignment.id = assignment_label.assignment_id
    WHERE assignment.project_id = ?
    ORDER BY assignment_label.assignment_id, assignment_label.stage,
             assignment_label.display_order
  `).all(projectId) as Array<{
    assignment_id: string;
    stage: "ai" | "final";
    code: string;
    display_name: string;
  }>;
  const unitsById = new Map(structure.utteranceUnits.map((unit) => [unit.id, unit]));
  const contextByUnit = new Map<string, {
    text: string;
    relationType: "responds_to" | "feedback_on";
  }>();
  for (const relation of structure.relations) {
    const target = unitsById.get(relation.targetUtteranceUnitId);
    if (target) {
      contextByUnit.set(relation.sourceUtteranceUnitId, {
        text: target.text,
        relationType: relation.relationType,
      });
    }
  }
  const items = rows.map((row): CodingReviewItem => {
    const assignmentId = String(row.id);
    const dimensionId = String(row.dimension_id);
    if (!dimensionById.has(dimensionId)) {
      throw new Error(`编码结果引用了不存在的维度：${dimensionId}`);
    }
    const labelsForStage = (stage: "ai" | "final") => labelRows
      .filter((label) => label.assignment_id === assignmentId && label.stage === stage)
      .map((label) => ({ code: label.code, name: label.display_name }));
    return {
      id: assignmentId,
      unitId: String(row.coding_object_id),
      utteranceId: String(row.utterance_id),
      sourceTurnNumber: Number(row.source_turn_number),
      speaker: String(row.speaker),
      text: String(row.text),
      structuralRole: row.final_structural_role as StructuralRole,
      dimensionId,
      dimensionCode: String(row.dimension_code),
      dimensionName: String(row.dimension_name),
      schemeId: String(row.scheme_id),
      schemeName: String(row.scheme_name),
      schemeVersion: String(row.scheme_version),
      aiApplicability: row.ai_applicability as CodingApplicability | null,
      aiLabels: labelsForStage("ai"),
      aiRationale: row.ai_rationale === null ? null : String(row.ai_rationale),
      finalApplicability: row.final_applicability as CodingApplicability | null,
      finalLabels: labelsForStage("final"),
      reviewStatus: row.review_status as ReviewStatus,
      contextText: contextByUnit.get(String(row.coding_object_id))?.text ?? null,
      contextRelationType:
        contextByUnit.get(String(row.coding_object_id))?.relationType ?? null,
      updatedAt: String(row.updated_at),
    };
  });
  const latestRunRow = database.prepare(`
    SELECT id, model_provider, model_name, configuration_json, raw_output, completed_at
    FROM run_records
    WHERE project_id = ? AND run_type = 'coding' AND status = 'succeeded'
    ORDER BY completed_at DESC, rowid DESC
    LIMIT 1
  `).get(projectId) as {
    id: string;
    model_provider: string | null;
    model_name: string | null;
    configuration_json: string;
    raw_output: string | null;
    completed_at: string;
  } | undefined;
  let latestRun: ProjectCodingWorkspace["latestRun"] = null;
  if (latestRunRow?.raw_output) {
    const output = JSON.parse(latestRunRow.raw_output) as ProjectCodingRunResult;
    const configuration = JSON.parse(latestRunRow.configuration_json) as Record<string, unknown>;
    latestRun = {
      id: latestRunRow.id,
      engineVersion: output.engineVersion,
      provider: latestRunRow.model_provider ?? "unknown",
      adapterProfileId: typeof configuration.adapterProfileId === "string"
        ? configuration.adapterProfileId
        : null,
      promptVersion: typeof configuration.promptVersion === "string"
        ? configuration.promptVersion
        : null,
      completedAt: latestRunRow.completed_at,
      stats: output.stats,
    };
  }
  const unfinishedStructureCount = structure.utteranceUnits.filter(
    (unit) => unit.finalStructuralRole === null,
  ).length;
  return {
    project: { id: structure.project.id, name: structure.project.name },
    codingAdapter: getActiveModelAdapterProfile(database, "coding"),
    structureReady: unfinishedStructureCount === 0,
    unfinishedStructureCount,
    schemeOptions: listProjectCodingSchemeOptions(database, projectId),
    dimensions,
    items,
    latestRun,
  };
}

export interface CodingRunExecutionMetadata {
  adapterProfileId: string;
  provider: string;
  modelName: string;
  promptVersion: string | null;
  configuration?: Record<string, unknown>;
}

export function saveProjectCodingRun(
  database: DatabaseSync,
  projectId: string,
  result: ProjectCodingRunResult,
  createdAt: string,
  execution: CodingRunExecutionMetadata = {
    adapterProfileId: "local_coding_rules_v1",
    provider: "local",
    modelName: "local_coding_rules_v1",
    promptVersion: null,
  },
): ProjectCodingWorkspace {
  const structure = getProjectStructure(database, projectId);
  if (!structure) throw new Error("项目不存在。");
  const runId = `run_coding_${randomUUID()}`;
  const findAssignment = database.prepare(`
    SELECT id, final_applicability, review_status, created_at
    FROM code_assignments
    WHERE coding_object_type = 'utterance' AND coding_object_id = ?
      AND dimension_id = ? AND scheme_version = ?
  `);
  const upsertAssignment = database.prepare(`
    INSERT INTO code_assignments
      (id, project_id, scheme_id, scheme_version, dimension_id,
       coding_object_type, coding_object_id, ai_applicability, ai_rationale,
       final_applicability, review_status, run_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'utterance', ?, ?, ?, NULL, 'unreviewed', ?, ?, ?)
    ON CONFLICT(coding_object_type, coding_object_id, dimension_id, scheme_version)
    DO UPDATE SET
      ai_applicability = excluded.ai_applicability,
      ai_rationale = excluded.ai_rationale,
      review_status = CASE
        WHEN code_assignments.final_applicability IS NULL THEN 'unreviewed'
        ELSE code_assignments.review_status
      END,
      run_id = excluded.run_id,
      updated_at = excluded.updated_at
  `);
  const deleteAiLabels = database.prepare(`
    DELETE FROM code_assignment_labels WHERE assignment_id = ? AND stage = 'ai'
  `);
  const insertLabel = database.prepare(`
    INSERT INTO code_assignment_labels
      (assignment_id, stage, label_id, display_order)
    VALUES (?, ?, ?, 1)
  `);

  database.exec("BEGIN IMMEDIATE;");
  try {
    database.prepare(`
      INSERT INTO run_records
        (id, project_id, run_type, status, model_provider, model_name,
         configuration_json, input_version, raw_output, error_message,
         started_at, completed_at, created_at)
      VALUES (?, ?, 'coding', 'succeeded', ?, ?, ?, ?, ?, NULL, ?, ?, ?)
    `).run(
      runId,
      projectId,
      execution.provider,
      execution.modelName,
      JSON.stringify({
        outputLevel: "primary_only",
        schemeCount: new Set(result.suggestions.map((item) => item.schemeId)).size,
        adapterProfileId: execution.adapterProfileId,
        promptVersion: execution.promptVersion,
        ...execution.configuration,
      }),
      `structure:${structure.project.updatedAt}`,
      JSON.stringify(result),
      createdAt,
      createdAt,
      createdAt,
    );
    for (const suggestion of result.suggestions) {
      const existing = findAssignment.get(
        suggestion.codingObjectId,
        suggestion.dimensionId,
        suggestion.schemeVersion,
      ) as {
        id: string;
        final_applicability: string | null;
        review_status: string;
        created_at: string;
      } | undefined;
      const assignmentId = existing?.id ?? `code_assignment_${randomUUID()}`;
      upsertAssignment.run(
        assignmentId,
        projectId,
        suggestion.schemeId,
        suggestion.schemeVersion,
        suggestion.dimensionId,
        suggestion.codingObjectId,
        suggestion.applicability,
        suggestion.rationale,
        runId,
        existing?.created_at ?? createdAt,
        createdAt,
      );
      deleteAiLabels.run(assignmentId);
      if (suggestion.applicability === "applicable" && suggestion.labelCode) {
        insertLabel.run(
          assignmentId,
          "ai",
          `${suggestion.dimensionId}:${suggestion.labelCode}`,
        );
      }
    }
    database.exec("COMMIT;");
  } catch (error) {
    database.exec("ROLLBACK;");
    throw error;
  }
  return getProjectCodingWorkspace(database, projectId)!;
}

export function saveBuiltInCodingRun(
  database: DatabaseSync,
  projectId: string,
  result: BuiltInCodingRunResult,
  createdAt: string,
): ProjectCodingWorkspace {
  return saveProjectCodingRun(database, projectId, {
    ...result,
    suggestions: result.suggestions,
    stats: {
      ...result.stats,
      selectedCustomSchemeCount: 0,
      customHumanOnlyCount: 0,
    },
  }, createdAt);
}

export function getSelectedCustomCodingFrameworks(
  database: DatabaseSync,
  projectId: string,
) {
  const rows = database.prepare(`
    SELECT selection.scheme_id
    FROM project_coding_schemes selection
    JOIN coding_schemes scheme ON scheme.id = selection.scheme_id
      AND scheme.version = selection.scheme_version
    WHERE selection.project_id = ? AND scheme.origin = 'custom'
      AND scheme.status = 'published'
    ORDER BY scheme.name
  `).all(projectId) as Array<{ scheme_id: string }>;
  return rows.map((row) => getCodingFrameworkBundle(database, row.scheme_id)).filter(
    (bundle): bundle is NonNullable<typeof bundle> => bundle !== null,
  );
}

export function getProjectSelectedCodingFrameworks(
  database: DatabaseSync,
  projectId: string,
) {
  return listProjectCodingSchemeOptions(database, projectId)
    .filter((scheme) => scheme.selected)
    .map((scheme) => getCodingFrameworkBundle(database, scheme.id))
    .filter((bundle): bundle is NonNullable<typeof bundle> => bundle !== null);
}

export function setProjectCustomCodingSchemes(
  database: DatabaseSync,
  projectId: string,
  schemeIds: string[],
  selectedAt: string,
): ProjectCodingWorkspace {
  if (!getProjectStructure(database, projectId)) throw new Error("项目不存在。");
  const uniqueIds = [...new Set(schemeIds)];
  const findScheme = database.prepare(`
    SELECT id, version FROM coding_schemes
    WHERE id = ? AND origin = 'custom' AND status = 'published'
  `);
  const schemes = uniqueIds.map((id) => {
    const scheme = findScheme.get(id) as { id: string; version: string } | undefined;
    if (!scheme) throw new Error("只能选择已发布的自定义编码框架。");
    return scheme;
  });
  const insert = database.prepare(`
    INSERT INTO project_coding_schemes
      (project_id, scheme_id, scheme_version, selected_at)
    VALUES (?, ?, ?, ?)
  `);
  database.exec("BEGIN IMMEDIATE;");
  try {
    database.prepare("DELETE FROM project_coding_schemes WHERE project_id = ?").run(projectId);
    for (const scheme of schemes) insert.run(projectId, scheme.id, scheme.version, selectedAt);
    database.exec("COMMIT;");
  } catch (error) {
    database.exec("ROLLBACK;");
    throw error;
  }
  return getProjectCodingWorkspace(database, projectId)!;
}

export function reviewCodingAssignments(
  database: DatabaseSync,
  projectId: string,
  updates: CodingReviewUpdate[],
  updatedAt: string,
): ProjectCodingWorkspace {
  const findAssignment = database.prepare(`
    SELECT assignment.*, dimension.code AS dimension_code
    FROM code_assignments assignment
    JOIN scheme_dimensions dimension ON dimension.id = assignment.dimension_id
    WHERE assignment.id = ? AND assignment.project_id = ?
  `);
  const findLabel = database.prepare(`
    SELECT id FROM label_definitions WHERE dimension_id = ? AND code = ?
  `);
  const updateAssignment = database.prepare(`
    UPDATE code_assignments
    SET final_applicability = ?, review_status = 'human_confirmed', updated_at = ?
    WHERE id = ? AND project_id = ?
  `);
  const deleteFinalLabels = database.prepare(`
    DELETE FROM code_assignment_labels WHERE assignment_id = ? AND stage = 'final'
  `);
  const insertFinalLabel = database.prepare(`
    INSERT INTO code_assignment_labels
      (assignment_id, stage, label_id, display_order)
    VALUES (?, 'final', ?, 1)
  `);
  const insertAudit = database.prepare(`
    INSERT INTO audit_events
      (id, project_id, entity_type, entity_id, action,
       before_json, after_json, created_at)
    VALUES (?, ?, 'code_assignment', ?, 'update', ?, ?, ?)
  `);

  database.exec("BEGIN IMMEDIATE;");
  try {
    for (const update of updates) {
      const assignment = findAssignment.get(update.assignmentId, projectId) as
        | Record<string, unknown>
        | undefined;
      if (!assignment) throw new Error("编码结果不存在。");
      if (update.finalApplicability === "applicable" && !update.finalLabelCode) {
        throw new Error("适用的编码结果必须选择一个最终标签。");
      }
      if (update.finalApplicability !== "applicable" && update.finalLabelCode) {
        throw new Error("不确定或不适用时不能保存分类标签。");
      }
      const dimension = database.prepare(
        "SELECT missing_value_policy_json FROM scheme_dimensions WHERE id = ?",
      ).get(String(assignment.dimension_id)) as { missing_value_policy_json: string } | undefined;
      if (update.finalApplicability === "uncertain" &&
          (!dimension || !JSON.parse(dimension.missing_value_policy_json).allowUncertain)) {
        throw new Error("当前编码维度不允许不确定状态。");
      }
      let labelId: string | null = null;
      if (update.finalLabelCode) {
        const label = findLabel.get(
          String(assignment.dimension_id),
          update.finalLabelCode,
        ) as { id: string } | undefined;
        if (!label) throw new Error("最终标签不属于当前编码维度。");
        labelId = label.id;
      }
      const beforeLabels = database.prepare(`
        SELECT label.code FROM code_assignment_labels assignment_label
        JOIN label_definitions label ON label.id = assignment_label.label_id
        WHERE assignment_label.assignment_id = ? AND assignment_label.stage = 'final'
      `).all(update.assignmentId);
      updateAssignment.run(
        update.finalApplicability,
        updatedAt,
        update.assignmentId,
        projectId,
      );
      deleteFinalLabels.run(update.assignmentId);
      if (labelId) insertFinalLabel.run(update.assignmentId, labelId);
      insertAudit.run(
        randomUUID(),
        projectId,
        update.assignmentId,
        JSON.stringify({
          finalApplicability: assignment.final_applicability,
          labels: beforeLabels,
          reviewStatus: assignment.review_status,
        }),
        JSON.stringify({
          finalApplicability: update.finalApplicability,
          finalLabelCode: update.finalLabelCode,
          reviewStatus: "human_confirmed",
        }),
        updatedAt,
      );
    }
    database.exec("COMMIT;");
  } catch (error) {
    database.exec("ROLLBACK;");
    throw error;
  }
  return getProjectCodingWorkspace(database, projectId)!;
}
