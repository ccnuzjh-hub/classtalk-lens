import type { Migration } from "./migrations";

export const builtInUncertainMigration: Migration = {
  id: "0013_built_in_uncertain",
  sql: `
    UPDATE scheme_dimensions
    SET missing_value_policy_json = json_set(
      missing_value_policy_json,
      '$.allowUncertain', json('true'),
      '$.uncertainMeaning', '证据不足以可靠选择主分类时使用 n/a（不确定），需人工复核；它不是正式分类标签。'
    )
    WHERE id IN (
      'builtin_teacher_question_bloom:teacher_question_bloom',
      'builtin_student_response_solo:student_response_solo',
      'builtin_teacher_feedback_type:teacher_feedback_type'
    );
    UPDATE model_adapter_profiles
    SET prompt_version = 'coding_prompt_v2'
    WHERE task_type = 'coding' AND adapter_kind = 'external_chat'
      AND prompt_version = 'coding_prompt_v1';
  `,
};
