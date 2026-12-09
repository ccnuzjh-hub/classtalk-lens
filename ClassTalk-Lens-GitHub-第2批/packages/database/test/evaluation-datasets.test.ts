import { describe, expect, it } from "vitest";
import type { Project } from "@classtalk-lens/domain";
import { runBuiltInCoding } from "@classtalk-lens/domain";
import { parseTranscript } from "@classtalk-lens/text-parser";
import {
  createProjectWithTranscript, evaluateCodingRunOnHoldout, freezeEvaluationDataset,
  getProjectCodingWorkspace, getProjectStructure, listCodingRunsForEvaluation,
  listEvaluationDatasets, migrateDatabase, openDatabase, reviewCodingAssignments,
  saveBuiltInCodingRun, saveProjectCodingRun, saveProjectStructure,
} from "../src";

const now = "2026-11-26T00:00:00.000Z";

describe("frozen evaluation dataset", () => {
  it("keeps gold answers separate and detects a regression on the same holdout", () => {
    const db = openDatabase(":memory:");
    migrateDatabase(db);
    const rawText = "教师：请说出水的化学式。\n教师：请比较这两种方法。";
    const project: Project = { id: "eval-project", name: "模拟评测", sourceFormat: "text_paste",
      rawText, status: "draft", createdAt: now, updatedAt: now };
    const parsed = parseTranscript(rawText, { projectId: project.id, now });
    createProjectWithTranscript(db, project, parsed.sourceTurns, parsed.utteranceUnits);
    const structure = getProjectStructure(db, project.id)!;
    saveProjectStructure(db, project.id, { units: structure.utteranceUnits.map((unit) => ({
      id: unit.id, finalStructuralRole: "question" as const, reviewStatus: "human_confirmed" as const,
    })), relations: [], updatedAt: now });
    const completed = getProjectStructure(db, project.id)!;
    const output = runBuiltInCoding(completed.utteranceUnits, []);
    let workspace = saveBuiltInCodingRun(db, project.id, output, now);
    workspace = reviewCodingAssignments(db, project.id, workspace.items.map((item) => ({
      assignmentId: item.id, finalApplicability: "applicable" as const,
      finalLabelCode: item.aiLabels[0]!.code,
    })), now);
    expect(() => freezeEvaluationDataset(db, project.id, "v1", false, now)).toThrow("确认");
    const dataset = freezeEvaluationDataset(db, project.id, "v1", true, now);
    expect(dataset.calibrationCount).toBe(1);
    expect(dataset.holdoutCount).toBe(1);
    expect(() => freezeEvaluationDataset(db, project.id, "v2", true, now)).toThrow("已有冻结");
    const firstRun = listCodingRunsForEvaluation(db, project.id)[0]!;
    const baseline = evaluateCodingRunOnHoldout(db, dataset.id, firstRun.id, now);
    expect(baseline.dimensions[0]?.result?.accuracy).toBe(1);
    const holdout = db.prepare("SELECT coding_object_id FROM evaluation_cases WHERE dataset_id = ? AND split = 'holdout'")
      .get(dataset.id) as { coding_object_id: string };
    const changed = { ...output, suggestions: output.suggestions.map((suggestion) =>
      suggestion.codingObjectId === holdout.coding_object_id
        ? { ...suggestion, labelCode: suggestion.labelCode === "remember" ? "analyze" : "remember" }
        : suggestion) };
    saveProjectCodingRun(db, project.id, {
      ...changed,
      stats: { ...changed.stats, selectedCustomSchemeCount: 0, customHumanOnlyCount: 0 },
    }, "2026-11-26T00:01:00.000Z");
    const secondRun = listCodingRunsForEvaluation(db, project.id)[0]!;
    const regression = evaluateCodingRunOnHoldout(db, dataset.id, secondRun.id, now);
    expect(regression.dimensions[0]?.result?.accuracy).toBe(0);
    expect(regression.dimensions[0]?.result?.errors).toHaveLength(1);
    expect(listEvaluationDatasets(db, project.id)).toHaveLength(1);
    expect(getProjectCodingWorkspace(db, project.id)?.items.every((item) => item.reviewStatus === "human_confirmed")).toBe(true);
    db.close();
  });
});
