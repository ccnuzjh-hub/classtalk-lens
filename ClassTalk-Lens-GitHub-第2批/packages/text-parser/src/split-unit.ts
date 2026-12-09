import type { SourceTurn, UtteranceUnit } from "@classtalk-lens/domain";

export interface SplitUtteranceResult {
  units: UtteranceUnit[];
  replacedUtteranceUnitId: string;
}

export interface MergeUtteranceResult {
  unit: UtteranceUnit;
  replacedUtteranceUnitIds: string[];
}

export function splitUtteranceUnit(
  sourceTurn: SourceTurn,
  unit: UtteranceUnit,
  parts: string[],
  now = new Date().toISOString(),
): SplitUtteranceResult {
  if (unit.sourceTurnId !== sourceTurn.id) {
    throw new Error("话语单元与来源话轮不匹配。");
  }
  if (parts.length < 2 || parts.length > 26) {
    throw new Error("一次切分必须生成 2 至 26 个话语单元。");
  }
  if (parts.some((part) => part.length === 0)) {
    throw new Error("切分结果不能包含空文本。");
  }
  if (parts.join("") !== sourceTurn.originalText) {
    throw new Error("切分文本必须按顺序完整还原来源话轮。");
  }

  const baseMatch = unit.utteranceId.match(/^(U\d{3,})$/);
  if (!baseMatch) {
    throw new Error("只能对尚未切分的基础话语编号执行切分。");
  }
  const baseId = baseMatch[1]!;

  return {
    replacedUtteranceUnitId: unit.id,
    units: parts.map((text, index) => {
      const utteranceId = `${baseId}${String.fromCharCode(65 + index)}`;
      return {
        ...unit,
        id: `${unit.projectId}:${utteranceId}`,
        utteranceId,
        sourceSegmentNumber: index + 1,
        text,
        aiStructuralRole: null,
        finalStructuralRole: null,
        reviewStatus: "unreviewed",
        updatedAt: now,
      };
    }),
  };
}

export function mergeSourceTurnUnits(
  sourceTurn: SourceTurn,
  units: UtteranceUnit[],
  now = new Date().toISOString(),
): MergeUtteranceResult {
  const ordered = [...units].sort(
    (left, right) => left.sourceSegmentNumber - right.sourceSegmentNumber,
  );
  if (ordered.length < 2) {
    throw new Error("合并至少需要两个话语单元。");
  }
  if (ordered.some((unit) => unit.sourceTurnId !== sourceTurn.id)) {
    throw new Error("只能合并同一来源话轮下的话语单元。");
  }
  if (ordered.some((unit) => unit.speaker !== sourceTurn.speaker)) {
    throw new Error("合并单元的说话人必须与来源话轮一致。");
  }
  if (ordered.map((unit) => unit.text).join("") !== sourceTurn.originalText) {
    throw new Error("待合并文本无法完整还原来源话轮。");
  }

  const sequence = String(sourceTurn.sourceTurnNumber).padStart(3, "0");
  const utteranceId = `U${sequence}`;
  const first = ordered[0]!;
  return {
    replacedUtteranceUnitIds: ordered.map((unit) => unit.id),
    unit: {
      ...first,
      id: `${first.projectId}:${utteranceId}`,
      utteranceId,
      sourceSegmentNumber: 1,
      text: sourceTurn.originalText,
      aiStructuralRole: null,
      finalStructuralRole: null,
      reviewStatus: "unreviewed",
      updatedAt: now,
    },
  };
}
