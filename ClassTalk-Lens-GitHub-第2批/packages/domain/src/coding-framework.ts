import {
  codingSchemeBundleSchema,
  type CodeAssignment,
  type CodingSchemeBundle,
  type SchemeDimension,
} from "./schemas";

export interface FrameworkIssue {
  code:
    | "invalid_bundle_shape"
    | "scheme_id_mismatch"
    | "duplicate_dimension_code"
    | "unsupported_p0_coding_unit"
    | "missing_dimension_labels"
    | "duplicate_label_code"
    | "invalid_example_dimension"
    | "invalid_example_label"
    | "invalid_other_policy"
    | "assignment_scheme_mismatch"
    | "assignment_dimension_missing"
    | "assignment_label_missing"
    | "assignment_cardinality_exceeded"
    | "assignment_uncertain_disallowed"
    | "assignment_not_applicable_disallowed";
  entityId: string;
  message: string;
}

export interface PublishValidationOptions {
  p0Only: boolean;
}

export function findSchemeDimension(
  bundle: CodingSchemeBundle,
  dimensionId: string,
): SchemeDimension | null {
  return bundle.dimensions.find((dimension) => dimension.id === dimensionId) ?? null;
}

export function validateSchemeForPublish(
  bundle: CodingSchemeBundle,
  options: PublishValidationOptions = { p0Only: true },
): FrameworkIssue[] {
  const shape = codingSchemeBundleSchema.safeParse(bundle);
  if (!shape.success) {
    return shape.error.issues.map((issue) => ({
      code: "invalid_bundle_shape" as const,
      entityId: bundle.scheme?.id ?? "unknown",
      message: `${issue.path.join(".") || "bundle"}: ${issue.message}`,
    }));
  }

  const issues: FrameworkIssue[] = [];
  const dimensionCodes = new Set<string>();

  for (const dimension of bundle.dimensions) {
    if (dimension.schemeId !== bundle.scheme.id) {
      issues.push({
        code: "scheme_id_mismatch",
        entityId: dimension.id,
        message: "维度引用的框架 ID 与当前框架不一致。",
      });
    }
    if (dimensionCodes.has(dimension.code)) {
      issues.push({
        code: "duplicate_dimension_code",
        entityId: dimension.id,
        message: `框架内维度代码重复：${dimension.code}`,
      });
    }
    dimensionCodes.add(dimension.code);

    if (options.p0Only && dimension.codingUnit !== "utterance") {
      issues.push({
        code: "unsupported_p0_coding_unit",
        entityId: dimension.id,
        message: "P0 只允许以单个话语单元作为编码单位；关系和互动片段留到 P1。",
      });
    }

    const dimensionLabels = bundle.labels.filter(
      (label) => label.dimensionId === dimension.id,
    );
    if (dimensionLabels.length === 0) {
      issues.push({
        code: "missing_dimension_labels",
        entityId: dimension.id,
        message: "每个维度至少需要一个可输出标签。",
      });
    }

    const labelCodes = new Set<string>();
    for (const label of dimensionLabels) {
      if (labelCodes.has(label.code)) {
        issues.push({
          code: "duplicate_label_code",
          entityId: label.id,
          message: `同一维度内标签代码重复：${label.code}`,
        });
      }
      labelCodes.add(label.code);
    }

    if (
      dimension.missingValuePolicy.otherRequiresNote &&
      !dimension.missingValuePolicy.allowOther
    ) {
      issues.push({
        code: "invalid_other_policy",
        entityId: dimension.id,
        message: "只有允许 other 时，才能要求 other 必须填写说明。",
      });
    }
  }

  const dimensionIds = new Set(bundle.dimensions.map((dimension) => dimension.id));
  for (const example of bundle.examples) {
    if (!dimensionIds.has(example.dimensionId)) {
      issues.push({
        code: "invalid_example_dimension",
        entityId: example.id,
        message: "示例引用了不存在的维度。",
      });
      continue;
    }
    const allowedLabels = new Set(
      bundle.labels
        .filter((label) => label.dimensionId === example.dimensionId)
        .map((label) => label.code),
    );
    for (const labelCode of example.labelCodes) {
      if (!allowedLabels.has(labelCode)) {
        issues.push({
          code: "invalid_example_label",
          entityId: example.id,
          message: `示例引用了当前维度中不存在的标签：${labelCode}`,
        });
      }
    }
  }

  return issues;
}

export function validateAssignmentAgainstScheme(
  assignment: CodeAssignment,
  bundle: CodingSchemeBundle,
): FrameworkIssue[] {
  const issues: FrameworkIssue[] = [];
  if (
    assignment.schemeId !== bundle.scheme.id ||
    assignment.schemeVersion !== bundle.scheme.version
  ) {
    issues.push({
      code: "assignment_scheme_mismatch",
      entityId: assignment.id,
      message: "编码结果引用的框架 ID 或版本与提供的框架不一致。",
    });
  }

  const dimension = findSchemeDimension(bundle, assignment.dimensionId);
  if (!dimension) {
    issues.push({
      code: "assignment_dimension_missing",
      entityId: assignment.id,
      message: "编码结果引用了框架中不存在的维度。",
    });
    return issues;
  }

  const allowedLabels = new Set(
    bundle.labels
      .filter((label) => label.dimensionId === dimension.id)
      .map((label) => label.code),
  );

  for (const labelCode of [
    ...assignment.aiLabelCodes,
    ...assignment.finalLabelCodes,
  ]) {
    if (!allowedLabels.has(labelCode)) {
      issues.push({
        code: "assignment_label_missing",
        entityId: assignment.id,
        message: `编码结果包含当前维度中不存在的标签：${labelCode}`,
      });
    }
  }

  if (
    dimension.cardinality === "single" &&
    (assignment.aiLabelCodes.length > 1 || assignment.finalLabelCodes.length > 1)
  ) {
    issues.push({
      code: "assignment_cardinality_exceeded",
      entityId: assignment.id,
      message: "单选维度不能保存多个标签。",
    });
  }

  if (
    (assignment.aiApplicability === "uncertain" ||
      assignment.finalApplicability === "uncertain") &&
    !dimension.missingValuePolicy.allowUncertain
  ) {
    issues.push({
      code: "assignment_uncertain_disallowed",
      entityId: assignment.id,
      message: "当前维度不允许 uncertain 状态。",
    });
  }

  if (
    (assignment.aiApplicability === "not_applicable" ||
      assignment.finalApplicability === "not_applicable") &&
    !dimension.missingValuePolicy.allowNotApplicable
  ) {
    issues.push({
      code: "assignment_not_applicable_disallowed",
      entityId: assignment.id,
      message: "当前维度不允许 not_applicable 状态。",
    });
  }

  return issues;
}
