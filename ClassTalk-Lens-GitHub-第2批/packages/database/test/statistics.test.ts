import { describe, expect, it } from "vitest";

import type { DiscourseRelation, Project } from "@classtalk-lens/domain";
import { runBuiltInCoding } from "@classtalk-lens/domain";
import { parseTranscript } from "@classtalk-lens/text-parser";

import {
  createProjectStatisticsCsv,
  createProjectWithTranscript,
  getProjectCodingWorkspace,
  getProjectStatistics,
  getProjectStructure,
  migrateDatabase,
  openDatabase,
  reviewCodingAssignments,
  saveBuiltInCodingRun,
  saveProjectStructure,
} from "../src";

const now = "2026-11-16T16:00:00.000Z";

describe("P07 project statistics", () => {
  it("counts only human final labels and exports traceable safe CSV rows", () => {
    const database = openDatabase(":memory:");
    migrateDatabase(database);
    const rawText = [
      "教师：请比较纸桥和塑料桥的承重表现。",
      "学生：首先能放的积木数量不同，其次桥面弯曲程度不同。",
      "教师：说得不错，不过这里还不准确。",
    ].join("\n");
    const project: Project = {
      id: "statistics-project",
      name: "=统计测试",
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
        id: "statistics-relation-1",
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
        id: "statistics-relation-2",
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
    saveBuiltInCodingRun(
      database,
      project.id,
      runBuiltInCoding(completed.utteranceUnits, completed.relations),
      now,
    );
    const workspace = getProjectCodingWorkspace(database, project.id)!;
    reviewCodingAssignments(database, project.id, workspace.items.slice(0, 2).map((item) => ({
      assignmentId: item.id,
      finalApplicability: "applicable" as const,
      finalLabelCode: item.aiLabels[0]!.code,
    })), now);

    const statistics = getProjectStatistics(database, project.id)!;
    expect(statistics.summary).toEqual({
      total: 3,
      confirmed: 2,
      pending: 1,
      completionPercentage: 66.7,
    });
    const questionStats = statistics.dimensions.find(
      (dimension) => dimension.code === "teacher_question_bloom",
    )!;
    const feedbackStats = statistics.dimensions.find(
      (dimension) => dimension.code === "teacher_feedback_type",
    )!;
    expect(questionStats.confirmed).toBe(1);
    expect(questionStats.labels.reduce((sum, label) => sum + label.count, 0)).toBe(1);
    expect(feedbackStats.confirmed).toBe(0);
    expect(statistics.exportRows).toHaveLength(2);
    expect(statistics.exportRows[1]?.contextRelationType).toBe("responds_to");
    expect(statistics.exportRows[0]).toMatchObject({
      schemeId: "builtin_teacher_question_bloom",
      schemeName: "教师提问分类（Bloom 六类）",
      schemeVersion: "builtin_teacher_question_bloom@1.0.0",
    });

    const csv = createProjectStatisticsCsv(statistics);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("final_label_name");
    expect(csv).toContain("responds_to");
    expect(csv).toContain("'=统计测试");
    expect(csv).not.toContain("教师反馈类型");
    database.close();
  });
});
