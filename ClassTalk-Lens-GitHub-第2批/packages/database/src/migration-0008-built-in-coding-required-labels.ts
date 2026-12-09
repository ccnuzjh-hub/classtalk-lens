export const builtInCodingRequiredLabelsMigration = {
  id: "0008_built_in_coding_required_labels",
  sql: `
    UPDATE scheme_dimensions
    SET missing_value_policy_json =
      '{"allowOther":false,"otherRequiresNote":false,"allowUncertain":false,"uncertainMeaning":"三套内置分类不使用 uncertain；每个适用单元必须选择一个主分类。","allowNotApplicable":true,"notApplicableMeaning":"编码对象不满足适用条件。"}'
    WHERE id IN (
      'builtin_teacher_question_bloom:teacher_question_bloom',
      'builtin_student_response_solo:student_response_solo',
      'builtin_teacher_feedback_type:teacher_feedback_type'
    );

    UPDATE code_assignments
    SET ai_applicability = CASE
          WHEN ai_applicability = 'uncertain' THEN NULL ELSE ai_applicability END,
        ai_rationale = CASE
          WHEN ai_applicability = 'uncertain'
            THEN '内置分类已取消 uncertain，请重新运行预编码。'
          ELSE ai_rationale END,
        final_applicability = CASE
          WHEN final_applicability = 'uncertain' THEN NULL ELSE final_applicability END,
        review_status = CASE
          WHEN final_applicability = 'uncertain' THEN 'needs_review'
          ELSE review_status END
    WHERE dimension_id IN (
      'builtin_teacher_question_bloom:teacher_question_bloom',
      'builtin_student_response_solo:student_response_solo',
      'builtin_teacher_feedback_type:teacher_feedback_type'
    ) AND (ai_applicability = 'uncertain' OR final_applicability = 'uncertain');
  `,
};
