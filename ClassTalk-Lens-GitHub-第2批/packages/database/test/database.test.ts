import { describe, expect, it } from "vitest";

import {
  migrateDatabase,
  openDatabase,
  seedBuiltInCodingSchemes,
} from "../src/index.js";

describe("database migrations", () => {
  it("creates all MVP tables and can be run twice", () => {
    const database = openDatabase(":memory:");
    migrateDatabase(database);
    migrateDatabase(database);
    seedBuiltInCodingSchemes(database);
    seedBuiltInCodingSchemes(database);

    const rows = database
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
      )
      .all() as Array<{ name: string }>;

    expect(rows.map((row) => row.name)).toEqual(
      expect.arrayContaining([
        "projects",
        "source_turns",
        "utterance_units",
        "discourse_relations",
        "coding_schemes",
        "scheme_dimensions",
        "label_definitions",
        "scheme_examples",
        "code_assignments",
        "code_assignment_labels",
        "legacy_question_code_assignments",
        "legacy_code_assignments_v2",
        "run_records",
        "structure_rule_versions",
        "project_structure_settings",
        "structure_correction_cases",
        "structure_rule_evaluations",
        "structure_rule_release_events",
        "project_coding_schemes",
        "model_adapter_profiles",
        "model_task_settings",
        "model_connections",
        "audit_events",
        "schema_migrations",
      ]),
    );

    const runColumns = database
      .prepare("PRAGMA table_info(run_records)")
      .all() as Array<{ name: string }>;
    expect(runColumns.map((column) => column.name)).toEqual(
      expect.arrayContaining(["structure_rule_version_id", "applied_at"]),
    );

    const ruleVersions = database
      .prepare("SELECT id, status FROM structure_rule_versions")
      .all() as Array<{ id: string; status: string }>;
    expect(ruleVersions).toEqual([{ id: "local_rules_v1", status: "published" }]);

    const assignmentColumns = database
      .prepare("PRAGMA table_info(code_assignments)")
      .all() as Array<{ name: string }>;
    expect(assignmentColumns.map((column) => column.name)).toEqual(
      expect.arrayContaining([
        "scheme_id",
        "scheme_version",
        "dimension_id",
        "coding_object_type",
        "coding_object_id",
        "ai_applicability",
        "final_applicability",
      ]),
    );

    const modelProfileColumns = database
      .prepare("PRAGMA table_info(model_adapter_profiles)")
      .all() as Array<{ name: string }>;
    expect(modelProfileColumns.map((column) => column.name)).toContain("connection_id");

    const builtInSchemes = database
      .prepare("SELECT id FROM coding_schemes ORDER BY id")
      .all() as Array<{ id: string }>;
    expect(builtInSchemes.map((scheme) => scheme.id)).toEqual([
      "builtin_student_response_solo",
      "builtin_teacher_feedback_type",
      "builtin_teacher_question_bloom",
    ]);

    const dimensions = database
      .prepare("SELECT code FROM scheme_dimensions ORDER BY code")
      .all() as Array<{ code: string }>;
    expect(dimensions.map((dimension) => dimension.code)).toEqual([
      "student_response_solo",
      "teacher_feedback_type",
      "teacher_question_bloom",
    ]);
    const builtInPolicies = database.prepare(`
      SELECT missing_value_policy_json FROM scheme_dimensions
    `).all() as Array<{ missing_value_policy_json: string }>;
    expect(builtInPolicies.every((row) =>
      JSON.parse(row.missing_value_policy_json).allowUncertain === true,
    )).toBe(true);

    const labelCount = database
      .prepare("SELECT COUNT(*) AS count FROM label_definitions")
      .get() as { count: number };
    expect(labelCount.count).toBe(14);

    const exampleCount = database
      .prepare("SELECT COUNT(*) AS count FROM scheme_examples")
      .get() as { count: number };
    expect(exampleCount.count).toBeGreaterThan(0);

    database.close();
  });
});
