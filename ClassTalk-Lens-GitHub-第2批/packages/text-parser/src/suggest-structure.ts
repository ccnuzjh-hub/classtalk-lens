import type {
  DiscourseRelation,
  SourceTurn,
  StructuralRole,
  UtteranceUnit,
} from "@classtalk-lens/domain";

export const STRUCTURE_SUGGESTION_ENGINE_VERSION = "local_rules_v1.1";

export interface StructureSuggestion {
  engineVersion: typeof STRUCTURE_SUGGESTION_ENGINE_VERSION;
  generatedAt: string;
  utteranceUnits: UtteranceUnit[];
  relations: DiscourseRelation[];
  unitReasons: Record<string, string>;
  stats: {
    sourceTurnCount: number;
    utteranceUnitCount: number;
    splitSourceTurnCount: number;
    relationCount: number;
    generalizedMatchSourceTurnCount: number;
  };
}

export interface SuggestStructureOptions {
  now?: string;
  overrides?: SourceTurnStructureOverride[];
  patterns?: SourceTurnStructurePattern[];
}

export interface SourceTurnStructurePattern {
  speaker: SourceTurn["speaker"];
  exampleSourceText: string;
  minSimilarity: number;
  segments: Array<{
    exampleText: string;
    role: StructuralRole;
  }>;
}

export interface SourceTurnStructureOverride {
  speaker: SourceTurn["speaker"];
  sourceText: string;
  segments: Array<{
    text: string;
    role: StructuralRole;
  }>;
}

function paddedNumber(value: number): string {
  return String(value).padStart(3, "0");
}

function splitSentencesPreservingText(text: string): string[] {
  const pieces = text.match(/[^。！？!?；;]+[。！？!?；;]*\s*/gu);
  if (!pieces || pieces.length < 2 || pieces.join("") !== text) return [text];
  return pieces;
}

function normalizeForSimilarity(text: string): string {
  return text
    .normalize("NFKC")
    .toLocaleLowerCase("zh-CN")
    .replace(/[\p{P}\p{S}\s]/gu, "");
}

function characterBigrams(text: string): Set<string> {
  const characters = [...text];
  const bigrams = new Set<string>();
  for (let index = 0; index < characters.length - 1; index += 1) {
    bigrams.add(`${characters[index]}${characters[index + 1]}`);
  }
  return bigrams;
}

export function textSimilarity(left: string, right: string): number {
  const normalizedLeft = normalizeForSimilarity(left);
  const normalizedRight = normalizeForSimilarity(right);
  if (normalizedLeft === normalizedRight) return 1;
  if (normalizedLeft.length < 4 || normalizedRight.length < 4) return 0;
  const leftBigrams = characterBigrams(normalizedLeft);
  const rightBigrams = characterBigrams(normalizedRight);
  const intersection = [...leftBigrams].filter((item) => rightBigrams.has(item)).length;
  const union = new Set([...leftBigrams, ...rightBigrams]).size;
  return union === 0 ? 0 : intersection / union;
}

function matchPattern(
  sourceTurn: SourceTurn,
  sentenceParts: string[],
  patterns: SourceTurnStructurePattern[] | undefined,
): { pattern: SourceTurnStructurePattern; score: number } | null {
  let best: { pattern: SourceTurnStructurePattern; score: number } | null = null;
  for (const pattern of patterns ?? []) {
    if (
      pattern.speaker !== sourceTurn.speaker ||
      pattern.exampleSourceText === sourceTurn.originalText ||
      pattern.segments.length === 0 ||
      pattern.segments.length !== sentenceParts.length ||
      pattern.minSimilarity < 0.5 ||
      pattern.minSimilarity > 1
    ) continue;
    const scores = pattern.segments.map((segment, index) =>
      textSimilarity(segment.exampleText, sentenceParts[index]!),
    );
    if (scores.some((score) => score < pattern.minSimilarity)) continue;
    const score = scores.reduce((total, item) => total + item, 0) / scores.length;
    if (!best || score > best.score) best = { pattern, score };
  }
  return best;
}

function looksLikeQuestion(text: string): boolean {
  const value = text.trim();
  return (
    /^(?:请(?:你|大家|同学们)?|你(?:们)?|大家|谁|有谁)?(?:再|继续|来)?补充(?:一下|一点|几句|你的看法)?[。！!？?]?$/u.test(value) ||
    /[？?]\s*$/u.test(value) ||
    /^(请问|为什么|为何|怎么|怎样|如何|什么|谁|哪(?:个|些|里|儿)?|几|多少|是否|能否|有没有|是不是|能不能|可不可以|请.{0,8}(?:说|讲|解释|分析|判断|比较|概括|回答|找出))/u.test(value) ||
    /(?:吗|么|呢)[。！!；;]?$/u.test(value)
  );
}

function isReadingInstruction(text: string): boolean {
  return /(?:朗读|齐读|领读|读课文|读一遍|读一下|读出来|读给大家听|读(?:第[一二三四五六七八九十\d]+)?段)/u.test(text);
}

function startsGroupPresentation(text: string): boolean {
  return /(?:小组|各组|第[一二三四五六七八九十\d]+组).{0,20}(?:展示|汇报)|(?:展示|汇报).{0,20}(?:小组|各组)/u.test(text);
}

function looksLikeFeedback(text: string): boolean {
  return /^(很好|好[，,。！!]?|不错|真棒|对(?:了)?[，,。！!]?|正确|是的|可以|说得(?:很好|不错|对)|回答得(?:很好|不错|对)|不对|错误|不准确|应该是|准确来说|其实|再想想|没关系)/u.test(
    text.trim(),
  );
}

function teacherRole(text: string): StructuralRole {
  if (isReadingInstruction(text)) return "other";
  if (looksLikeQuestion(text)) return "question";
  if (looksLikeFeedback(text)) return "feedback";
  return "other";
}

function roleReason(role: StructuralRole, hasQuestionContext: boolean): string {
  if (role === "question") return "检测到明确的提问或请求学生补充回答。";
  if (role === "feedback") return "检测到对上一回答的肯定、纠正或引导表达。";
  if (role === "response" && hasQuestionContext) return "学生发言跟随最近的教师提问。";
  return "暂未检测到明确的提问、回答或反馈功能，建议人工核查。";
}

export function suggestStructure(
  sourceTurns: SourceTurn[],
  options: SuggestStructureOptions = {},
): StructureSuggestion {
  const now = options.now ?? new Date().toISOString();
  const orderedTurns = [...sourceTurns].sort(
    (left, right) => left.sourceTurnNumber - right.sourceTurnNumber,
  );
  const utteranceUnits: UtteranceUnit[] = [];
  const relations: DiscourseRelation[] = [];
  const unitReasons: Record<string, string> = {};
  const splitSourceTurnIds = new Set<string>();
  const generalizedMatchSourceTurnIds = new Set<string>();
  let lastQuestion: UtteranceUnit | null = null;
  let lastResponse: UtteranceUnit | null = null;
  let studentActivity: "reading" | "presentation" | null = null;

  for (const sourceTurn of orderedTurns) {
    if (sourceTurn.speaker === "teacher") {
      if (studentActivity) {
        lastQuestion = null;
        lastResponse = null;
      }
      studentActivity = startsGroupPresentation(sourceTurn.originalText)
        ? "presentation"
        : isReadingInstruction(sourceTurn.originalText)
          ? "reading"
          : null;
      if (studentActivity) {
        lastQuestion = null;
        lastResponse = null;
      }
    }
    const override = options.overrides?.find(
      (candidate) =>
        candidate.speaker === sourceTurn.speaker &&
        candidate.sourceText === sourceTurn.originalText &&
        candidate.segments.length > 0 &&
        candidate.segments.map((segment) => segment.text).join("") === sourceTurn.originalText,
    );
    const sentenceParts = splitSentencesPreservingText(sourceTurn.originalText);
    const patternMatch = override
      ? null
      : matchPattern(sourceTurn, sentenceParts, options.patterns);
    const teacherSentenceRoles = sentenceParts.map(teacherRole);
    const shouldSplitTeacherTurn =
      sourceTurn.speaker === "teacher" &&
      sentenceParts.length > 1 &&
      teacherSentenceRoles.includes("feedback") &&
      teacherSentenceRoles.includes("question");
    const parts = override
      ? override.segments.map((segment) => segment.text)
      : patternMatch
        ? sentenceParts
      : shouldSplitTeacherTurn
        ? sentenceParts
        : [sourceTurn.originalText];
    if (parts.length > 1) splitSourceTurnIds.add(sourceTurn.id);
    if (patternMatch) generalizedMatchSourceTurnIds.add(sourceTurn.id);

    for (const [partIndex, text] of parts.entries()) {
      const hasQuestionContext = lastQuestion !== null;
      let role: StructuralRole;
      if (override) {
        role = override.segments[partIndex]!.role;
      } else if (patternMatch) {
        role = patternMatch.pattern.segments[partIndex]!.role;
      } else if (sourceTurn.speaker === "teacher") {
        role = teacherRole(text);
      } else if (sourceTurn.speaker === "student") {
        role = studentActivity || looksLikeQuestion(text)
          ? "other"
          : hasQuestionContext
            ? "response"
            : "other";
      } else {
        role = looksLikeQuestion(text) ? "question" : "other";
      }
      // A student turn cannot be a teacher question, including when a learned rule matched.
      if (sourceTurn.speaker === "student" && (studentActivity || looksLikeQuestion(text) || role === "question")) {
        role = "other";
      }

      const baseId = `U${paddedNumber(sourceTurn.sourceTurnNumber)}`;
      const utteranceId = parts.length > 1
        ? `${baseId}${String.fromCharCode(65 + partIndex)}`
        : baseId;
      const unit: UtteranceUnit = {
        id: `${sourceTurn.projectId}:${utteranceId}`,
        projectId: sourceTurn.projectId,
        sourceTurnId: sourceTurn.id,
        utteranceId,
        sourceTurnNumber: sourceTurn.sourceTurnNumber,
        sourceSegmentNumber: partIndex + 1,
        speaker: sourceTurn.speaker,
        text,
        active: true,
        aiStructuralRole: role,
        finalStructuralRole: null,
        reviewStatus: "unreviewed",
        createdAt: now,
        updatedAt: now,
      };
      utteranceUnits.push(unit);
      unitReasons[unit.id] = sourceTurn.speaker === "student" && studentActivity
        ? studentActivity === "reading"
          ? "教师发起朗读活动，学生朗读内容按其他处理。"
          : "教师发起小组展示，学生展示期间的发言按其他处理。"
        : override
        ? "命中人工批准的校准案例覆盖规则。"
        : patternMatch
          ? `命中受控相似案例规则（相似度 ${Math.round(patternMatch.score * 100)}%）。`
        : roleReason(role, hasQuestionContext);

      if (role === "response" && lastQuestion) {
        relations.push({
          id: `${sourceTurn.projectId}:suggested:R${paddedNumber(relations.length + 1)}`,
          projectId: sourceTurn.projectId,
          sourceUtteranceUnitId: unit.id,
          targetUtteranceUnitId: lastQuestion.id,
          relationType: "responds_to",
          active: true,
          aiSuggested: true,
          reviewStatus: "unreviewed",
          runId: null,
          createdAt: now,
          updatedAt: now,
        });
        lastResponse = unit;
      } else if (role === "feedback" && lastResponse) {
        relations.push({
          id: `${sourceTurn.projectId}:suggested:R${paddedNumber(relations.length + 1)}`,
          projectId: sourceTurn.projectId,
          sourceUtteranceUnitId: unit.id,
          targetUtteranceUnitId: lastResponse.id,
          relationType: "feedback_on",
          active: true,
          aiSuggested: true,
          reviewStatus: "unreviewed",
          runId: null,
          createdAt: now,
          updatedAt: now,
        });
      }
      if (role === "question") lastQuestion = unit;
    }
  }

  return {
    engineVersion: STRUCTURE_SUGGESTION_ENGINE_VERSION,
    generatedAt: now,
    utteranceUnits,
    relations,
    unitReasons,
    stats: {
      sourceTurnCount: orderedTurns.length,
      utteranceUnitCount: utteranceUnits.length,
      splitSourceTurnCount: splitSourceTurnIds.size,
      relationCount: relations.length,
      generalizedMatchSourceTurnCount: generalizedMatchSourceTurnIds.size,
    },
  };
}
