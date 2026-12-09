import { describe, expect, it } from "vitest";

import {
  codingSchemeBundleSchema,
  runBuiltInCoding,
  runDynamicCoding,
  type DiscourseRelation,
  type Project,
} from "@classtalk-lens/domain";
import { parseTranscript } from "@classtalk-lens/text-parser";

import {
  createCodingFrameworkVersion,
  createProjectWithTranscript,
  getCodingFrameworkBundle,
  getProjectCodingWorkspace,
  getProjectStructure,
  getSelectedCustomCodingFrameworks,
  listCodingFrameworks,
  migrateDatabase,
  openDatabase,
  publishCodingFramework,
  reviewCodingAssignments,
  saveCodingFrameworkDraft,
  saveProjectCodingRun,
  saveProjectStructure,
  seedBuiltInCodingSchemes,
  setProjectCustomCodingSchemes,
} from "../src";

const now = "2026-11-16T17:00:00.000Z";

function validDraft() {
  return codingSchemeBundleSchema.parse({
    scheme: {
      id: "custom_participation_v1",
      name: "课堂参与方式",
      version: "participation@1.0.0",
      origin: "custom",
      owner: "研究者",
      purpose: "区分学生回答的参与方式。",
      status: "draft",
      baseVersionId: null,
      createdAt: now,
      updatedAt: now,
    },
    dimensions: [{
      id: "custom_participation_v1:participation_mode",
      schemeId: "custom_participation_v1",
      code: "participation_mode",
      name: "参与方式",
      researchMeaning: "学生参与课堂任务的主要方式。",
      codingUnit: "utterance",
      applicability: {
        speakerRoles: ["student"],
        structuralRoles: ["response"],
        requiredRelation: { type: "responds_to", direction: "outgoing" },
        description: "适用于带回答关系的学生回答。",
        exclusionDescription: "教师话语与无回答关系的学生话语不适用。",
      },
      cardinality: "single",
      missingValuePolicy: {
        allowOther: false,
        otherRequiresNote: false,
        allowUncertain: false,
        uncertainMeaning: "信息不足时仍选择最符合的正式标签。",
        allowNotApplicable: true,
        notApplicableMeaning: "不满足适用条件。",
      },
      order: 1,
    }],
    labels: [{
      id: "custom_participation_v1:participation_mode:responsive",
      dimensionId: "custom_participation_v1:participation_mode",
      code: "responsive",
      displayName: "回应参与",
      order: 1,
      operationalDefinition: "学生对上游课堂任务作出回应。",
      inclusionCriteria: "存在明确教师提问且回答与任务相关。",
      exclusionCriteria: "学生主动开启新议题时不纳入。",
      boundaryRule: "存在 responds_to 关系时优先判断。",
      guidanceJson: "{}",
    }],
    examples: [{
      id: "custom_participation_example_1",
      dimensionId: "custom_participation_v1:participation_mode",
      type: "few_shot",
      text: "我认为纸叶在靠近风扇时转得更快。",
      context: "教师：这张风车记录表说明了什么？",
      applicability: "applicable",
      labelCodes: ["responsive"],
      rationale: "直接回应上游教师提问。",
      source: "研究者编码手册",
      approved: true,
    }],
  });
}

describe("P04 coding framework repositories", () => {
  it("saves a draft, publishes it immutably, and creates a linked version", () => {
    const database = openDatabase(":memory:");
    migrateDatabase(database);
    seedBuiltInCodingSchemes(database);

    const saved = saveCodingFrameworkDraft(database, validDraft());
    expect(saved.scheme.status).toBe("draft");
    expect(saved.dimensions).toHaveLength(1);
    expect(saved.labels[0]?.displayName).toBe("回应参与");
    expect(saved.examples).toHaveLength(1);

    const published = publishCodingFramework(database, saved.scheme.id, now);
    expect(published.scheme.status).toBe("published");
    expect(() => saveCodingFrameworkDraft(database, {
      ...published,
      scheme: { ...published.scheme, status: "draft" },
    })).toThrow("不可原地修改");

    const next = createCodingFrameworkVersion(
      database,
      published.scheme.id,
      "participation@1.1.0",
      now,
    );
    expect(next.scheme.status).toBe("draft");
    expect(next.scheme.baseVersionId).toBe(published.scheme.id);
    expect(next.scheme.id).not.toBe(published.scheme.id);
    expect(next.labels[0]?.dimensionId).toBe(next.dimensions[0]?.id);
    expect(next.examples[0]?.approved).toBe(false);
    expect(getCodingFrameworkBundle(database, next.scheme.id)?.scheme.version)
      .toBe("participation@1.1.0");

    const summaries = listCodingFrameworks(database);
    expect(summaries.filter((summary) => summary.origin === "built_in")).toHaveLength(3);
    expect(summaries.filter((summary) => summary.origin === "custom")).toHaveLength(2);
    database.close();
  });

  it("selects a published custom framework and persists dynamic review tasks", () => {
    const database = openDatabase(":memory:");
    migrateDatabase(database);
    seedBuiltInCodingSchemes(database);
    const published = publishCodingFramework(
      database,
      saveCodingFrameworkDraft(database, validDraft()).scheme.id,
      now,
    );
    const rawText = [
      "教师：这张风车记录表说明了什么？",
      "学生：我认为纸叶在靠近风扇时转得更快。",
    ].join("\n");
    const project: Project = { id: "custom-coding-project", name: "自定义编码测试", sourceFormat: "text_paste", rawText, status: "draft", createdAt: now, updatedAt: now };
    const parsed = parseTranscript(rawText, { projectId: project.id, now });
    createProjectWithTranscript(database, project, parsed.sourceTurns, parsed.utteranceUnits);
    const initial = getProjectStructure(database, project.id)!;
    const relation: DiscourseRelation = { id: "custom-coding-relation", projectId: project.id, sourceUtteranceUnitId: initial.utteranceUnits[1]!.id, targetUtteranceUnitId: initial.utteranceUnits[0]!.id, relationType: "responds_to", active: true, aiSuggested: false, reviewStatus: "human_confirmed", runId: null, createdAt: now, updatedAt: now };
    saveProjectStructure(database, project.id, {
      units: initial.utteranceUnits.map((unit, index) => ({ id: unit.id, finalStructuralRole: index === 0 ? "question" : "response", reviewStatus: "human_confirmed" })),
      relations: [relation],
      updatedAt: now,
    });
    let workspace = setProjectCustomCodingSchemes(database, project.id, [published.scheme.id], now);
    expect(workspace.schemeOptions.find((scheme) => scheme.id === published.scheme.id)?.selected).toBe(true);
    const structure = getProjectStructure(database, project.id)!;
    const builtIn = runBuiltInCoding(structure.utteranceUnits, structure.relations);
    const custom = runDynamicCoding(
      getSelectedCustomCodingFrameworks(database, project.id),
      structure.utteranceUnits,
      structure.relations,
    );
    workspace = saveProjectCodingRun(database, project.id, {
      engineVersion: `${builtIn.engineVersion}+${custom.engineVersion}`,
      suggestions: [...builtIn.suggestions, ...custom.suggestions],
      stats: {
        eligibleUnitCount: builtIn.stats.eligibleUnitCount + custom.stats.eligibleUnitCount,
        applicableCount: builtIn.stats.applicableCount + custom.stats.suggestedLabelCount,
        skippedOtherCount: builtIn.stats.skippedOtherCount + custom.stats.skippedNotApplicableCount,
        selectedCustomSchemeCount: 1,
        customHumanOnlyCount: custom.stats.humanOnlyCount,
      },
    }, now);
    const customItem = workspace.items.find((item) => item.schemeId === published.scheme.id)!;
    expect(customItem.aiLabels[0]?.code).toBe("responsive");
    expect(workspace.dimensions.find((dimension) => dimension.schemeId === published.scheme.id)?.origin)
      .toBe("custom");
    workspace = reviewCodingAssignments(database, project.id, [{ assignmentId: customItem.id, finalApplicability: "applicable", finalLabelCode: "responsive" }], now);
    expect(workspace.items.find((item) => item.id === customItem.id)?.reviewStatus).toBe("human_confirmed");
    expect(getProjectCodingWorkspace(database, project.id)?.items).toHaveLength(3);
    database.close();
  });
});
