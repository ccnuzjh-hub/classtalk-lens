export const genericCodingFrameworkMigration = {
  id: "0003_generic_coding_framework",
  sql: `
    DROP INDEX IF EXISTS idx_runs_project;
    ALTER TABLE run_records RENAME TO legacy_run_records_v2;

    CREATE TABLE run_records (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      run_type TEXT NOT NULL CHECK (run_type IN ('structure', 'coding', 'calibration', 'evaluation')),
      status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'succeeded', 'failed')),
      model_provider TEXT,
      model_name TEXT,
      configuration_json TEXT NOT NULL DEFAULT '{}',
      input_version TEXT NOT NULL,
      raw_output TEXT,
      error_message TEXT,
      started_at TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL
    );

    INSERT INTO run_records
      (id, project_id, run_type, status, model_provider, model_name,
       configuration_json, input_version, raw_output, error_message,
       started_at, completed_at, created_at)
    SELECT
      id,
      project_id,
      CASE WHEN run_type = 'question_code' THEN 'coding' ELSE run_type END,
      status,
      model_provider,
      model_name,
      configuration_json,
      input_version,
      raw_output,
      error_message,
      started_at,
      completed_at,
      created_at
    FROM legacy_run_records_v2;

    CREATE INDEX idx_runs_project ON run_records(project_id, created_at);

    DROP INDEX IF EXISTS idx_relations_project;
    ALTER TABLE discourse_relations RENAME TO legacy_discourse_relations_v2;

    CREATE TABLE discourse_relations (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      source_utterance_unit_id TEXT NOT NULL REFERENCES utterance_units(id) ON DELETE CASCADE,
      target_utterance_unit_id TEXT NOT NULL REFERENCES utterance_units(id) ON DELETE CASCADE,
      relation_type TEXT NOT NULL CHECK (relation_type IN ('responds_to', 'feedback_on')),
      ai_suggested INTEGER NOT NULL DEFAULT 0 CHECK (ai_suggested IN (0, 1)),
      review_status TEXT NOT NULL DEFAULT 'unreviewed' CHECK (review_status IN ('unreviewed', 'needs_review', 'human_confirmed')),
      run_id TEXT REFERENCES run_records(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (source_utterance_unit_id, target_utterance_unit_id, relation_type)
    );

    INSERT INTO discourse_relations
      (id, project_id, source_utterance_unit_id, target_utterance_unit_id,
       relation_type, ai_suggested, review_status, run_id, created_at, updated_at)
    SELECT
      id,
      project_id,
      source_utterance_unit_id,
      target_utterance_unit_id,
      CASE WHEN relation_type = 'feedback_to' THEN 'feedback_on' ELSE relation_type END,
      ai_suggested,
      review_status,
      run_id,
      created_at,
      updated_at
    FROM legacy_discourse_relations_v2;

    CREATE INDEX idx_relations_project
      ON discourse_relations(project_id, relation_type);

    ALTER TABLE coding_schemes RENAME TO legacy_coding_schemes_v2;

    CREATE TABLE coding_schemes (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      version TEXT NOT NULL UNIQUE,
      origin TEXT NOT NULL CHECK (origin IN ('built_in', 'custom')),
      owner TEXT NOT NULL,
      purpose TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
      base_version_id TEXT REFERENCES coding_schemes(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE scheme_dimensions (
      id TEXT PRIMARY KEY,
      scheme_id TEXT NOT NULL REFERENCES coding_schemes(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      research_meaning TEXT NOT NULL,
      coding_unit TEXT NOT NULL CHECK (coding_unit IN ('utterance', 'relation', 'episode')),
      applicability_json TEXT NOT NULL,
      cardinality TEXT NOT NULL CHECK (cardinality IN ('single', 'multiple')),
      missing_value_policy_json TEXT NOT NULL,
      display_order INTEGER NOT NULL CHECK (display_order >= 0),
      UNIQUE (scheme_id, code)
    );

    CREATE TABLE label_definitions (
      id TEXT PRIMARY KEY,
      dimension_id TEXT NOT NULL REFERENCES scheme_dimensions(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      display_name TEXT NOT NULL,
      display_order INTEGER NOT NULL CHECK (display_order >= 0),
      operational_definition TEXT NOT NULL,
      inclusion_criteria TEXT NOT NULL,
      exclusion_criteria TEXT NOT NULL,
      boundary_rule TEXT NOT NULL,
      guidance_json TEXT NOT NULL DEFAULT '{}',
      UNIQUE (dimension_id, code)
    );

    CREATE TABLE scheme_examples (
      id TEXT PRIMARY KEY,
      dimension_id TEXT NOT NULL REFERENCES scheme_dimensions(id) ON DELETE CASCADE,
      example_type TEXT NOT NULL CHECK (example_type IN ('few_shot', 'counterexample', 'contrast')),
      text TEXT NOT NULL,
      context TEXT,
      applicability TEXT NOT NULL CHECK (applicability IN ('applicable', 'not_applicable', 'uncertain')),
      label_codes_json TEXT NOT NULL DEFAULT '[]',
      rationale TEXT NOT NULL,
      source TEXT NOT NULL,
      approved INTEGER NOT NULL DEFAULT 0 CHECK (approved IN (0, 1))
    );

    CREATE INDEX idx_dimensions_scheme
      ON scheme_dimensions(scheme_id, display_order);
    CREATE INDEX idx_labels_dimension
      ON label_definitions(dimension_id, display_order);
    CREATE INDEX idx_examples_dimension
      ON scheme_examples(dimension_id, approved);

    INSERT INTO coding_schemes
      (id, name, version, origin, owner, purpose, status, base_version_id,
       created_at, updated_at)
    VALUES
      ('builtin_teacher_question_bloom', '教师提问分类（Bloom 六类）',
       'builtin_teacher_question_bloom@1.0.0', 'built_in', 'ClassTalk Lens',
       '教师提问的 Bloom 认知层级编码。', 'published', NULL,
       '2026-11-16T00:00:00.000Z', '2026-11-16T00:00:00.000Z'),
      ('builtin_student_response_solo', '学生回答分类（SOLO 五类）',
       'builtin_student_response_solo@1.0.0', 'built_in', 'ClassTalk Lens',
       '学生回答的 SOLO 结构层级编码。', 'published', NULL,
       '2026-11-16T00:00:00.000Z', '2026-11-16T00:00:00.000Z'),
      ('builtin_teacher_feedback_type', '教师反馈分类（三类）',
       'builtin_teacher_feedback_type@1.0.0', 'built_in', 'ClassTalk Lens',
       '教师反馈主要功能编码。', 'published', NULL,
       '2026-11-16T00:00:00.000Z', '2026-11-16T00:00:00.000Z');

    INSERT INTO scheme_dimensions
      (id, scheme_id, code, name, research_meaning, coding_unit,
       applicability_json, cardinality, missing_value_policy_json, display_order)
    VALUES
      ('builtin_teacher_question_bloom:teacher_question_bloom',
       'builtin_teacher_question_bloom', 'teacher_question_bloom',
       '教师提问分类（Bloom 六类）', '依据主要认知操作判断教师提问层级。',
       'utterance',
       '{"speakerRoles":["teacher"],"structuralRoles":["question"],"requiredRelation":null,"description":"仅适用于教师问题。","exclusionDescription":"非教师问题不适用。"}',
       'single',
       '{"allowOther":false,"otherRequiresNote":false,"allowUncertain":true,"uncertainMeaning":"上下文不足。","allowNotApplicable":true,"notApplicableMeaning":"不满足适用条件。"}',
       1),
      ('builtin_student_response_solo:student_response_solo',
       'builtin_student_response_solo', 'student_response_solo',
       '学生回答分类（SOLO 五类）', '结合教师提问判断学生回答的信息结构。',
       'utterance',
       '{"speakerRoles":["student"],"structuralRoles":["response"],"requiredRelation":{"type":"responds_to","direction":"outgoing"},"description":"仅适用于学生回答。","exclusionDescription":"非学生回答不适用。"}',
       'single',
       '{"allowOther":false,"otherRequiresNote":false,"allowUncertain":true,"uncertainMeaning":"上下文不足。","allowNotApplicable":true,"notApplicableMeaning":"不满足适用条件。"}',
       1),
      ('builtin_teacher_feedback_type:teacher_feedback_type',
       'builtin_teacher_feedback_type', 'teacher_feedback_type',
       '教师反馈分类（三类）', '依据反馈对学生回答发挥的主要功能判断。',
       'utterance',
       '{"speakerRoles":["teacher"],"structuralRoles":["feedback"],"requiredRelation":{"type":"feedback_on","direction":"outgoing"},"description":"仅适用于教师反馈。","exclusionDescription":"非教师反馈不适用。"}',
       'single',
       '{"allowOther":false,"otherRequiresNote":false,"allowUncertain":true,"uncertainMeaning":"上下文不足。","allowNotApplicable":true,"notApplicableMeaning":"不满足适用条件。"}',
       1);

    INSERT INTO label_definitions
      (id, dimension_id, code, display_name, display_order,
       operational_definition, inclusion_criteria, exclusion_criteria,
       boundary_rule, guidance_json)
    VALUES
      ('builtin_teacher_question_bloom:teacher_question_bloom:remember', 'builtin_teacher_question_bloom:teacher_question_bloom', 'remember', '知识型提问', 1, '从长时记忆中提取知识。', '再认或回忆知识。', '不包含需要解释关系或迁移应用的任务。', '按主要认知操作判断。', '{}'),
      ('builtin_teacher_question_bloom:teacher_question_bloom:understand', 'builtin_teacher_question_bloom:teacher_question_bloom', 'understand', '理解型提问', 2, '构建教学信息意义。', '解释、举例、分类、总结、推断、比较或说明。', '不包含仅回忆或要求新结构创造的任务。', '按主要认知操作判断。', '{}'),
      ('builtin_teacher_question_bloom:teacher_question_bloom:apply', 'builtin_teacher_question_bloom:teacher_question_bloom', 'apply', '应用型提问', 3, '在给定情境中应用程序。', '执行或实施已知程序。', '不包含主要目标为分解关系的任务。', '按主要认知操作判断。', '{}'),
      ('builtin_teacher_question_bloom:teacher_question_bloom:analyze', 'builtin_teacher_question_bloom:teacher_question_bloom', 'analyze', '分析型提问', 4, '将材料分解并探讨各部分关系。', '区别、组织或归属分析。', '不包含基于标准作价值判断的任务。', '按主要认知操作判断。', '{}'),
      ('builtin_teacher_question_bloom:teacher_question_bloom:evaluate', 'builtin_teacher_question_bloom:teacher_question_bloom', 'evaluate', '评价型提问', 5, '基于标准做出判断。', '核查或评判。', '不包含仅解释或比较信息的任务。', '按主要认知操作判断。', '{}'),
      ('builtin_teacher_question_bloom:teacher_question_bloom:create', 'builtin_teacher_question_bloom:teacher_question_bloom', 'create', '创造型提问', 6, '将要素整合为新的结构。', '生成、计划或产生新方案。', '不包含套用既有程序的任务。', '按主要认知操作判断。', '{}'),
      ('builtin_student_response_solo:student_response_solo:prestructural', 'builtin_student_response_solo:student_response_solo', 'prestructural', '前结构层次', 1, '未理解问题或答非所问。', '信息混乱、无效或错误使用概念。', '存在有效相关信息点时不使用。', '结合教师提问判断。', '{}'),
      ('builtin_student_response_solo:student_response_solo:unistructural', 'builtin_student_response_solo:student_response_solo', 'unistructural', '单点结构层次', 2, '只涉及一个有效信息点。', '简单识别、回忆或推测。', '多个独立有效点不使用。', '结合教师提问判断。', '{}'),
      ('builtin_student_response_solo:student_response_solo:multistructural', 'builtin_student_response_solo:student_response_solo', 'multistructural', '多点结构层次', 3, '多个要点但缺乏逻辑联系。', '罗列或重复多个信息点。', '要点已经形成因果或比较整合时不使用。', '不能按回答长度机械判断。', '{}'),
      ('builtin_student_response_solo:student_response_solo:relational', 'builtin_student_response_solo:student_response_solo', 'relational', '关联结构层次', 4, '整合多个信息点形成结构化回答。', '因果、比较、归纳或解释建构。', '仅出现连接词但未形成真实整合时不使用。', '判断信息点是否真正整合。', '{}'),
      ('builtin_student_response_solo:student_response_solo:extended_abstract', 'builtin_student_response_solo:student_response_solo', 'extended_abstract', '抽象拓展层次', 5, '迁移到新情境或形成创新概括。', '假设推演、类比、创新或抽象迁移。', '仅出现如果等词但未迁移时不使用。', '判断是否超越当前情境。', '{}'),
      ('builtin_teacher_feedback_type:teacher_feedback_type:corrective', 'builtin_teacher_feedback_type:teacher_feedback_type', 'corrective', '纠正型反馈', 1, '明确指出错误或不足。', '直接否定、委婉否定或纠错重构。', '主要功能为引导深化或鼓励时不使用。', '按主要功能判断。', '{}'),
      ('builtin_teacher_feedback_type:teacher_feedback_type:guiding', 'builtin_teacher_feedback_type:teacher_feedback_type', 'guiding', '启发型反馈', 2, '引导深化思考。', '追问补充、结构整合或逻辑重构。', '主要功能为纠正或肯定时不使用。', '按主要功能判断。', '{}'),
      ('builtin_teacher_feedback_type:teacher_feedback_type:encouraging', 'builtin_teacher_feedback_type:teacher_feedback_type', 'encouraging', '鼓励型反馈', 3, '增强参与动机。', '通用表扬、内容表扬或创新鼓励。', '表扬后主要进行纠正或深化引导时不使用。', '按主要功能判断。', '{}');

    DROP INDEX IF EXISTS idx_assignments_project;
    ALTER TABLE code_assignments RENAME TO legacy_code_assignments_v2;

    CREATE TABLE code_assignments (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      scheme_id TEXT NOT NULL REFERENCES coding_schemes(id) ON DELETE RESTRICT,
      scheme_version TEXT NOT NULL,
      dimension_id TEXT NOT NULL REFERENCES scheme_dimensions(id) ON DELETE RESTRICT,
      coding_object_type TEXT NOT NULL CHECK (coding_object_type IN ('utterance', 'relation', 'episode')),
      coding_object_id TEXT NOT NULL,
      ai_applicability TEXT CHECK (ai_applicability IN ('applicable', 'not_applicable', 'uncertain')),
      ai_rationale TEXT,
      final_applicability TEXT CHECK (final_applicability IN ('applicable', 'not_applicable', 'uncertain')),
      review_status TEXT NOT NULL DEFAULT 'unreviewed' CHECK (review_status IN ('unreviewed', 'needs_review', 'human_confirmed')),
      run_id TEXT REFERENCES run_records(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (coding_object_type, coding_object_id, dimension_id, scheme_version)
    );

    CREATE TABLE code_assignment_labels (
      assignment_id TEXT NOT NULL REFERENCES code_assignments(id) ON DELETE CASCADE,
      stage TEXT NOT NULL CHECK (stage IN ('ai', 'final')),
      label_id TEXT NOT NULL REFERENCES label_definitions(id) ON DELETE RESTRICT,
      display_order INTEGER NOT NULL CHECK (display_order >= 0),
      PRIMARY KEY (assignment_id, stage, label_id)
    );

    INSERT INTO code_assignments
      (id, project_id, scheme_id, scheme_version, dimension_id,
       coding_object_type, coding_object_id, ai_applicability, ai_rationale,
       final_applicability, review_status, run_id, created_at, updated_at)
    SELECT
      id,
      project_id,
      CASE dimension
        WHEN 'teacher_question_bloom' THEN 'builtin_teacher_question_bloom'
        WHEN 'student_response_solo' THEN 'builtin_student_response_solo'
        WHEN 'teacher_feedback_type' THEN 'builtin_teacher_feedback_type'
      END,
      codebook_version,
      CASE dimension
        WHEN 'teacher_question_bloom' THEN 'builtin_teacher_question_bloom:teacher_question_bloom'
        WHEN 'student_response_solo' THEN 'builtin_student_response_solo:student_response_solo'
        WHEN 'teacher_feedback_type' THEN 'builtin_teacher_feedback_type:teacher_feedback_type'
      END,
      'utterance',
      utterance_unit_id,
      ai_applicability,
      ai_rationale,
      final_applicability,
      review_status,
      run_id,
      created_at,
      updated_at
    FROM legacy_code_assignments_v2;

    INSERT INTO code_assignment_labels (assignment_id, stage, label_id, display_order)
    SELECT assignment.id, 'ai', label.id, 1
    FROM legacy_code_assignments_v2 assignment
    JOIN label_definitions label
      ON label.code = assignment.ai_code
     AND label.dimension_id = CASE assignment.dimension
       WHEN 'teacher_question_bloom' THEN 'builtin_teacher_question_bloom:teacher_question_bloom'
       WHEN 'student_response_solo' THEN 'builtin_student_response_solo:student_response_solo'
       WHEN 'teacher_feedback_type' THEN 'builtin_teacher_feedback_type:teacher_feedback_type'
     END
    WHERE assignment.ai_code IS NOT NULL;

    INSERT INTO code_assignment_labels (assignment_id, stage, label_id, display_order)
    SELECT assignment.id, 'final', label.id, 1
    FROM legacy_code_assignments_v2 assignment
    JOIN label_definitions label
      ON label.code = assignment.final_code
     AND label.dimension_id = CASE assignment.dimension
       WHEN 'teacher_question_bloom' THEN 'builtin_teacher_question_bloom:teacher_question_bloom'
       WHEN 'student_response_solo' THEN 'builtin_student_response_solo:student_response_solo'
       WHEN 'teacher_feedback_type' THEN 'builtin_teacher_feedback_type:teacher_feedback_type'
     END
    WHERE assignment.final_code IS NOT NULL;

    CREATE INDEX idx_assignments_project
      ON code_assignments(project_id, dimension_id, review_status);
    CREATE INDEX idx_assignment_labels_assignment
      ON code_assignment_labels(assignment_id, stage, display_order);

    DROP INDEX IF EXISTS idx_audit_project;
    ALTER TABLE audit_events RENAME TO legacy_audit_events_v2;

    CREATE TABLE audit_events (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      entity_type TEXT NOT NULL CHECK (entity_type IN (
        'project', 'source_turn', 'utterance_unit', 'relation',
        'coding_scheme', 'scheme_dimension', 'label_definition', 'code_assignment'
      )),
      entity_id TEXT NOT NULL,
      action TEXT NOT NULL CHECK (action IN (
        'create', 'update', 'delete', 'split', 'merge',
        'publish', 'archive', 'rollback'
      )),
      before_json TEXT,
      after_json TEXT,
      created_at TEXT NOT NULL
    );

    INSERT INTO audit_events
      (id, project_id, entity_type, entity_id, action,
       before_json, after_json, created_at)
    SELECT id, project_id, entity_type, entity_id, action,
           before_json, after_json, created_at
    FROM legacy_audit_events_v2;

    CREATE INDEX idx_audit_project ON audit_events(project_id, created_at);
  `,
} as const;
