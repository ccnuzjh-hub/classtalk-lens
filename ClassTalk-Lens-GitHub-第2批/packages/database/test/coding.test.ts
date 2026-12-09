import { describe, expect, it } from "vitest";

import type { DiscourseRelation, Project } from "@classtalk-lens/domain";
import { runBuiltInCoding } from "@classtalk-lens/domain";
import { parseTranscript } from "@classtalk-lens/text-parser";

import {
  createProjectWithTranscript,
  getProjectCodingWorkspace,
  getProjectStructure,
  migrateDatabase,
  openDatabase,
  reviewCodingAssignments,
  saveBuiltInCodingRun,
  saveProjectStructure,
} from "../src";

const now = "2026-11-16T15:00:00.000Z";

describe("P06 coding repositories", () => {
  it("persists AI suggestions and preserves human finals across reruns", () => {
    const database = openDatabase(":memory:");
    migrateDatabase(database);
    const rawText = [
      "教师：请比较纸桥和塑料桥的承重表现。",
      "学生：首先能放的积木数量不同，其次桥面弯曲程度不同。",
      "教师：说得不错，不过这里还不准确，应该再看一下两个桥墩之间的距离。",
    ].join("\n");
    const project: Project = {
      id: "coding-project",
      name: "编码测试",
      sourceFormat: "text_paste",
      rawText,
      status: "draft",
      createdAt: now,
      updatedAt: now,
    };
    const parsed = parseTranscript(rawText, { projectId: project.id, now });
    createProjectWithTranscript(
      database,
      project,
      parsed.sourceTurns,
      parsed.utteranceUnits,
    );
    const structure = getProjectStructure(database, project.id)!;
    const relations: DiscourseRelation[] = [
      {
        id: "coding-relation-1", projectId: project.id,
        sourceUtteranceUnitId: structure.utteranceUnits[1]!.id,
        targetUtteranceUnitId: structure.utteranceUnits[0]!.id,
        relationType: "responds_to", active: true, aiSuggested: false,
        reviewStatus: "human_confirmed", runId: null, createdAt: now, updatedAt: now,
      },
      {
        id: "coding-relation-2", projectId: project.id,
        sourceUtteranceUnitId: structure.utteranceUnits[2]!.id,
        targetUtteranceUnitId: structure.utteranceUnits[1]!.id,
        relationType: "feedback_on", active: true, aiSuggested: false,
        reviewStatus: "human_confirmed", runId: null, createdAt: now, updatedAt: now,
      },
    ];
    saveProjectStructure(database, project.id, {
      units: structure.utteranceUnits.map((unit, index) => ({
        id: unit.id,
        finalStructuralRole: (["question", "response", "feedback"] as const)[index]!,
        reviewStatus: "human_confirmed" as const,
      })),
      relations,
      updatedAt: now,
    });
    const completed = getProjectStructure(database, project.id)!;
    const result = runBuiltInCoding(completed.utteranceUnits, completed.relations);
    let workspace = saveBuiltInCodingRun(database, project.id, result, now);
    expect(workspace.items).toHaveLength(3);
    expect(workspace.items.map((item) => item.aiLabels[0]?.code)).toEqual([
      "understand",
      "multistructural",
      "corrective",
    ]);
    const first = workspace.items[0]!;
    workspace = reviewCodingAssignments(database, project.id, [{
      assignmentId: first.id,
      finalApplicability: "applicable",
      finalLabelCode: "understand",
    }], now);
    expect(workspace.items[0]?.reviewStatus).toBe("human_confirmed");

    workspace = saveBuiltInCodingRun(database, project.id, result, now);
    expect(workspace.items[0]?.finalLabels[0]?.code).toBe("understand");
    expect(workspace.items[0]?.reviewStatus).toBe("human_confirmed");
    expect(workspace.latestRun?.stats.eligibleUnitCount).toBe(3);
    expect(workspace.latestRun).toMatchObject({
      provider: "local",
      adapterProfileId: "local_coding_rules_v1",
      promptVersion: null,
    });
    const auditCount = database.prepare(`
      SELECT COUNT(*) AS count FROM audit_events
      WHERE entity_type = 'code_assignment'
    `).get() as { count: number };
    expect(auditCount.count).toBe(1);
    const pending = workspace.items.filter((item) => item.reviewStatus !== "human_confirmed");
    workspace = reviewCodingAssignments(database, project.id, pending.map((item) => ({
      assignmentId: item.id,
      finalApplicability: "applicable" as const,
      finalLabelCode: item.aiLabels[0]!.code,
    })), now);
    expect(workspace.items.every((item) => item.reviewStatus === "human_confirmed")).toBe(true);
    const batchAuditCount = database.prepare(`
      SELECT COUNT(*) AS count FROM audit_events
      WHERE entity_type = 'code_assignment'
    `).get() as { count: number };
    expect(batchAuditCount.count).toBe(3);
    expect(getProjectCodingWorkspace(database, project.id)?.structureReady).toBe(true);
    database.close();
  });
});
