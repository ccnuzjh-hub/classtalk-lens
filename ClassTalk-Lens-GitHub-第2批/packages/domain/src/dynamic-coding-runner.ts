import type {
  CodingApplicability,
  CodingSchemeBundle,
  DiscourseRelation,
  LabelDefinition,
  SchemeDimension,
  UtteranceUnit,
} from "./schemas";

export const DYNAMIC_CODING_ENGINE_VERSION = "local_dynamic_framework_v1";

export interface DynamicCodingSuggestion {
  schemeId: string;
  schemeVersion: string;
  dimensionId: string;
  dimensionCode: string;
  codingObjectId: string;
  applicability: CodingApplicability | null;
  labelCode: string | null;
  rationale: string;
  contextText: string | null;
}

export interface DynamicCodingRunResult {
  engineVersion: typeof DYNAMIC_CODING_ENGINE_VERSION;
  suggestions: DynamicCodingSuggestion[];
  stats: {
    selectedSchemeCount: number;
    eligibleUnitCount: number;
    suggestedLabelCount: number;
    humanOnlyCount: number;
    skippedNotApplicableCount: number;
  };
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
}

function bigrams(value: string): Set<string> {
  const normalized = normalize(value);
  if (normalized.length < 2) return new Set(normalized ? [normalized] : []);
  return new Set(Array.from({ length: normalized.length - 1 }, (_, index) =>
    normalized.slice(index, index + 2),
  ));
}

function jaccard(left: string, right: string): number {
  const a = bigrams(left);
  const b = bigrams(right);
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) if (b.has(item)) intersection += 1;
  return intersection / (a.size + b.size - intersection);
}

function relationContext(
  dimension: SchemeDimension,
  unit: UtteranceUnit,
  unitsById: Map<string, UtteranceUnit>,
  relations: DiscourseRelation[],
): { eligible: boolean; contextText: string | null } {
  const required = dimension.applicability.requiredRelation;
  if (!required) return { eligible: true, contextText: null };
  const relation = relations.find((candidate) =>
    candidate.relationType === required.type &&
    (required.direction === "outgoing"
      ? candidate.sourceUtteranceUnitId === unit.id
      : candidate.targetUtteranceUnitId === unit.id),
  );
  if (!relation) return { eligible: false, contextText: null };
  const contextId = required.direction === "outgoing"
    ? relation.targetUtteranceUnitId
    : relation.sourceUtteranceUnitId;
  return { eligible: true, contextText: unitsById.get(contextId)?.text ?? null };
}

function labelEvidence(
  bundle: CodingSchemeBundle,
  dimension: SchemeDimension,
  label: LabelDefinition,
  unitText: string,
  contextText: string | null,
): { score: number; source: "example" | "definition" } {
  const examples = bundle.examples.filter((example) =>
    example.approved &&
    example.dimensionId === dimension.id &&
    example.applicability === "applicable" &&
    example.labelCodes.includes(label.code),
  );
  const exampleScore = examples.reduce((maximum, example) => {
    const textScore = jaccard(unitText, example.text);
    const contextScore = contextText && example.context
      ? jaccard(contextText, example.context)
      : 0;
    const combined = textScore >= 0.1
      ? textScore * 0.8 + contextScore * 0.2
      : 0;
    return Math.max(maximum, combined);
  }, 0);
  const definitionScore = jaccard(unitText, [
    label.displayName,
    label.operationalDefinition,
    label.inclusionCriteria,
    label.boundaryRule,
  ].join(" ")) * 0.65;
  return exampleScore >= definitionScore
    ? { score: exampleScore, source: "example" }
    : { score: definitionScore, source: "definition" };
}

export function runDynamicCoding(
  bundles: CodingSchemeBundle[],
  units: UtteranceUnit[],
  relations: DiscourseRelation[],
): DynamicCodingRunResult {
  const unfinished = units.filter((unit) => unit.finalStructuralRole === null);
  if (unfinished.length > 0) {
    throw new Error(`仍有 ${unfinished.length} 个话语单元未确认结构角色，请先完成 P03。`);
  }
  const unitsById = new Map(units.map((unit) => [unit.id, unit]));
  const suggestions: DynamicCodingSuggestion[] = [];
  let skippedNotApplicableCount = 0;
  let suggestedLabelCount = 0;

  for (const bundle of bundles) {
    if (bundle.scheme.origin !== "custom" || bundle.scheme.status !== "published") {
      throw new Error("动态编码只能运行已发布的自定义框架。");
    }
    for (const dimension of bundle.dimensions) {
      const labels = bundle.labels.filter((label) => label.dimensionId === dimension.id);
      for (const unit of units) {
        const roleEligible = dimension.applicability.speakerRoles.includes(unit.speaker) &&
          unit.finalStructuralRole !== null &&
          dimension.applicability.structuralRoles.includes(unit.finalStructuralRole);
        const relation = roleEligible
          ? relationContext(dimension, unit, unitsById, relations)
          : { eligible: false, contextText: null };
        if (!roleEligible || !relation.eligible) {
          skippedNotApplicableCount += 1;
          continue;
        }
        const ranked = labels
          .map((label) => ({
            label,
            ...labelEvidence(bundle, dimension, label, unit.text, relation.contextText),
          }))
          .sort((left, right) => right.score - left.score);
        const best = ranked[0];
        const threshold = bundle.examples.some((example) =>
          example.approved && example.dimensionId === dimension.id,
        ) ? 0.16 : 0.12;
        const hasSuggestion = Boolean(best && best.score >= threshold);
        if (hasSuggestion) suggestedLabelCount += 1;
        suggestions.push({
          schemeId: bundle.scheme.id,
          schemeVersion: bundle.scheme.version,
          dimensionId: dimension.id,
          dimensionCode: dimension.code,
          codingObjectId: unit.id,
          applicability: hasSuggestion ? "applicable" : null,
          labelCode: hasSuggestion ? best!.label.code : null,
          rationale: hasSuggestion
            ? `依据${best!.source === "example" ? "已确认示例" : "标签定义与纳入标准"}的文本相似证据，建议“${best!.label.displayName}”（证据分 ${Math.round(best!.score * 100)}%）。该建议仍需人工结合完整语境复核。`
            : "该单元满足框架适用条件，但现有标签定义和已确认示例未提供足够区分证据；系统不强行猜测标签，请人工判断。",
          contextText: relation.contextText,
        });
      }
    }
  }
  return {
    engineVersion: DYNAMIC_CODING_ENGINE_VERSION,
    suggestions,
    stats: {
      selectedSchemeCount: bundles.length,
      eligibleUnitCount: suggestions.length,
      suggestedLabelCount,
      humanOnlyCount: suggestions.length - suggestedLabelCount,
      skippedNotApplicableCount,
    },
  };
}
