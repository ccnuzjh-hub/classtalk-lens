import type { BuiltInCode, BuiltInDimensionCode } from "./codebooks";
import type { DiscourseRelation, UtteranceUnit } from "./schemas";

export const BUILT_IN_CODING_ENGINE_VERSION = "local_coding_rules_v1";

export interface BuiltInCodingSuggestion {
  schemeId: string;
  schemeVersion: string;
  dimensionId: string;
  dimensionCode: BuiltInDimensionCode;
  codingObjectId: string;
  applicability: "applicable";
  labelCode: BuiltInCode;
  rationale: string;
  contextText: string | null;
}

export interface BuiltInCodingRunResult {
  engineVersion: typeof BUILT_IN_CODING_ENGINE_VERSION;
  suggestions: BuiltInCodingSuggestion[];
  stats: {
    eligibleUnitCount: number;
    applicableCount: number;
    skippedOtherCount: number;
  };
}

interface Classification {
  labelCode: BuiltInCode;
  rationale: string;
}

function classifyQuestion(text: string): Classification {
  const rules: Array<{
    code: BuiltInCode;
    subcategory: string;
    pattern: RegExp;
    rationale: string;
  }> = [
    {
      code: "create",
      subcategory: "生成、计划或产生",
      pattern: /(设计|创作|想象|提出.{0,6}(?:方案|建议|假设)|生成|建构|如果是你.{0,8}(?:办法|方案))/u,
      rationale: "主要任务要求生成方案、假设或新结构。",
    },
    {
      code: "evaluate",
      subcategory: "核查或评判",
      pattern: /(评价|评判|是否合理|优缺点|支持.{0,5}反对|哪.{0,8}更(?:好|有效)|判断.{0,8}理由)/u,
      rationale: "主要任务要求依据标准进行判断或评判。",
    },
    {
      code: "analyze",
      subcategory: "区别、组织或归属",
      pattern: /(分析|区分|区别|结构|组织|动机|各部分.{0,6}关系|有效信息|无效信息)/u,
      rationale: "主要任务要求分解材料并分析部分之间的关系。",
    },
    {
      code: "apply",
      subcategory: "执行或实施",
      pattern: /(运用|利用|应用|根据所学|计算|朗读|执行|解决.{0,6}问题)/u,
      rationale: "主要任务要求在给定情境中执行或应用已有程序。",
    },
    {
      code: "understand",
      subcategory: "解释、总结、推断、比较或说明",
      pattern: /(解释|说明|概括|总结|归纳|推断|预测|比较|相同|不同|举例|分类|小标题|为什么|为何|怎么|如何)/u,
      rationale: "主要任务要求解释、概括、比较、推断或说明意义。",
    },
    {
      code: "remember",
      subcategory: "再认或回忆",
      pattern: /(写出|说出|列出|识别|找出|回忆|叫什么|是什么|谁|哪(?:个|些)|几|多少)/u,
      rationale: "主要任务要求再认或回忆已有知识。",
    },
  ];
  const matched = rules.find((rule) => rule.pattern.test(text));
  if (!matched && /(是否|是不是|对不对|有没有|能否|可不可以)/u.test(text)) {
    return {
      labelCode: "remember",
      rationale: "先判断其最符合再认子分类，再映射为知识型提问；仍需结合具体教学语境复核。",
    };
  }
  if (!matched) {
    return {
      labelCode: "understand",
      rationale: "该话语已由 P03 确认为教师提问；未出现更高阶认知操作时，按要求学生补充或陈述意义的说明子分类，映射为理解型提问。",
    };
  }
  return {
    labelCode: matched.code,
    rationale: `先判断为“${matched.subcategory}”子分类，再映射至对应主分类。${matched.rationale}关键词仅作为辅助，最终仍需按完整语义复核。`,
  };
}

function classifyResponse(text: string, questionText: string): Classification {
  if (/(不知道|没看懂|不会|不清楚|随便|没想法)/u.test(text)) {
    return {
      labelCode: "prestructural",
      rationale: `回答对问题“${questionText}”表现为未形成有效作答。`,
    };
  }
  if (
    /(如果.{0,20}(?:那么|就|可以|会)|假如|设想|我建议|这也可以用于|类似(?:的)?例子|就像|好比)/u.test(text)
  ) {
    return {
      labelCode: "extended_abstract",
      rationale: `回答相对问题“${questionText}”出现新情境迁移、假设或创新建构。`,
    };
  }
  if (
    /(因为.{0,30}所以|由于.{0,30}因此|相比|既.{0,20}又|不同.{0,20}相同|可以看出|由此说明|这说明)/u.test(text)
  ) {
    return {
      labelCode: "relational",
      rationale: `回答围绕问题“${questionText}”整合了因果、比较或归纳关系。`,
    };
  }
  if (
    /(首先.{0,40}其次|第一.{0,40}第二|一是.{0,40}二是|还有|另外)/u.test(text) ||
    (text.match(/[、；;]/gu)?.length ?? 0) >= 2
  ) {
    return {
      labelCode: "multistructural",
      rationale: `回答针对问题“${questionText}”列出多个信息点，但未检测到稳定的整合关系。`,
    };
  }
  return {
    labelCode: "unistructural",
    rationale: `回答与问题“${questionText}”形成单一陈述；本地规则未检测到多个信息点的稳定整合，需人工核查其有效性。`,
  };
}

function classifyFeedback(text: string, responseText: string): Classification {
  if (/(不对|错误|不准确|不应该|其实|应该是|准确来说|不过.{0,8}(?:不|错)|再想想)/u.test(text)) {
    return {
      labelCode: "corrective",
      rationale: `该反馈主要指出或重构学生回答“${responseText}”中的错误或不足。`,
    };
  }
  if (/(还有吗|补充|之间.{0,5}关系|归纳|为什么|如何|怎么|再看看|想一想|是不是|能不能)/u.test(text)) {
    return {
      labelCode: "guiding",
      rationale: `该反馈主要引导学生继续深化、补充或重组回答“${responseText}”。`,
    };
  }
  if (/(很好|不错|真棒|说得好|回答得好|思路清晰|逻辑性强|有创意|正确|对了)/u.test(text)) {
    return {
      labelCode: "encouraging",
      rationale: `该反馈主要肯定学生回答“${responseText}”，功能以增强参与动机为主。`,
    };
  }
  if (/[？?]/u.test(text)) {
    return {
      labelCode: "guiding",
      rationale: `该话语已由 P03 确认为针对回答“${responseText}”的反馈；其疑问形式主要推动继续作答，先判断为追问补充子分类，再映射为启发型反馈。`,
    };
  }
  return {
    labelCode: "encouraging",
    rationale: `该话语已由 P03 确认为针对回答“${responseText}”的反馈；未检测到纠正或深化功能时，按通用肯定/承接子分类映射为鼓励型反馈。`,
  };
}

function suggestion(
  unit: UtteranceUnit,
  dimensionCode: BuiltInDimensionCode,
  classification: Classification,
  contextText: string | null,
): BuiltInCodingSuggestion {
  const schemeId = `builtin_${dimensionCode}`;
  return {
    schemeId,
    schemeVersion: `${schemeId}@1.0.0`,
    dimensionId: `${schemeId}:${dimensionCode}`,
    dimensionCode,
    codingObjectId: unit.id,
    applicability: "applicable",
    labelCode: classification.labelCode,
    rationale: classification.rationale,
    contextText,
  };
}

export function runBuiltInCoding(
  units: UtteranceUnit[],
  relations: DiscourseRelation[],
): BuiltInCodingRunResult {
  const unfinished = units.filter((unit) => unit.finalStructuralRole === null);
  if (unfinished.length > 0) {
    throw new Error(`仍有 ${unfinished.length} 个话语单元未确认结构角色，请先完成 P03。`);
  }
  const unitsById = new Map(units.map((unit) => [unit.id, unit]));
  const outgoingRelations = new Map<string, DiscourseRelation[]>();
  for (const relation of relations) {
    const current = outgoingRelations.get(relation.sourceUtteranceUnitId) ?? [];
    current.push(relation);
    outgoingRelations.set(relation.sourceUtteranceUnitId, current);
  }
  const suggestions: BuiltInCodingSuggestion[] = [];
  let skippedOtherCount = 0;
  for (const unit of units) {
    if (unit.speaker === "teacher" && unit.finalStructuralRole === "question") {
      suggestions.push(suggestion(
        unit,
        "teacher_question_bloom",
        classifyQuestion(unit.text),
        null,
      ));
      continue;
    }
    if (unit.speaker === "student" && unit.finalStructuralRole === "response") {
      const relation = (outgoingRelations.get(unit.id) ?? []).find(
        (candidate) => candidate.relationType === "responds_to",
      );
      const question = relation ? unitsById.get(relation.targetUtteranceUnitId) : null;
      if (question) {
        suggestions.push(suggestion(
          unit,
          "student_response_solo",
          classifyResponse(unit.text, question.text),
          question.text,
        ));
      }
      continue;
    }
    if (unit.speaker === "teacher" && unit.finalStructuralRole === "feedback") {
      const relation = (outgoingRelations.get(unit.id) ?? []).find(
        (candidate) => candidate.relationType === "feedback_on",
      );
      const response = relation ? unitsById.get(relation.targetUtteranceUnitId) : null;
      if (response) {
        suggestions.push(suggestion(
          unit,
          "teacher_feedback_type",
          classifyFeedback(unit.text, response.text),
          response.text,
        ));
      }
      continue;
    }
    skippedOtherCount += 1;
  }
  return {
    engineVersion: BUILT_IN_CODING_ENGINE_VERSION,
    suggestions,
    stats: {
      eligibleUnitCount: suggestions.length,
      applicableCount: suggestions.length,
      skippedOtherCount,
    },
  };
}
