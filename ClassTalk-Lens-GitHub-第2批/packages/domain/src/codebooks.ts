import {
  BUILT_IN_DIMENSION_CODES,
  STUDENT_RESPONSE_CODES,
  TEACHER_FEEDBACK_CODES,
  TEACHER_QUESTION_CODES,
} from "./constants";
import type { CodingSchemeBundle, SchemeExample } from "./schemas";

export type BuiltInDimensionCode = (typeof BUILT_IN_DIMENSION_CODES)[number];
export type TeacherQuestionCode = (typeof TEACHER_QUESTION_CODES)[number];
export type StudentResponseCode = (typeof STUDENT_RESPONSE_CODES)[number];
export type TeacherFeedbackCode = (typeof TEACHER_FEEDBACK_CODES)[number];
export type BuiltInCode =
  | TeacherQuestionCode
  | StudentResponseCode
  | TeacherFeedbackCode;

export interface CodebookSubcategory {
  name: string;
  definition?: string;
  cues: readonly string[];
  examples: readonly string[];
}

export interface CodebookLabel<TCode extends BuiltInCode = BuiltInCode> {
  code: TCode;
  name: string;
  definition: string;
  subcategories: readonly CodebookSubcategory[];
}

export interface DecisionExample<TCode extends BuiltInCode = BuiltInCode> {
  input: string;
  rationale: string;
  code: TCode;
}

export interface BuiltInCodebook<TCode extends BuiltInCode = BuiltInCode> {
  id: string;
  version: string;
  name: string;
  dimension: BuiltInDimensionCode;
  target: {
    speaker: "teacher" | "student";
    structuralRole: "question" | "response" | "feedback";
  };
  outputLevel: "primary_only";
  labels: readonly CodebookLabel<TCode>[];
  rules: readonly string[];
  decisionExamples: readonly DecisionExample<TCode>[];
}

export const TEACHER_QUESTION_CODEBOOK = {
  id: "builtin_teacher_question_bloom",
  version: "1.0.0",
  name: "教师提问分类（Bloom 六类）",
  dimension: "teacher_question_bloom",
  target: { speaker: "teacher", structuralRole: "question" },
  outputLevel: "primary_only",
  labels: [
    {
      code: "remember",
      name: "知识型提问",
      definition: "从长时记忆中提取知识。",
      subcategories: [
        {
          name: "再认",
          cues: ["识别"],
          examples: [
            "请你在有多种不同的两栖动物图片中识别青蛙。",
            "在身边环境中找出等腰三角形。",
          ],
        },
        {
          name: "回忆",
          cues: ["追忆", "提取"],
          examples: [
            "请写出二氧化碳的化学式。",
            "请说出四大名著的名字。",
          ],
        },
      ],
    },
    {
      code: "understand",
      name: "理解型提问",
      definition: "构建教学信息意义。",
      subcategories: [
        {
          name: "解释",
          cues: ["澄清", "释义", "陈述", "翻译"],
          examples: [
            "请解释‘为人民服务’的意义。",
            "请把这道应用题转化为代数式求解。",
          ],
        },
        {
          name: "举例",
          cues: ["举例"],
          examples: [
            "请你介绍讽刺文学的代表人物。",
            "请你说出当地的一个历史遗迹。",
          ],
        },
        {
          name: "分类",
          cues: ["分类", "归类"],
          examples: [
            "请你列出世界上各个国家中的意识形态类型。",
            "请你对当地不同物种进行分类。",
          ],
        },
        {
          name: "总结",
          cues: ["概括", "归纳"],
          examples: [
            "请你对电影中的事件进行总结。",
            "请你给该文学片段写一个小标题。",
          ],
        },
        {
          name: "推断",
          cues: ["推断", "外推", "内推", "归纳"],
          examples: [
            "请你根据该文章中的两人的对话，推断他们之间的关系。",
            "请你观察该数列，预测后面应该出现的数字。",
          ],
        },
        {
          name: "比较",
          cues: ["对比", "对应", "匹配"],
          examples: [
            "请你解释心脏为什么与水泵工作原理类似。",
            "请你介绍一下两篇文章之间的相似和不同之处。",
          ],
        },
        {
          name: "说明",
          cues: ["建模", "建构"],
          examples: [
            "请你解释一下一战爆发的根本原因。",
            "请你描述该项政策是如何影响市场经济的。",
          ],
        },
      ],
    },
    {
      code: "apply",
      name: "应用型提问",
      definition: "在给定情境中应用程序。",
      subcategories: [
        {
          name: "执行",
          cues: ["执行", "贯彻"],
          examples: [
            "你可以朗读一下这篇文章吗？",
            "请你对多位数的整数做除法。",
          ],
        },
        {
          name: "实施",
          cues: ["利用"],
          examples: [
            "请你设计一个实验验证这个假设。",
            "请你利用所学的历史知识，解释五四运动对中国现代文学的影响。",
          ],
        },
      ],
    },
    {
      code: "analyze",
      name: "分析型提问",
      definition: "将材料分解并探讨各部分关系。",
      subcategories: [
        {
          name: "区别",
          cues: ["辨别", "区分", "集中", "选择"],
          examples: [
            "请你介绍一下文中的主要人物和非主要人物之间的关系。",
            "请你区分出该数学题中的有效信息和无效信息。",
          ],
        },
        {
          name: "组织",
          cues: ["发现", "连贯", "整合", "概述", "整理提纲", "结构化"],
          examples: [
            "请你介绍该生态圈中生产者、消费者、分解者是如何相互依赖的。",
            "请你对各国历史进行归类并解释。",
          ],
        },
        {
          name: "归属",
          cues: ["解构"],
          examples: [
            "请你根据文章内容判断作者的观点。",
            "请你分析文章中的一个人物的动机。",
          ],
        },
      ],
    },
    {
      code: "evaluate",
      name: "评价型提问",
      definition: "基于标准做出判断。",
      subcategories: [
        {
          name: "核查",
          cues: ["协调", "探测", "监控", "检测"],
          examples: [
            "请你找出该方案的步骤是否存在错误，是否能够得到正确的结果。",
            "请你找出文章中存在的逻辑矛盾之处。",
          ],
        },
        {
          name: "评判",
          cues: ["判断"],
          examples: [
            "请你判断下面两个方法谁能够更有效地解决问题并给出你的理由。",
            "请你告诉我支持在该地执行政策的理由或反对的理由。",
          ],
        },
      ],
    },
    {
      code: "create",
      name: "创造型提问",
      definition: "将要素整合为新的结构。",
      subcategories: [
        {
          name: "生成",
          cues: ["假设"],
          examples: [
            "请你归纳几种解释植物需要阳光的科学假设。",
            "请你根据现实情况，提出几种能够改变该地经济发展模式的建议。",
          ],
        },
        {
          name: "计划",
          cues: ["设计"],
          examples: [
            "请你为该图片中的场景想象出一个故事情节。",
            "请你设计一个方案来检验声音对人是否存在压力的影响。",
          ],
        },
        {
          name: "产生",
          cues: ["建构"],
          examples: [
            "请你以学过的知识来说说你会提出什么样的方案。",
            "请你说说，如果是你的话你会用什么样的办法去解决这个问题。",
          ],
        },
      ],
    },
  ],
  rules: [
    "最终编码只能输出六个主分类之一，不能输出子分类。",
    "关键词、相关词和示例仅作为判定线索，不能机械匹配。",
    "依据问题要求学生完成的主要认知操作确定主分类。",
  ],
  decisionExamples: [],
} as const satisfies BuiltInCodebook<TeacherQuestionCode>;

export const STUDENT_RESPONSE_CODEBOOK = {
  id: "builtin_student_response_solo",
  version: "1.0.0",
  name: "学生回答分类（SOLO 五类）",
  dimension: "student_response_solo",
  target: { speaker: "student", structuralRole: "response" },
  outputLevel: "primary_only",
  labels: [
    {
      code: "prestructural",
      name: "前结构层次",
      definition: "学生未理解问题或答非所问，信息混乱、无效或胡说。",
      subcategories: [
        {
          name: "无意义应答型",
          definition: "含糊陈述、无因果、无主体。",
          cues: ["不知道", "没看懂", "随便"],
          examples: [],
        },
        {
          name: "错误使用型",
          definition: "错误使用概念、术语、公式或知识。",
          cues: [],
          examples: [],
        },
      ],
    },
    {
      code: "unistructural",
      name: "单点结构层次",
      definition: "只涉及一个有效信息点，回答简单但基本相关。",
      subcategories: [
        {
          name: "识别型",
          definition: "简单判断句。",
          cues: ["是XX", "叫做XX", "选择XX"],
          examples: [],
        },
        {
          name: "简单回忆型",
          definition: "单句列举。",
          cues: ["写出", "说出", "列出"],
          examples: [],
        },
        {
          name: "简单推测型",
          definition: "主观判断。",
          cues: ["可能是", "我觉得"],
          examples: [],
        },
      ],
    },
    {
      code: "multistructural",
      name: "多点结构层次",
      definition: "列出多个要点但缺乏逻辑联系，属于‘堆砌’。",
      subcategories: [
        {
          name: "罗列型",
          definition: "并列句。",
          cues: ["首先", "其次", "还有"],
          examples: [],
        },
        {
          name: "重复型",
          definition: "使用不同词语表达相同或相近的信息，但未形成进一步整合。",
          cues: [],
          examples: [],
        },
      ],
    },
    {
      code: "relational",
      name: "关联结构层次",
      definition: "整合多个信息点，形成因果、对比等结构化回答。",
      subcategories: [
        {
          name: "因果整合型",
          definition: "复合句。",
          cues: ["因为", "所以", "导致"],
          examples: [],
        },
        {
          name: "比较分析型",
          definition: "对比结构。",
          cues: ["相比", "不同", "相似"],
          examples: [],
        },
        {
          name: "归纳总结型",
          cues: ["所以", "可以看出", "总结"],
          examples: [],
        },
        {
          name: "解释建构型",
          cues: ["说明", "解释", "呈现"],
          examples: [],
        },
      ],
    },
    {
      code: "extended_abstract",
      name: "抽象拓展层次",
      definition: "迁移到新情境、提出新观点或创新性概括。",
      subcategories: [
        {
          name: "假设推演型",
          cues: ["如果", "设想"],
          examples: [],
        },
        {
          name: "类比隐喻型",
          cues: ["就像", "这好比"],
          examples: [],
        },
        {
          name: "创新建构型",
          cues: ["我建议", "也可以设想"],
          examples: [],
        },
        {
          name: "抽象迁移型",
          cues: ["这也可以用于", "类似例子"],
          examples: [],
        },
      ],
    },
  ],
  rules: [
    "最终编码只能输出五个主分类之一，不能输出子类型。",
    "必须结合教师提问判断学生回答的有效信息点及其结构。",
    "回答长短不能直接决定 SOLO 层次。",
    "出现多个词语或多个句子，不代表一定属于多点结构或关联结构。",
    "出现‘因为’‘所以’等词语，不代表一定属于关联结构；必须判断是否真正整合了多个有效信息点。",
    "出现‘如果’等词语，不代表一定属于抽象拓展；必须判断是否真正实现了超越当前情境的迁移或创新。",
    "一个问题下多个学生回答必须分别分类，不能合并后统一判断。",
  ],
  decisionExamples: [],
} as const satisfies BuiltInCodebook<StudentResponseCode>;

export const TEACHER_FEEDBACK_CODEBOOK = {
  id: "builtin_teacher_feedback_type",
  version: "1.0.0",
  name: "教师反馈分类（三类）",
  dimension: "teacher_feedback_type",
  target: { speaker: "teacher", structuralRole: "feedback" },
  outputLevel: "primary_only",
  labels: [
    {
      code: "corrective",
      name: "纠正型反馈",
      definition: "明确指出错误或不足。",
      subcategories: [
        {
          name: "直接否定型",
          cues: ["不对", "错误", "不准确"],
          examples: [],
        },
        {
          name: "委婉否定型",
          cues: ["是不是？", "可能？"],
          examples: [],
        },
        {
          name: "纠错重构型",
          cues: ["其实", "应该是", "准确来说"],
          examples: [],
        },
      ],
    },
    {
      code: "guiding",
      name: "启发型反馈",
      definition: "引导深化思考。",
      subcategories: [
        {
          name: "追问补充型",
          cues: ["还有吗？", "补充一下？"],
          examples: [],
        },
        {
          name: "结构整合型",
          cues: ["之间有什么关系？", "归纳一下？"],
          examples: [],
        },
        {
          name: "逻辑重构型",
          cues: ["为什么？", "如何导致？"],
          examples: [],
        },
      ],
    },
    {
      code: "encouraging",
      name: "鼓励型反馈",
      definition: "增强参与动机。",
      subcategories: [
        {
          name: "通用表扬型",
          cues: ["很好", "不错", "棒"],
          examples: [],
        },
        {
          name: "内容表扬型",
          cues: ["思路清晰", "逻辑性强"],
          examples: [],
        },
        {
          name: "迁移创新鼓励型",
          cues: ["还能用在哪里？", "很有创意！"],
          examples: [],
        },
      ],
    },
  ],
  rules: [
    "最终编码只能输出三个主分类之一，不能输出子分类。",
    "输入中的教师反馈已经由前序步骤确认，本步骤不得重新判断其是否属于反馈。",
    "如果前序步骤已经将‘反馈+追问’拆分，本步骤只对拆出的反馈部分进行分类。",
    "一个反馈同时包含多种功能时，根据其主要功能确定一个主分类。",
    "不得仅凭‘很好’‘为什么’‘是不是’等单个词语机械分类，应结合该反馈对学生回答所发挥的主要作用判断。",
  ],
  decisionExamples: [
    {
      input: "很好，你的答案很准确。",
      rationale: "主要功能是肯定。",
      code: "encouraging",
    },
    {
      input: "很好，不过这里还不准确，应该理解为……",
      rationale: "主要功能是纠正。",
      code: "corrective",
    },
    {
      input: "很好，你已经说出了两个特点，可以再看看它们之间有什么关系。",
      rationale: "主要功能是引导学生深化和整合。",
      code: "guiding",
    },
  ],
} as const satisfies BuiltInCodebook<TeacherFeedbackCode>;

export const BUILT_IN_CODEBOOKS = {
  teacher_question_bloom: TEACHER_QUESTION_CODEBOOK,
  student_response_solo: STUDENT_RESPONSE_CODEBOOK,
  teacher_feedback_type: TEACHER_FEEDBACK_CODEBOOK,
} as const;

export function getBuiltInCodebook(
  dimension: BuiltInDimensionCode,
): BuiltInCodebook {
  return BUILT_IN_CODEBOOKS[dimension];
}

export function isAllowedBuiltInCode(
  dimension: BuiltInDimensionCode,
  code: string,
): code is BuiltInCode {
  return BUILT_IN_CODEBOOKS[dimension].labels.some((label) => label.code === code);
}

export function getBuiltInLabelName(
  dimension: BuiltInDimensionCode,
  code: string,
): string | null {
  const label = BUILT_IN_CODEBOOKS[dimension].labels.find(
    (candidate) => candidate.code === code,
  );
  return label?.name ?? null;
}

const builtInCreatedAt = "2026-11-16T00:00:00.000Z";

function toBuiltInSchemeBundle(
  manual: BuiltInCodebook,
  requiredRelation: "responds_to" | "feedback_on" | null,
): CodingSchemeBundle {
  const dimensionId = `${manual.id}:${manual.dimension}`;
  const schemeVersion = `${manual.id}@${manual.version}`;

  const labels = manual.labels.map((label, index) => ({
    id: `${dimensionId}:${label.code}`,
    dimensionId,
    code: label.code,
    displayName: label.name,
    order: index + 1,
    operationalDefinition: label.definition,
    inclusionCriteria: label.subcategories
      .map((subcategory) => {
        const cues = subcategory.cues.length > 0
          ? `；线索：${subcategory.cues.join("、")}`
          : "";
        return `${subcategory.name}${subcategory.definition ? `：${subcategory.definition}` : ""}${cues}`;
      })
      .join("\n"),
    exclusionCriteria: "不得仅凭关键词机械判断；子分类不得作为最终输出标签。",
    boundaryRule: manual.rules.join("\n"),
    guidanceJson: JSON.stringify(label.subcategories),
  }));

  const examples: SchemeExample[] = manual.labels.flatMap((label) =>
    label.subcategories.flatMap((subcategory, subcategoryIndex) =>
      subcategory.examples.map((text, exampleIndex) => ({
        id: `${dimensionId}:${label.code}:example:${subcategoryIndex + 1}:${exampleIndex + 1}`,
        dimensionId,
        type: "few_shot" as const,
        text,
        context: `子分类参考：${subcategory.name}`,
        applicability: "applicable" as const,
        labelCodes: [label.code],
        rationale: `${label.name}下的${subcategory.name}示例。`,
        source: "内置编码手册",
        approved: true,
      })),
    ),
  );

  examples.push(
    ...manual.decisionExamples.map((example, index) => ({
      id: `${dimensionId}:decision:${index + 1}`,
      dimensionId,
      type: "contrast" as const,
      text: example.input,
      context: null,
      applicability: "applicable" as const,
      labelCodes: [example.code],
      rationale: example.rationale,
      source: "内置编码手册",
      approved: true,
    })),
  );

  return {
    scheme: {
      id: manual.id,
      name: manual.name,
      version: schemeVersion,
      origin: "built_in",
      owner: "ClassTalk Lens",
      purpose: `${manual.name}的内置基础编码框架。`,
      status: "published",
      baseVersionId: null,
      createdAt: builtInCreatedAt,
      updatedAt: builtInCreatedAt,
    },
    dimensions: [
      {
        id: dimensionId,
        schemeId: manual.id,
        code: manual.dimension,
        name: manual.name,
        researchMeaning: manual.rules.join("\n"),
        codingUnit: "utterance",
        applicability: {
          speakerRoles: [manual.target.speaker],
          structuralRoles: [manual.target.structuralRole],
          requiredRelation:
            requiredRelation === null
              ? null
              : { type: requiredRelation, direction: "outgoing" },
          description: `仅适用于 ${manual.target.speaker} 的 ${manual.target.structuralRole} 话语单元。`,
          exclusionDescription: "说话人或结构角色不满足时标记为不适用。",
        },
        cardinality: "single",
        missingValuePolicy: {
          allowOther: false,
          otherRequiresNote: false,
          allowUncertain: true,
          uncertainMeaning: "证据不足以可靠选择主分类时使用 n/a（不确定），需人工复核；它不是正式分类标签。",
          allowNotApplicable: true,
          notApplicableMeaning: "编码对象不满足本维度的适用条件。",
        },
        order: 1,
      },
    ],
    labels,
    examples,
  };
}

export const BUILT_IN_SCHEME_BUNDLES = [
  toBuiltInSchemeBundle(TEACHER_QUESTION_CODEBOOK, null),
  toBuiltInSchemeBundle(STUDENT_RESPONSE_CODEBOOK, "responds_to"),
  toBuiltInSchemeBundle(TEACHER_FEEDBACK_CODEBOOK, "feedback_on"),
] as const;
