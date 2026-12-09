import type { DatabaseSync } from "node:sqlite";

import { BUILT_IN_SCHEME_BUNDLES } from "@classtalk-lens/domain";

export function seedBuiltInCodingSchemes(database: DatabaseSync): void {
  const upsertScheme = database.prepare(`
    INSERT INTO coding_schemes
      (id, name, version, origin, owner, purpose, status, base_version_id,
       created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      version = excluded.version,
      owner = excluded.owner,
      purpose = excluded.purpose,
      status = excluded.status,
      base_version_id = excluded.base_version_id,
      updated_at = excluded.updated_at
  `);
  const upsertDimension = database.prepare(`
    INSERT INTO scheme_dimensions
      (id, scheme_id, code, name, research_meaning, coding_unit,
       applicability_json, cardinality, missing_value_policy_json, display_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      code = excluded.code,
      name = excluded.name,
      research_meaning = excluded.research_meaning,
      coding_unit = excluded.coding_unit,
      applicability_json = excluded.applicability_json,
      cardinality = excluded.cardinality,
      missing_value_policy_json = excluded.missing_value_policy_json,
      display_order = excluded.display_order
  `);
  const upsertLabel = database.prepare(`
    INSERT INTO label_definitions
      (id, dimension_id, code, display_name, display_order,
       operational_definition, inclusion_criteria, exclusion_criteria,
       boundary_rule, guidance_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      code = excluded.code,
      display_name = excluded.display_name,
      display_order = excluded.display_order,
      operational_definition = excluded.operational_definition,
      inclusion_criteria = excluded.inclusion_criteria,
      exclusion_criteria = excluded.exclusion_criteria,
      boundary_rule = excluded.boundary_rule,
      guidance_json = excluded.guidance_json
  `);
  const deleteExamples = database.prepare(
    "DELETE FROM scheme_examples WHERE dimension_id = ?",
  );
  const insertExample = database.prepare(`
    INSERT INTO scheme_examples
      (id, dimension_id, example_type, text, context, applicability,
       label_codes_json, rationale, source, approved)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  database.exec("BEGIN IMMEDIATE;");
  try {
    for (const bundle of BUILT_IN_SCHEME_BUNDLES) {
      const scheme = bundle.scheme;
      upsertScheme.run(
        scheme.id,
        scheme.name,
        scheme.version,
        scheme.origin,
        scheme.owner,
        scheme.purpose,
        scheme.status,
        scheme.baseVersionId,
        scheme.createdAt,
        scheme.updatedAt,
      );

      for (const dimension of bundle.dimensions) {
        upsertDimension.run(
          dimension.id,
          dimension.schemeId,
          dimension.code,
          dimension.name,
          dimension.researchMeaning,
          dimension.codingUnit,
          JSON.stringify(dimension.applicability),
          dimension.cardinality,
          JSON.stringify(dimension.missingValuePolicy),
          dimension.order,
        );
        deleteExamples.run(dimension.id);
      }

      for (const label of bundle.labels) {
        upsertLabel.run(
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
    }
    database.exec("COMMIT;");
  } catch (error) {
    database.exec("ROLLBACK;");
    throw error;
  }
}
