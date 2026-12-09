import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { getSchemeKnowledgeBaseId, linkSchemeKnowledgeBase } from "./knowledge-repositories";

import {
  codingSchemeBundleSchema,
  validateSchemeForPublish,
  type CodingSchemeBundle,
  type FrameworkIssue,
} from "@classtalk-lens/domain";

export interface CodingFrameworkSummary {
  id: string;
  name: string;
  version: string;
  origin: "built_in" | "custom";
  owner: string;
  purpose: string;
  status: "draft" | "published" | "archived";
  baseVersionId: string | null;
  dimensionCount: number;
  labelCount: number;
  exampleCount: number;
  updatedAt: string;
}

function parseJson<T>(value: string): T {
  return JSON.parse(value) as T;
}

export function listCodingFrameworks(database: DatabaseSync): CodingFrameworkSummary[] {
  return database.prepare(`
    SELECT scheme.id, scheme.name, scheme.version, scheme.origin, scheme.owner,
           scheme.purpose, scheme.status, scheme.base_version_id, scheme.updated_at,
           COUNT(DISTINCT dimension.id) AS dimension_count,
           COUNT(DISTINCT label.id) AS label_count,
           COUNT(DISTINCT example.id) AS example_count
    FROM coding_schemes scheme
    LEFT JOIN scheme_dimensions dimension ON dimension.scheme_id = scheme.id
    LEFT JOIN label_definitions label ON label.dimension_id = dimension.id
    LEFT JOIN scheme_examples example ON example.dimension_id = dimension.id
    GROUP BY scheme.id
    ORDER BY CASE scheme.origin WHEN 'built_in' THEN 0 ELSE 1 END,
             CASE scheme.status WHEN 'draft' THEN 0 WHEN 'published' THEN 1 ELSE 2 END,
             scheme.updated_at DESC, scheme.name
  `).all().map((row) => {
    const record = row as Record<string, unknown>;
    return {
      id: String(record.id),
      name: String(record.name),
      version: String(record.version),
      origin: record.origin as CodingFrameworkSummary["origin"],
      owner: String(record.owner),
      purpose: String(record.purpose),
      status: record.status as CodingFrameworkSummary["status"],
      baseVersionId: record.base_version_id === null ? null : String(record.base_version_id),
      dimensionCount: Number(record.dimension_count),
      labelCount: Number(record.label_count),
      exampleCount: Number(record.example_count),
      updatedAt: String(record.updated_at),
    };
  });
}

export function getCodingFrameworkBundle(
  database: DatabaseSync,
  schemeId: string,
): CodingSchemeBundle | null {
  const scheme = database.prepare(`
    SELECT * FROM coding_schemes WHERE id = ?
  `).get(schemeId) as Record<string, unknown> | undefined;
  if (!scheme) return null;
  const dimensions = database.prepare(`
    SELECT * FROM scheme_dimensions WHERE scheme_id = ?
    ORDER BY display_order, code
  `).all(schemeId) as Array<Record<string, unknown>>;
  const labels = database.prepare(`
    SELECT label.* FROM label_definitions label
    JOIN scheme_dimensions dimension ON dimension.id = label.dimension_id
    WHERE dimension.scheme_id = ?
    ORDER BY dimension.display_order, label.display_order, label.code
  `).all(schemeId) as Array<Record<string, unknown>>;
  const examples = database.prepare(`
    SELECT example.* FROM scheme_examples example
    JOIN scheme_dimensions dimension ON dimension.id = example.dimension_id
    WHERE dimension.scheme_id = ?
    ORDER BY dimension.display_order, example.rowid
  `).all(schemeId) as Array<Record<string, unknown>>;

  return codingSchemeBundleSchema.parse({
    scheme: {
      id: scheme.id,
      name: scheme.name,
      version: scheme.version,
      origin: scheme.origin,
      owner: scheme.owner,
      purpose: scheme.purpose,
      status: scheme.status,
      baseVersionId: scheme.base_version_id,
      createdAt: scheme.created_at,
      updatedAt: scheme.updated_at,
    },
    dimensions: dimensions.map((dimension) => ({
      id: dimension.id,
      schemeId: dimension.scheme_id,
      code: dimension.code,
      name: dimension.name,
      researchMeaning: dimension.research_meaning,
      codingUnit: dimension.coding_unit,
      applicability: parseJson(String(dimension.applicability_json)),
      cardinality: dimension.cardinality,
      missingValuePolicy: parseJson(String(dimension.missing_value_policy_json)),
      order: Number(dimension.display_order),
    })),
    labels: labels.map((label) => ({
      id: label.id,
      dimensionId: label.dimension_id,
      code: label.code,
      displayName: label.display_name,
      order: Number(label.display_order),
      operationalDefinition: label.operational_definition,
      inclusionCriteria: label.inclusion_criteria,
      exclusionCriteria: label.exclusion_criteria,
      boundaryRule: label.boundary_rule,
      guidanceJson: label.guidance_json,
    })),
    examples: examples.map((example) => ({
      id: example.id,
      dimensionId: example.dimension_id,
      type: example.example_type,
      text: example.text,
      context: example.context,
      applicability: example.applicability,
      labelCodes: parseJson(String(example.label_codes_json)),
      rationale: example.rationale,
      source: example.source,
      approved: Number(example.approved) === 1,
    })),
  });
}

function assertCustomDraft(bundle: CodingSchemeBundle): void {
  if (bundle.scheme.origin !== "custom" || bundle.scheme.status !== "draft") {
    throw new Error("只有自定义草稿可以保存修改。");
  }
  const issues = validateSchemeForPublish(bundle, { p0Only: true });
  if (issues.length > 0) {
    throw new FrameworkValidationError(issues);
  }
}

export class FrameworkValidationError extends Error {
  constructor(public readonly issues: FrameworkIssue[]) {
    super(issues[0]?.message ?? "编码框架未通过校验。");
    this.name = "FrameworkValidationError";
  }
}

export function saveCodingFrameworkDraft(
  database: DatabaseSync,
  candidate: unknown,
): CodingSchemeBundle {
  const parsed = codingSchemeBundleSchema.safeParse(candidate);
  if (!parsed.success) {
    throw new FrameworkValidationError(parsed.error.issues.map((issue) => ({
      code: "invalid_bundle_shape" as const,
      entityId: "draft",
      message: `${issue.path.join(".") || "框架"}：${issue.message}`,
    })));
  }
  const bundle = parsed.data;
  assertCustomDraft(bundle);
  const existing = database.prepare(`
    SELECT origin, status, created_at FROM coding_schemes WHERE id = ?
  `).get(bundle.scheme.id) as {
    origin: string;
    status: string;
    created_at: string;
  } | undefined;
  if (existing && (existing.origin !== "custom" || existing.status !== "draft")) {
    throw new Error("已发布或内置框架不可原地修改，请创建新版本。");
  }
  const versionOwner = database.prepare(`
    SELECT id FROM coding_schemes WHERE version = ? AND id <> ?
  `).get(bundle.scheme.version, bundle.scheme.id) as { id: string } | undefined;
  if (versionOwner) throw new Error("框架版本标识已被使用，请填写唯一版本。");

  const insertScheme = database.prepare(`
    INSERT INTO coding_schemes
      (id, name, version, origin, owner, purpose, status, base_version_id,
       created_at, updated_at)
    VALUES (?, ?, ?, 'custom', ?, ?, 'draft', ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      version = excluded.version,
      owner = excluded.owner,
      purpose = excluded.purpose,
      base_version_id = excluded.base_version_id,
      updated_at = excluded.updated_at
  `);
  const insertDimension = database.prepare(`
    INSERT INTO scheme_dimensions
      (id, scheme_id, code, name, research_meaning, coding_unit,
       applicability_json, cardinality, missing_value_policy_json, display_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertLabel = database.prepare(`
    INSERT INTO label_definitions
      (id, dimension_id, code, display_name, display_order,
       operational_definition, inclusion_criteria, exclusion_criteria,
       boundary_rule, guidance_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertExample = database.prepare(`
    INSERT INTO scheme_examples
      (id, dimension_id, example_type, text, context, applicability,
       label_codes_json, rationale, source, approved)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  database.exec("BEGIN IMMEDIATE;");
  try {
    insertScheme.run(
      bundle.scheme.id,
      bundle.scheme.name,
      bundle.scheme.version,
      bundle.scheme.owner,
      bundle.scheme.purpose,
      bundle.scheme.baseVersionId,
      existing?.created_at ?? bundle.scheme.createdAt,
      bundle.scheme.updatedAt,
    );
    database.prepare(`
      DELETE FROM scheme_dimensions WHERE scheme_id = ?
    `).run(bundle.scheme.id);
    for (const dimension of bundle.dimensions) {
      insertDimension.run(
        dimension.id,
        bundle.scheme.id,
        dimension.code,
        dimension.name,
        dimension.researchMeaning,
        dimension.codingUnit,
        JSON.stringify(dimension.applicability),
        dimension.cardinality,
        JSON.stringify(dimension.missingValuePolicy),
        dimension.order,
      );
    }
    for (const label of bundle.labels) {
      insertLabel.run(
        label.id,
        label.dimensionId,
        label.code,
        label.displayName,
        label.order,
        label.operationalDefinition,
        label.inclusionCriteria,
        label.exclusionCriteria,
        label.boundaryRule,
        label.guidanceJson,
      );
    }
    for (const example of bundle.examples) {
      insertExample.run(
        example.id,
        example.dimensionId,
        example.type,
        example.text,
        example.context,
        example.applicability,
        JSON.stringify(example.labelCodes),
        example.rationale,
        example.source,
        example.approved ? 1 : 0,
      );
    }
    database.exec("COMMIT;");
  } catch (error) {
    database.exec("ROLLBACK;");
    throw error;
  }
  return getCodingFrameworkBundle(database, bundle.scheme.id)!;
}

export function publishCodingFramework(
  database: DatabaseSync,
  schemeId: string,
  updatedAt: string,
): CodingSchemeBundle {
  const bundle = getCodingFrameworkBundle(database, schemeId);
  if (!bundle) throw new Error("编码框架不存在。");
  if (bundle.scheme.origin !== "custom") throw new Error("内置框架无需重复发布。");
  if (bundle.scheme.status !== "draft") throw new Error("只有草稿可以发布。");
  const issues = validateSchemeForPublish(bundle, { p0Only: true });
  if (issues.length > 0) throw new FrameworkValidationError(issues);
  database.prepare(`
    UPDATE coding_schemes SET status = 'published', updated_at = ?
    WHERE id = ? AND status = 'draft'
  `).run(updatedAt, schemeId);
  return getCodingFrameworkBundle(database, schemeId)!;
}

export function createCodingFrameworkVersion(
  database: DatabaseSync,
  sourceSchemeId: string,
  version: string,
  updatedAt: string,
): CodingSchemeBundle {
  const source = getCodingFrameworkBundle(database, sourceSchemeId);
  if (!source) throw new Error("编码框架不存在。");
  if (source.scheme.origin !== "custom" || source.scheme.status !== "published") {
    throw new Error("只有已发布的自定义框架可以创建新版本。");
  }
  if (!version.trim()) throw new Error("请填写新版本标识。");
  const schemeId = `custom_scheme_${randomUUID()}`;
  const dimensionIdByOldId = new Map<string, string>();
  const dimensions = source.dimensions.map((dimension) => {
    const id = `${schemeId}:${dimension.code}`;
    dimensionIdByOldId.set(dimension.id, id);
    return { ...dimension, id, schemeId };
  });
  const created = saveCodingFrameworkDraft(database, {
    scheme: {
      ...source.scheme,
      id: schemeId,
      version: version.trim(),
      status: "draft",
      baseVersionId: source.scheme.id,
      createdAt: updatedAt,
      updatedAt,
    },
    dimensions,
    labels: source.labels.map((label) => ({
      ...label,
      id: `${dimensionIdByOldId.get(label.dimensionId)}:${label.code}`,
      dimensionId: dimensionIdByOldId.get(label.dimensionId),
    })),
    examples: source.examples.map((example) => ({
      ...example,
      id: `scheme_example_${randomUUID()}`,
      dimensionId: dimensionIdByOldId.get(example.dimensionId),
      approved: false,
    })),
  });
  const baseId = getSchemeKnowledgeBaseId(database, sourceSchemeId);
  if (baseId) linkSchemeKnowledgeBase(database, created.scheme.id, baseId);
  return created;
}
