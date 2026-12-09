import { describe, expect, it } from "vitest";

import type { DiscourseRelation, Project } from "@classtalk-lens/domain";
import {
  mergeSourceTurnUnits,
  parseTranscript,
  splitUtteranceUnit,
  suggestStructure,
} from "@classtalk-lens/text-parser";

import {
  createProjectWithTranscript,
  applyStructureSuggestionRun,
  createStructureSuggestionPreview,
  getProjectStructure,
  getLatestStructureSuggestionRun,
  getProjectStructureSettings,
  listStructureRuleVersions,
  listProjects,
  migrateDatabase,
  openDatabase,
  replaceSourceTurnUnits,
  saveProjectStructure,
  saveProjectStructureRoles,
  seedBuiltInCodingSchemes,
} from "../src/index.js";

const now = "2026-11-16T10:00:00.000Z";

function createTestProject(rawText: string) {
  const project: Project = {
    id: "project-1",
    name: "测试课堂",
    sourceFormat: "text_paste",
    rawText,
    status: "draft",
    createdAt: now,
    updatedAt: now,
  };
  const parsed = parseTranscript(rawText, { projectId: project.id, now });
  return { project, parsed };
}

describe("M1 repositories", () => {
  it("saves roles before relations and deactivates links invalidated by role changes", () => {
    const database = openDatabase(":memory:");
    migrateDatabase(database);
    const { project, parsed } = createTestProject(
      "教师：为什么冰块放在金属盘上融化得更快？\n学生：金属盘能更快传递热量。\n教师：说得不错。",
    );
    createProjectWithTranscript(database, project, parsed.sourceTurns, parsed.utteranceUnits);
    const suggestion = suggestStructure(parsed.sourceTurns, { now });
    const run = createStructureSuggestionPreview(database, project.id, "local_rules_v1", suggestion, now);
    applyStructureSuggestionRun(database, project.id, run.runId, now);
    const initial = getProjectStructure(database, project.id)!;
    expect(initial.relations).toHaveLength(2);

    const partial = initial.utteranceUnits.map((unit, index) => ({
      id: unit.id,
      finalStructuralRole: index === 0 ? unit.aiStructuralRole : null,
      reviewStatus: index === 0 ? "human_confirmed" as const : "unreviewed" as const,
    }));
    expect(saveProjectStructureRoles(database, project.id, partial, now).invalidatedRelationCount).toBe(0);
    expect(getProjectStructure(database, project.id)?.relations).toHaveLength(2);

    const updates = initial.utteranceUnits.map((unit) => ({
      id: unit.id,
      finalStructuralRole: unit.aiStructuralRole,
      reviewStatus: "human_confirmed" as const,
    }));
    expect(saveProjectStructureRoles(database, project.id, updates, now).invalidatedRelationCount).toBe(0);
    const afterRoles = getProjectStructure(database, project.id)!;
    expect(afterRoles.utteranceUnits.every((unit) => unit.finalStructuralRole !== null)).toBe(true);
    expect(afterRoles.relations.every((relation) => relation.reviewStatus !== "human_confirmed")).toBe(true);
    saveProjectStructure(database, project.id, {
      units: updates,
      relations: afterRoles.relations.map((relation) => ({ ...relation, reviewStatus: "human_confirmed" })),
      updatedAt: now,
    });
    expect(getProjectStructure(database, project.id)?.relations.every((relation) => relation.reviewStatus === "human_confirmed")).toBe(true);

    const changed = updates.map((unit, index) => index === 1
      ? { ...unit, finalStructuralRole: "other" as const }
      : unit);
    expect(saveProjectStructureRoles(database, project.id, changed, now).invalidatedRelationCount).toBe(2);
    const afterChange = getProjectStructure(database, project.id)!;
    expect(afterChange.utteranceUnits[1]?.finalStructuralRole).toBe("other");
    expect(afterChange.relations).toHaveLength(0);
    database.close();
  });

  it("applies and records automatic structure suggestions for P03 review", () => {
    const database = openDatabase(":memory:");
    migrateDatabase(database);
    const { project, parsed } = createTestProject(
      "教师：为什么冰块放在金属盘上融化得更快？\n学生：因为金属盘能更快传递热量。\n教师：说得不错。两只盘子的水滴数量有什么不同？",
    );
    createProjectWithTranscript(
      database,
      project,
      parsed.sourceTurns,
      parsed.utteranceUnits,
    );

    const suggestion = suggestStructure(parsed.sourceTurns, { now });
    const run = createStructureSuggestionPreview(
      database,
      project.id,
      "local_rules_v1",
      suggestion,
      now,
    );
    const beforeApply = getProjectStructure(database, project.id)!;

    expect(run.runId).toMatch(/^run_structure_/);
    expect(run.appliedAt).toBeNull();
    expect(beforeApply.utteranceUnits).toHaveLength(3);
    expect(beforeApply.utteranceUnits.every((unit) => unit.aiStructuralRole === null)).toBe(true);
    expect(getProjectStructureSettings(database, project.id)?.selectedRuleVersionId).toBe(
      "local_rules_v1",
    );
    expect(listStructureRuleVersions(database)[0]?.id).toBe("local_rules_v1");

    const applied = applyStructureSuggestionRun(
      database,
      project.id,
      run.runId,
      now,
    );
    const structure = getProjectStructure(database, project.id)!;
    expect(applied.appliedAt).toBe(now);
    expect(structure.utteranceUnits.map((unit) => unit.utteranceId)).toEqual([
      "U001",
      "U002",
      "U003A",
      "U003B",
    ]);
    expect(structure.utteranceUnits.map((unit) => unit.aiStructuralRole)).toEqual([
      "question",
      "response",
      "feedback",
      "question",
    ]);
    expect(structure.utteranceUnits.every((unit) => unit.finalStructuralRole === null)).toBe(true);
    expect(structure.relations).toHaveLength(2);
    expect(structure.relations.every((relation) => relation.aiSuggested)).toBe(true);
    expect(getLatestStructureSuggestionRun(database, project.id)?.runId).toBe(run.runId);
    database.close();
  });

  it("imports, lists and saves a valid P03 structure", () => {
    const database = openDatabase(":memory:");
    migrateDatabase(database);
    seedBuiltInCodingSchemes(database);
    const { project, parsed } = createTestProject(
      "教师：为什么冰块放在金属盘上融化得更快？\n学生：因为金属盘能更快传递热量。\n教师：说得不错。",
    );
    createProjectWithTranscript(
      database,
      project,
      parsed.sourceTurns,
      parsed.utteranceUnits,
    );

    expect(listProjects(database)[0]?.utteranceCount).toBe(3);
    const structure = getProjectStructure(database, project.id)!;
    const units = structure.utteranceUnits.map((unit, index) => ({
      id: unit.id,
      finalStructuralRole: (["question", "response", "feedback"] as const)[index]!,
      reviewStatus: "human_confirmed" as const,
    }));
    const relations: DiscourseRelation[] = [
      {
        id: "relation-1",
        projectId: project.id,
        sourceUtteranceUnitId: structure.utteranceUnits[1]!.id,
        targetUtteranceUnitId: structure.utteranceUnits[0]!.id,
        relationType: "responds_to",
        active: true,
        aiSuggested: false,
        reviewStatus: "human_confirmed",
        runId: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "relation-2",
        projectId: project.id,
        sourceUtteranceUnitId: structure.utteranceUnits[2]!.id,
        targetUtteranceUnitId: structure.utteranceUnits[1]!.id,
        relationType: "feedback_on",
        active: true,
        aiSuggested: false,
        reviewStatus: "human_confirmed",
        runId: null,
        createdAt: now,
        updatedAt: now,
      },
    ];

    saveProjectStructure(database, project.id, { units, relations, updatedAt: now });
    const saved = getProjectStructure(database, project.id)!;
    expect(saved.utteranceUnits.map((unit) => unit.finalStructuralRole)).toEqual([
      "question",
      "response",
      "feedback",
    ]);
    expect(saved.relations).toHaveLength(2);

    saveProjectStructure(database, project.id, { units, relations: [], updatedAt: now });
    saveProjectStructure(database, project.id, {
      units,
      relations: [{ ...relations[0]!, id: "replacement-relation" }],
      updatedAt: now,
    });
    const restored = getProjectStructure(database, project.id)!;
    expect(restored.relations).toHaveLength(1);
    expect(restored.relations[0]?.id).toBe("relation-1");
    database.close();
  });

  it("keeps prior units recoverable across split and merge", () => {
    const database = openDatabase(":memory:");
    migrateDatabase(database);
    const { project, parsed } = createTestProject("教师：说得不错。两只盘子的水滴数量有什么不同？");
    createProjectWithTranscript(
      database,
      project,
      parsed.sourceTurns,
      parsed.utteranceUnits,
    );
    const split = splitUtteranceUnit(
      parsed.sourceTurns[0]!,
      parsed.utteranceUnits[0]!,
      ["说得不错。", "两只盘子的水滴数量有什么不同？"],
      now,
    );
    replaceSourceTurnUnits(
      database,
      project.id,
      parsed.sourceTurns[0]!.id,
      split.units,
      "split",
      now,
    );
    expect(getProjectStructure(database, project.id)?.utteranceUnits).toHaveLength(2);

    const merge = mergeSourceTurnUnits(
      parsed.sourceTurns[0]!,
      split.units,
      now,
    );
    replaceSourceTurnUnits(
      database,
      project.id,
      parsed.sourceTurns[0]!.id,
      [merge.unit],
      "merge",
      now,
    );
    expect(getProjectStructure(database, project.id)?.utteranceUnits).toHaveLength(1);
    const inactive = database
      .prepare("SELECT COUNT(*) AS count FROM utterance_units WHERE is_active = 0")
      .get() as { count: number };
    expect(inactive.count).toBe(2);
    database.close();
  });
});
