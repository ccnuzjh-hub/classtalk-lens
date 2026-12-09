import type {
  CodingSchemeBundle,
  LabelDefinition,
  SchemeDimension,
  SchemeExample,
  SpeakerRole,
  StructuralRole,
} from "@classtalk-lens/domain";

export type FrameworkImportStep = 0 | 1 | 2 | 3;

export interface FrameworkImportMissingField {
  key: string;
  step: FrameworkImportStep;
  entityId: string;
  field: string;
  label: string;
  message: string;
}

export interface FrameworkDocumentParseResult {
  bundle: CodingSchemeBundle;
  missingFields: FrameworkImportMissingField[];
  warnings: string[];
  stats: {
    characterCount: number;
    dimensionCount: number;
    labelCount: number;
    exampleCount: number;
  };
}

export interface ParseFrameworkDocumentInput {
  text: string;
  schemeId: string;
  sourceName: string;
  now: string;
}

interface ParsedLabel {
  name: string;
  definition: string;
  inclusion: string;
  exclusion: string;
  boundary: string;
  guidance: string[];
  examples: string[];
}

interface ParsedDimension {
  name: string;
  descriptionLines: string[];
  labels: ParsedLabel[];
}

function cleanLine(value: string): string {
  return value
    .replace(/^\s*[\\>*-]+\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanHeading(value: string): string {
  return cleanLine(value)
    .replace(/^#{1,6}\s*/, "")
    .replace(/^=+\s*|\s*=+$/g, "")
    .replace(/[（(](?:SOLO)?[一二三四五六七八九十\d]+类[)）]/gi, "")
    .trim();
}

function isSupplementHeading(line: string): boolean {
  const heading = cleanHeading(line);
  return /(?:补充要求|基本分类原则|通用原则|注意事项)$/.test(heading);
}

function dimensionHeading(line: string): string | null {
  const heading = cleanHeading(line);
  if (!heading || isSupplementHeading(line) || /(?:定义|示例|原则|要求)$/.test(heading)) return null;
  const explicit = heading.match(/^(?:维度|编码维度)[:：]\s*(.+)$/)?.[1];
  if (explicit) return explicit.trim();
  if (/^(?:提问分类|学生回答分类|教师反馈分类|.+编码分类|.+分类)$/.test(heading) &&
      !/^(?:主分类|子分类)/.test(heading)) return heading;
  return null;
}

function labelHeading(line: string, inSupplement: boolean): string | null {
  if (inSupplement || /子分类/.test(line)) return null;
  const heading = cleanHeading(line);
  const explicit = heading.match(/^主分类[:：]\s*(.+)$/)?.[1] ??
    heading.match(/^(?:标签|类型)[:：]\s*(.{1,40})$/)?.[1];
  if (explicit) return explicit.replace(/[“”"]/g, "").trim();
  if (/^#{2,6}\s+/.test(line)) {
    const candidate = heading.replace(/^\d+[.、]\s*/, "").trim();
    if (candidate && !/(?:定义|示例|补充要求|原则)$/.test(candidate)) return candidate;
  }
  if (/^\d+[.、]\s*/.test(heading)) {
    const candidate = heading.replace(/^\d+[.、]\s*/, "").trim();
    if (/(?:提问|反馈|层次|结构|类型|类别|水平|等级)$/.test(candidate)) return candidate;
  }
  return null;
}

function quotedExample(line: string): string | null {
  const match = line.match(/^[“\"](.+)[”\"]。?$/);
  return match?.[1]?.trim() ?? null;
}

function inferApplicability(name: string): {
  speakerRoles: SpeakerRole[];
  structuralRoles: StructuralRole[];
  requiredRelation: SchemeDimension["applicability"]["requiredRelation"];
  description: string;
  exclusionDescription: string;
} {
  if (/(?:学生回答|SOLO|学生回应)/i.test(name)) {
    return {
      speakerRoles: ["student"], structuralRoles: ["response"],
      requiredRelation: { type: "responds_to", direction: "outgoing" },
      description: "适用于已经确认结构角色为回答、且指向教师提问的学生话语。",
      exclusionDescription: "排除教师话语、非回答话语以及缺少对应提问关系的学生话语。",
    };
  }
  if (/(?:教师反馈|反馈分类)/.test(name)) {
    return {
      speakerRoles: ["teacher"], structuralRoles: ["feedback"],
      requiredRelation: { type: "feedback_on", direction: "outgoing" },
      description: "适用于已经确认结构角色为反馈、且指向学生回答的教师话语。",
      exclusionDescription: "排除学生话语、教师提问以及缺少对应回答关系的教师话语。",
    };
  }
  if (/(?:教师提问|提问分类|问题分类)/.test(name)) {
    return {
      speakerRoles: ["teacher"], structuralRoles: ["question"], requiredRelation: null,
      description: "适用于已经确认结构角色为提问的教师话语。",
      exclusionDescription: "排除学生话语以及教师的回答、反馈和其他非提问话语。",
    };
  }
  return {
    speakerRoles: [], structuralRoles: [], requiredRelation: null,
    description: "", exclusionDescription: "",
  };
}

function collectMissingFields(bundle: CodingSchemeBundle): FrameworkImportMissingField[] {
  const missing: FrameworkImportMissingField[] = [];
  const add = (step: FrameworkImportStep, entityId: string, field: string, label: string) => {
    missing.push({
      key: `${entityId}:${field}`,
      step,
      entityId,
      field,
      label,
      message: `文档中未识别到“${label}”，请在步骤 ${step + 1} 补充。`,
    });
  };
  if (!bundle.scheme.name.trim()) add(0, bundle.scheme.id, "name", "框架名称");
  if (!bundle.scheme.version.trim()) add(0, bundle.scheme.id, "version", "版本标识");
  if (!bundle.scheme.owner.trim()) add(0, bundle.scheme.id, "owner", "负责人");
  if (!bundle.scheme.purpose.trim()) add(0, bundle.scheme.id, "purpose", "研究目的");
  for (const dimension of bundle.dimensions) {
    if (!dimension.name.trim()) add(1, dimension.id, "name", "维度名称");
    if (!dimension.researchMeaning.trim()) add(1, dimension.id, "researchMeaning", `${dimension.name || dimension.code}的研究含义`);
    if (dimension.applicability.speakerRoles.length === 0) add(1, dimension.id, "speakerRoles", `${dimension.name || dimension.code}的适用说话人`);
    if (dimension.applicability.structuralRoles.length === 0) add(1, dimension.id, "structuralRoles", `${dimension.name || dimension.code}的适用结构角色`);
    if (!dimension.applicability.description.trim()) add(1, dimension.id, "applicabilityDescription", `${dimension.name || dimension.code}的适用条件说明`);
    if (!dimension.applicability.exclusionDescription.trim()) add(1, dimension.id, "exclusionDescription", `${dimension.name || dimension.code}的排除条件`);
  }
  for (const label of bundle.labels) {
    if (!label.displayName.trim()) add(2, label.id, "displayName", "标签显示名称");
    if (!label.operationalDefinition.trim()) add(2, label.id, "operationalDefinition", `${label.displayName || label.code}的操作性定义`);
    if (!label.inclusionCriteria.trim()) add(2, label.id, "inclusionCriteria", `${label.displayName || label.code}的纳入标准`);
    if (!label.exclusionCriteria.trim()) add(2, label.id, "exclusionCriteria", `${label.displayName || label.code}的排除标准`);
    if (!label.boundaryRule.trim()) add(2, label.id, "boundaryRule", `${label.displayName || label.code}的边界规则`);
  }
  return missing;
}

export function parseFrameworkDocument(input: ParseFrameworkDocumentInput): FrameworkDocumentParseResult {
  const normalizedText = input.text.replace(/\r/g, "").replace(/\u0000/g, "").trim();
  if (!normalizedText) throw new Error("编码框架文档没有可解析的文字内容。");
  const lines = normalizedText.split("\n").map(cleanLine).filter(Boolean);
  const parsedDimensions: ParsedDimension[] = [];
  let dimension: ParsedDimension | null = null;
  let label: ParsedLabel | null = null;
  let inSupplement = false;
  let inExamples = false;

  for (const rawLine of lines) {
    const nextDimensionName = dimensionHeading(rawLine);
    if (nextDimensionName) {
      dimension = { name: nextDimensionName, descriptionLines: [], labels: [] };
      parsedDimensions.push(dimension);
      label = null;
      inSupplement = false;
      inExamples = false;
      continue;
    }
    if (isSupplementHeading(rawLine)) {
      inSupplement = true;
      label = null;
      inExamples = false;
      continue;
    }
    if (!dimension) continue;
    const nextLabelName = labelHeading(rawLine, inSupplement);
    if (nextLabelName) {
      label = {
        name: nextLabelName,
        definition: "",
        inclusion: "",
        exclusion: "",
        boundary: "",
        guidance: [],
        examples: [],
      };
      dimension.labels.push(label);
      inExamples = false;
      continue;
    }
    if (inSupplement) continue;
    if (!label) {
      if (!/[【】{}]/.test(rawLine) && !/类型只能从/.test(rawLine)) {
        dimension.descriptionLines.push(rawLine);
      }
      continue;
    }
    const definition = rawLine.match(/^(?:内涵|定义|操作性定义)[:：]\s*(.+)$/)?.[1];
    const inclusion = rawLine.match(/^(?:纳入标准|纳入条件)[:：]\s*(.+)$/)?.[1];
    const exclusion = rawLine.match(/^(?:排除标准|排除条件)[:：]\s*(.+)$/)?.[1];
    const boundary = rawLine.match(/^(?:边界规则|判定边界)[:：]\s*(.+)$/)?.[1];
    const guidance = rawLine.match(/^(?:相关词|相关形式|辅助线索)[:：]\s*(.+)$/)?.[1];
    if (definition) label.definition = definition.trim();
    else if (inclusion) label.inclusion = inclusion.trim();
    else if (exclusion) label.exclusion = exclusion.trim();
    else if (boundary) label.boundary = boundary.trim();
    else if (guidance) label.guidance.push(guidance.trim());
    else if (/^示例[:：]?$/.test(rawLine)) inExamples = true;
    else if (/^示例[:：]\s*.+/.test(rawLine)) {
      label.examples.push(rawLine.replace(/^示例[:：]\s*/, ""));
      inExamples = true;
    } else if (inExamples) {
      const example = quotedExample(rawLine);
      if (example) label.examples.push(example);
      else if (/^(?:子分类|##|#)/.test(rawLine)) inExamples = false;
    } else if (/^子分类/.test(rawLine)) {
      label.guidance.push(rawLine);
    }
  }

  const recognizedStructure = parsedDimensions.some((item) => item.labels.length > 0);
  if (!recognizedStructure) {
    parsedDimensions.splice(0, parsedDimensions.length);
    parsedDimensions.push({ name: "", descriptionLines: [], labels: [] });
  }
  const sourceBase = input.sourceName.replace(/\.(?:docx|txt|md)$/i, "").trim();
  const dimensions: SchemeDimension[] = [];
  const labels: LabelDefinition[] = [];
  const examples: SchemeExample[] = [];
  parsedDimensions.forEach((parsed, dimensionIndex) => {
    const code = `dimension_${dimensionIndex + 1}`;
    const id = `${input.schemeId}:${code}`;
    const applicability = inferApplicability(parsed.name);
    dimensions.push({
      id,
      schemeId: input.schemeId,
      code,
      name: parsed.name,
      researchMeaning: parsed.descriptionLines.join("\n"),
      codingUnit: "utterance",
      applicability,
      cardinality: "single",
      missingValuePolicy: {
        allowOther: false,
        otherRequiresNote: false,
        allowUncertain: false,
        uncertainMeaning: "不使用不确定分类；证据不足时转人工判断。",
        allowNotApplicable: true,
        notApplicableMeaning: "编码对象不满足本维度适用条件。",
      },
      order: dimensionIndex + 1,
    });
    const parsedLabels = parsed.labels.length > 0 ? parsed.labels : [{
      name: "", definition: "", inclusion: "", exclusion: "", boundary: "", guidance: [], examples: [],
    }];
    parsedLabels.forEach((parsedLabel, labelIndex) => {
      const labelCode = `label_${labelIndex + 1}`;
      const labelId = `${id}:${labelCode}`;
      labels.push({
        id: labelId,
        dimensionId: id,
        code: labelCode,
        displayName: parsedLabel.name,
        order: labelIndex + 1,
        operationalDefinition: parsedLabel.definition,
        inclusionCriteria: parsedLabel.inclusion || (parsedLabel.guidance.length > 0
          ? `辅助线索（不能机械判定）：${parsedLabel.guidance.join("；")}`
          : ""),
        exclusionCriteria: parsedLabel.exclusion,
        boundaryRule: parsedLabel.boundary,
        guidanceJson: JSON.stringify({ sourceGuidance: parsedLabel.guidance }),
      });
      parsedLabel.examples.forEach((text, exampleIndex) => examples.push({
        id: `scheme_example_import_${dimensionIndex + 1}_${labelIndex + 1}_${exampleIndex + 1}`,
        dimensionId: id,
        type: "few_shot",
        text,
        context: null,
        applicability: "applicable",
        labelCodes: [labelCode],
        rationale: `上传文档将此话语列为“${parsedLabel.name || labelCode}”的示例，需人工复核。`,
        source: input.sourceName,
        approved: false,
      }));
    });
  });

  const bundle: CodingSchemeBundle = {
    scheme: {
      id: input.schemeId,
      name: sourceBase,
      version: "",
      origin: "custom",
      owner: "",
      purpose: "",
      status: "draft",
      baseVersionId: null,
      createdAt: input.now,
      updatedAt: input.now,
    },
    dimensions,
    labels,
    examples,
  };
  const missingFields = collectMissingFields(bundle);
  const warnings = [
    "系统只提取文档中明确写出的内容；所有结果都需要人工核对后才能发布。",
    ...(!recognizedStructure ? ["文档中未识别到明确的主分类标签结构，已回退为空白草稿；请确认是否上传了正确的编码手册。"] : []),
    ...(examples.length === 0 ? ["文档中未识别到可关联主标签的示例；补充示例会提高后续编码准确度。"] : []),
  ];
  return {
    bundle,
    missingFields,
    warnings,
    stats: {
      characterCount: normalizedText.length,
      dimensionCount: dimensions.length,
      labelCount: labels.length,
      exampleCount: examples.length,
    },
  };
}
