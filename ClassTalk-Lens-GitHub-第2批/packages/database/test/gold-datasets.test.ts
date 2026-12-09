import { describe, expect, it } from "vitest";
import type { DatabaseSync } from "node:sqlite";
import type { Project } from "@classtalk-lens/domain";
import { runBuiltInCoding } from "@classtalk-lens/domain";
import { parseTranscript } from "@classtalk-lens/text-parser";
import {
  createProjectWithTranscript, freezeGoldDataset, getGoldLessonSnapshot,
  getProjectCodingWorkspace, getProjectStructure, listGoldDatasets,
  listGoldLessonReadiness, migrateDatabase, openDatabase,
  reviewCodingAssignments, saveBuiltInCodingRun, saveProjectStructure,
} from "../src";

const now = "2026-12-04T00:00:00.000Z";

function reviewedLesson(database: DatabaseSync, id: string, question: string) {
  const rawText = `教师：${question}`;
  const project: Project = {
    id, name: `模拟课堂 ${id}`, sourceFormat: "text_paste", rawText,
    status: "draft", createdAt: now, updatedAt: now,
  };
  const parsed = parseTranscript(rawText, { projectId: id, now });
  createProjectWithTranscript(database, project, parsed.sourceTurns, parsed.utteranceUnits);
  const initial = getProjectStructure(database, id)!;
  saveProjectStructure(database, id, {
    units: initial.utteranceUnits.map((unit) => ({
      id: unit.id, finalStructuralRole: "question" as const,
      reviewStatus: "human_confirmed" as const,
    })),
    relations: [], updatedAt: now,
  });
  const structure = getProjectStructure(database, id)!;
  const output = runBuiltInCoding(structure.utteranceUnits, structure.relations);
  const workspace = saveBuiltInCodingRun(database, id, output, now);
  reviewCodingAssignments(database, id, workspace.items.map((item) => ({
    assignmentId: item.id, finalApplicability: "applicable" as const,
    finalLabelCode: item.aiLabels[0]!.code,
  })), now);
  return getProjectCodingWorkspace(database, id)!;
}

describe("lesson-level gold datasets", () => {
  it("freezes whole lessons into disjoint splits and preserves the reviewed snapshot", () => {
    const db = openDatabase(":memory:");
    migrateDatabase(db);
    reviewedLesson(db, "lesson-a", "请说出水的化学式。");
    reviewedLesson(db, "lesson-b", "请说出氧气的化学式。");
    expect(listGoldLessonReadiness(db).every((lesson) => lesson.issues.length === 0)).toBe(true);
    const dataset = freezeGoldDataset(db, {
      name: "首轮金标准", reviewer: "researcher-1",
      lessons: [
        { projectId: "lesson-a", split: "calibration" },
        { projectId: "lesson-b", split: "holdout" },
      ],
      relationsCompleteConfirmed: true, holdoutUnusedConfirmed: true,
    }, now);
    expect(dataset.lessons.map((lesson) => lesson.split).sort()).toEqual(["calibration", "holdout"]);
    const frozen = getGoldLessonSnapshot(db, dataset.id, "lesson-a")!;
    expect(frozen.sourceTurns).toHaveLength(1);
    expect(frozen.units[0]?.role).toBe("question");
    expect(frozen.coding[0]?.labelCodes).toEqual(["remember"]);
    db.prepare("UPDATE utterance_units SET text = '后来修改的文本' WHERE project_id = ?")
      .run("lesson-a");
    expect(getGoldLessonSnapshot(db, dataset.id, "lesson-a")?.units[0]?.text)
      .toBe(frozen.units[0]?.text);
    expect(listGoldDatasets(db)).toHaveLength(1);
    db.close();
  });

  it("refuses unreviewed lessons and missing researcher declarations", () => {
    const db = openDatabase(":memory:");
    migrateDatabase(db);
    reviewedLesson(db, "lesson-a", "请说出水的化学式。");
    const rawText = "教师：请说出另一种物质的化学式。";
    const project: Project = { id: "lesson-b", name: "未复核课堂", sourceFormat: "text_paste",
      rawText, status: "draft", createdAt: now, updatedAt: now };
    const parsed = parseTranscript(rawText, { projectId: project.id, now });
    createProjectWithTranscript(db, project, parsed.sourceTurns, parsed.utteranceUnits);
    const input = {
      name: "候选", reviewer: "researcher-1",
      lessons: [
        { projectId: "lesson-a", split: "calibration" as const },
        { projectId: "lesson-b", split: "holdout" as const },
      ],
      relationsCompleteConfirmed: true, holdoutUnusedConfirmed: true,
    };
    expect(() => freezeGoldDataset(db, input, now)).toThrow("未由人工确认");
    expect(() => freezeGoldDataset(db, { ...input, relationsCompleteConfirmed: false }, now))
      .toThrow("指向关系");
    expect(listGoldDatasets(db)).toHaveLength(0);
    db.close();
  });

  it("refuses duplicate raw classrooms even when the project IDs differ", () => {
    const db = openDatabase(":memory:");
    migrateDatabase(db);
    reviewedLesson(db, "lesson-a", "请说出水的化学式。");
    reviewedLesson(db, "lesson-b", "请说出水的化学式。");
    expect(() => freezeGoldDataset(db, {
      name: "重复课堂", reviewer: "researcher-1",
      lessons: [
        { projectId: "lesson-a", split: "calibration" },
        { projectId: "lesson-b", split: "holdout" },
      ],
      relationsCompleteConfirmed: true, holdoutUnusedConfirmed: true,
    }, now)).toThrow("相同原始文本");
    db.close();
  });
});
