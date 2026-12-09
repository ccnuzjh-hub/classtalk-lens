import { describe, expect, it } from "vitest";

import {
  mergeSourceTurnUnits,
  parseTranscript,
  splitUtteranceUnit,
  suggestStructure,
} from "../src";

const now = "2026-11-15T08:00:00.000Z";

describe("parseTranscript", () => {
  it("parses Chinese and English separators into stable source turns", () => {
    const result = parseTranscript(
      "教师：两只盘子的水滴数量有什么不同？\n学生: 左边的盘子先积满水滴。",
      { projectId: "p1", now },
    );

    expect(result.issues).toEqual([]);
    expect(result.sourceTurns).toHaveLength(2);
    expect(result.utteranceUnits.map((unit) => unit.utteranceId)).toEqual([
      "U001",
      "U002",
    ]);
    expect(result.utteranceUnits.map((unit) => unit.speaker)).toEqual([
      "teacher",
      "student",
    ]);
  });

  it("reports malformed and unknown-speaker lines without inventing turns", () => {
    const result = parseTranscript("没有冒号\n校长：请开始。", {
      projectId: "p1",
      now,
    });

    expect(result.sourceTurns).toEqual([]);
    expect(result.issues.map((issue) => issue.code)).toEqual([
      "missing_separator",
      "unknown_speaker",
    ]);
  });
});

describe("suggestStructure", () => {
  it("suggests a feedback-question split, roles and valid relations", () => {
    const parsed = parseTranscript(
      "教师：为什么冰块放在金属盘上融化得更快？\n学生：因为金属盘能更快传递热量。\n教师：说得不错。两只盘子的水滴数量有什么不同？",
      { projectId: "p1", now },
    );

    const suggestion = suggestStructure(parsed.sourceTurns, { now });

    expect(suggestion.utteranceUnits.map((unit) => unit.utteranceId)).toEqual([
      "U001",
      "U002",
      "U003A",
      "U003B",
    ]);
    expect(suggestion.utteranceUnits.map((unit) => unit.aiStructuralRole)).toEqual([
      "question",
      "response",
      "feedback",
      "question",
    ]);
    expect(suggestion.relations.map((relation) => relation.relationType)).toEqual([
      "responds_to",
      "feedback_on",
    ]);
    expect(suggestion.stats.splitSourceTurnCount).toBe(1);
    expect(
      suggestion.utteranceUnits
        .filter((unit) => unit.sourceTurnId === parsed.sourceTurns[2]!.id)
        .map((unit) => unit.text)
        .join(""),
    ).toBe(parsed.sourceTurns[2]!.originalText);
  });

  it("does not split an ordinary single-function question", () => {
    const parsed = parseTranscript(
      "教师：请概括纸风车实验的主要过程。\n学生：我们先粘好纸叶，然后记录了转动的圈数。",
      { projectId: "p1", now },
    );

    const suggestion = suggestStructure(parsed.sourceTurns, { now });

    expect(suggestion.utteranceUnits).toHaveLength(2);
    expect(suggestion.utteranceUnits[0]?.aiStructuralRole).toBe("question");
    expect(suggestion.utteranceUnits[1]?.aiStructuralRole).toBe("response");
    expect(suggestion.relations[0]?.relationType).toBe("responds_to");
  });

  it("treats a reading instruction and the following recitation as other", () => {
    const parsed = parseTranscript(
      "教师：谁来朗读小风车记录卡的第一行？\n学生：三片纸叶在橙色的灯光下转动。\n教师：记录卡写的是哪种装置？\n学生：写的是一架三片叶子的纸风车。",
      { projectId: "p1", now },
    );
    const suggestion = suggestStructure(parsed.sourceTurns, { now });
    expect(suggestion.utteranceUnits.map((unit) => unit.aiStructuralRole)).toEqual([
      "other", "other", "question", "response",
    ]);
    expect(suggestion.relations).toHaveLength(1);
  });

  it("marks student turns during group presentation as other", () => {
    const parsed = parseTranscript(
      "教师：请第二小组展示纸叶模型。\n学生：你的纸叶转了几圈？\n学生：我的纸叶转了七圈。\n教师：你根据记录卡哪一栏得出这个结论？\n学生：因为第二栏记录了风车圈数。",
      { projectId: "p1", now },
    );
    const suggestion = suggestStructure(parsed.sourceTurns, { now });
    expect(suggestion.utteranceUnits.map((unit) => unit.aiStructuralRole)).toEqual([
      "other", "other", "other", "question", "response",
    ]);
  });

  it("never suggests a student question as a teacher question", () => {
    const parsed = parseTranscript(
      "教师：观察纸叶时，你看到了什么？\n学生：能先换一张圆形纸吗？",
      { projectId: "p1", now },
    );
    const suggestion = suggestStructure(parsed.sourceTurns, { now });
    expect(suggestion.utteranceUnits[1]?.aiStructuralRole).toBe("other");
    expect(suggestion.relations).toHaveLength(0);
  });

  it("recognizes a request to add another answer as a question", () => {
    const parsed = parseTranscript(
      "教师：请大家再补充一点。\n学生：还可以看到风车边缘有一道折痕。",
      { projectId: "p1", now },
    );
    const suggestion = suggestStructure(parsed.sourceTurns, { now });
    expect(suggestion.utteranceUnits.map((unit) => unit.aiStructuralRole)).toEqual([
      "question", "response",
    ]);
  });

  it("applies an approved source-turn override without changing the source text", () => {
    const parsed = parseTranscript("教师：好，继续测量纸桥的长度。", {
      projectId: "p1",
      now,
    });
    const suggestion = suggestStructure(parsed.sourceTurns, {
      now,
      overrides: [{
        speaker: "teacher",
        sourceText: "好，继续测量纸桥的长度。",
        segments: [{ text: "好，继续测量纸桥的长度。", role: "other" }],
      }],
    });

    expect(suggestion.utteranceUnits[0]?.aiStructuralRole).toBe("other");
    expect(suggestion.unitReasons["p1:U001"]).toContain("校准案例");
  });

  it("applies a strict similar-turn pattern while preserving the new text", () => {
    const parsed = parseTranscript("教师：好，继续测量纸桥的长度吧。", {
      projectId: "p1",
      now,
    });
    const suggestion = suggestStructure(parsed.sourceTurns, {
      now,
      patterns: [{
        speaker: "teacher",
        exampleSourceText: "好，继续测量纸桥的长度。",
        minSimilarity: 0.65,
        segments: [{ exampleText: "好，继续测量纸桥的长度。", role: "other" }],
      }],
    });

    expect(suggestion.utteranceUnits[0]?.text).toBe("好，继续测量纸桥的长度吧。");
    expect(suggestion.utteranceUnits[0]?.aiStructuralRole).toBe("other");
    expect(suggestion.unitReasons["p1:U001"]).toContain("相似度");
    expect(suggestion.stats.generalizedMatchSourceTurnCount).toBe(1);
  });
});

describe("splitUtteranceUnit", () => {
  it("splits feedback and question while preserving source text and speaker", () => {
    const parsed = parseTranscript("教师：说得不错。两只盘子的水滴数量有什么不同？", {
      projectId: "p1",
      now,
    });
    const sourceTurn = parsed.sourceTurns[0]!;
    const unit = {
      ...parsed.utteranceUnits[0]!,
      id: "p1:U044",
      utteranceId: "U044",
      sourceTurnNumber: 44,
    };

    const result = splitUtteranceUnit(
      sourceTurn,
      unit,
      ["说得不错。", "两只盘子的水滴数量有什么不同？"],
      now,
    );

    expect(result.units.map((item) => item.utteranceId)).toEqual([
      "U044A",
      "U044B",
    ]);
    expect(result.units.map((item) => item.sourceSegmentNumber)).toEqual([1, 2]);
    expect(result.units.map((item) => item.text).join("")).toBe(
      sourceTurn.originalText,
    );
    expect(new Set(result.units.map((item) => item.speaker))).toEqual(
      new Set(["teacher"]),
    );
  });

  it("merges split units back to the immutable source turn", () => {
    const parsed = parseTranscript("教师：说得不错。两只盘子的水滴数量有什么不同？", {
      projectId: "p1",
      now,
    });
    const split = splitUtteranceUnit(
      parsed.sourceTurns[0]!,
      parsed.utteranceUnits[0]!,
      ["说得不错。", "两只盘子的水滴数量有什么不同？"],
      now,
    );

    const merged = mergeSourceTurnUnits(
      parsed.sourceTurns[0]!,
      split.units,
      now,
    );

    expect(merged.unit.utteranceId).toBe("U001");
    expect(merged.unit.text).toBe("说得不错。两只盘子的水滴数量有什么不同？");
    expect(merged.unit.finalStructuralRole).toBeNull();
    expect(merged.replacedUtteranceUnitIds).toHaveLength(2);
  });
});
