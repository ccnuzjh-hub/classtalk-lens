import { describe, expect, it } from "vitest";

import type { Project } from "@classtalk-lens/domain";
import { parseTranscript, suggestStructure } from "@classtalk-lens/text-parser";

import {
  applyStructureSuggestionRun,
  captureStructureCorrectionCases,
  createProjectWithTranscript,
  createStructureSuggestionPreview,
  evaluateCandidateStructureRuleVersion,
  generateCandidateStructureRuleVersion,
  getProjectStructure,
  getProjectStructureSettings,
  getStructureRuleVersion,
  listStructureCorrectionCases,
  listStructureRuleReleaseEvents,
  migrateDatabase,
  openDatabase,
  publishCandidateStructureRuleVersion,
  rollbackPublishedStructureRuleVersion,
  saveProjectStructure,
  selectProjectStructureRuleVersion,
  updateStructureCorrectionCase,
} from "../src/index.js";

const now = "2026-11-16T12:00:00.000Z";

function createCorrection(
  database: ReturnType<typeof openDatabase>,
  projectId: string,
  sourceText = "好，继续记录小球滚过标线的时间。",
) {
  const rawText = `教师：${sourceText}`;
  const project: Project = {
    id: projectId,
    name: projectId,
    sourceFormat: "text_paste",
    rawText,
    status: "draft",
    createdAt: now,
    updatedAt: now,
  };
  const parsed = parseTranscript(rawText, { projectId, now });
  createProjectWithTranscript(
    database,
    project,
    parsed.sourceTurns,
    parsed.utteranceUnits,
  );
  const run = createStructureSuggestionPreview(
    database,
    projectId,
    "local_rules_v1",
    suggestStructure(parsed.sourceTurns, { now }),
    now,
  );
  applyStructureSuggestionRun(database, projectId, run.runId, now);
  const structure = getProjectStructure(database, projectId)!;
  saveProjectStructure(database, projectId, {
    units: structure.utteranceUnits.map((unit) => ({
      id: unit.id,
      finalStructuralRole: "other" as const,
      reviewStatus: "human_confirmed" as const,
    })),
    relations: [],
    updatedAt: now,
  });
  expect(captureStructureCorrectionCases(database, projectId, now)).toBe(1);
}

describe("structure calibration repositories", () => {
  it("keeps calibration generation separate from independent evaluation", () => {
    const database = openDatabase(":memory:");
    migrateDatabase(database);
    createCorrection(database, "calibration-project");
    createCorrection(database, "evaluation-project", "好，继续记录小球滚过标线的时间吧。");

    const cases = listStructureCorrectionCases(database);
    const calibrationCase = cases.find((item) => item.projectId === "calibration-project")!;
    const evaluationCase = cases.find((item) => item.projectId === "evaluation-project")!;
    updateStructureCorrectionCase(database, calibrationCase.id, {
      approved: true,
      datasetSplit: "calibration",
      note: "用于候选规则生成",
      updatedAt: now,
    });
    updateStructureCorrectionCase(database, evaluationCase.id, {
      approved: true,
      datasetSplit: "evaluation",
      note: "仅用于独立评估",
      updatedAt: now,
    });
    expect(captureStructureCorrectionCases(database, "calibration-project", now)).toBe(1);
    expect(
      listStructureCorrectionCases(database).find(
        (item) => item.id === calibrationCase.id,
      )?.approved,
    ).toBe(true);

    const candidate = generateCandidateStructureRuleVersion(
      database,
      "local_rules_v1",
      now,
    );
    expect(candidate.status).toBe("candidate");
    expect(candidate.publishedAt).toBeNull();
    expect(candidate.configurationJson).toContain("sourceTurnOverrides");
    expect(candidate.configurationJson).toContain("sourceTurnPatterns");
    expect(candidate.description).toContain("严格相似模式");

    const evaluation = evaluateCandidateStructureRuleVersion(
      database,
      candidate.id,
      now,
    );
    expect(evaluation.status).toBe("completed");
    expect(evaluation.caseCount).toBe(1);
    expect(evaluation.metrics.baseline.exactCaseAccuracy).toBe(0);
    expect(evaluation.metrics.candidate.exactCaseAccuracy).toBe(1);

    selectProjectStructureRuleVersion(
      database,
      "calibration-project",
      candidate.id,
      now,
    );
    const published = publishCandidateStructureRuleVersion(
      database,
      candidate.id,
      "独立评估通过，批准发布。",
      now,
    );
    expect(published.ruleVersion.status).toBe("published");
    expect(published.event.evaluationId).toBe(evaluation.id);
    expect(getProjectStructureSettings(database, "calibration-project")?.selectedRuleVersionId).toBe(
      candidate.id,
    );

    const rolledBack = rollbackPublishedStructureRuleVersion(
      database,
      candidate.id,
      "验证回滚与项目切换。",
      now,
    );
    expect(rolledBack.ruleVersion.status).toBe("archived");
    expect(rolledBack.event.affectedProjectCount).toBe(1);
    expect(getProjectStructureSettings(database, "calibration-project")?.selectedRuleVersionId).toBe(
      "local_rules_v1",
    );
    expect(getStructureRuleVersion(database, candidate.id)?.publishedAt).toBe(now);
    expect(listStructureRuleReleaseEvents(database).map((event) => event.action)).toEqual([
      "rollback",
      "publish",
    ]);
    database.close();
  });

  it("blocks publishing a candidate before independent evaluation", () => {
    const database = openDatabase(":memory:");
    migrateDatabase(database);
    createCorrection(database, "unevaluated-project");
    const correctionCase = listStructureCorrectionCases(database)[0]!;
    updateStructureCorrectionCase(database, correctionCase.id, {
      approved: true,
      datasetSplit: "calibration",
      note: "仅用于候选生成",
      updatedAt: now,
    });
    const candidate = generateCandidateStructureRuleVersion(
      database,
      "local_rules_v1",
      now,
    );
    expect(() => publishCandidateStructureRuleVersion(
      database,
      candidate.id,
      "尝试发布",
      now,
    )).toThrow("发布前必须先完成");
    database.close();
  });
});
