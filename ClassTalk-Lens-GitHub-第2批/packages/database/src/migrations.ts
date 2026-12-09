import { genericCodingFrameworkMigration } from "./migration-0003-generic-coding";
import { recoverableStructureMigration } from "./migration-0004-recoverable-structure";
import { structureRuleVersionsMigration } from "./migration-0005-structure-rule-versions";
import { structureCalibrationMigration } from "./migration-0006-structure-calibration";
import { structureRuleReleasesMigration } from "./migration-0007-structure-rule-releases";
import { builtInCodingRequiredLabelsMigration } from "./migration-0008-built-in-coding-required-labels";
import { projectCodingSchemesMigration } from "./migration-0009-project-coding-schemes";
import { modelAdaptersMigration } from "./migration-0010-model-adapters";
import { modelConnectionsMigration } from "./migration-0011-model-connections";
import { knowledgeBasesMigration } from "./migration-0012-knowledge-bases";
import { builtInUncertainMigration } from "./migration-0013-built-in-uncertain";
import { evaluationDatasetsMigration } from "./migration-0014-evaluation-datasets";
import { goldDatasetsMigration } from "./migration-0015-gold-datasets";

export interface Migration {
  id: string;
  sql: string;
}

export const migrations: Migration[] = [
  {
    id: "0001_initial_schema",
    sql: `
      CREATE TABLE projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        source_format TEXT NOT NULL CHECK (source_format IN ('txt_upload', 'text_paste', 'seed')),
        raw_text TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'archived')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE source_turns (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        source_turn_number INTEGER NOT NULL CHECK (source_turn_number > 0),
        source_line_number INTEGER NOT NULL CHECK (source_line_number > 0),
        speaker TEXT NOT NULL CHECK (speaker IN ('teacher', 'student', 'other')),
        speaker_display TEXT NOT NULL,
        original_text TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (project_id, source_turn_number)
      );

      CREATE TABLE utterance_units (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        source_turn_id TEXT NOT NULL REFERENCES source_turns(id) ON DELETE CASCADE,
        utterance_id TEXT NOT NULL,
        source_turn_number INTEGER NOT NULL CHECK (source_turn_number > 0),
        source_segment_number INTEGER NOT NULL CHECK (source_segment_number > 0),
        speaker TEXT NOT NULL CHECK (speaker IN ('teacher', 'student', 'other')),
        text TEXT NOT NULL,
        ai_structural_role TEXT CHECK (ai_structural_role IN ('question', 'response', 'feedback', 'other')),
        final_structural_role TEXT CHECK (final_structural_role IN ('question', 'response', 'feedback', 'other')),
        review_status TEXT NOT NULL DEFAULT 'unreviewed' CHECK (review_status IN ('unreviewed', 'needs_review', 'human_confirmed')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (project_id, utterance_id),
        UNIQUE (source_turn_id, source_segment_number)
      );

      CREATE TABLE discourse_relations (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        source_utterance_unit_id TEXT NOT NULL REFERENCES utterance_units(id) ON DELETE CASCADE,
        target_utterance_unit_id TEXT NOT NULL REFERENCES utterance_units(id) ON DELETE CASCADE,
        relation_type TEXT NOT NULL CHECK (relation_type IN ('responds_to', 'feedback_to')),
        ai_suggested INTEGER NOT NULL DEFAULT 0 CHECK (ai_suggested IN (0, 1)),
        review_status TEXT NOT NULL DEFAULT 'unreviewed' CHECK (review_status IN ('unreviewed', 'needs_review', 'human_confirmed')),
        run_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (source_utterance_unit_id, target_utterance_unit_id, relation_type)
      );

      CREATE TABLE coding_schemes (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        version TEXT NOT NULL UNIQUE,
        dimension TEXT NOT NULL,
        labels_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE run_records (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        run_type TEXT NOT NULL CHECK (run_type IN ('structure', 'question_code')),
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

      CREATE TABLE code_assignments (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        utterance_unit_id TEXT NOT NULL REFERENCES utterance_units(id) ON DELETE CASCADE,
        dimension TEXT NOT NULL CHECK (dimension = 'teacher_question_type'),
        ai_code TEXT CHECK (ai_code IN ('open', 'closed', 'uncertain')),
        ai_rationale TEXT,
        final_code TEXT CHECK (final_code IN ('open', 'closed', 'uncertain')),
        review_status TEXT NOT NULL DEFAULT 'unreviewed' CHECK (review_status IN ('unreviewed', 'needs_review', 'human_confirmed')),
        codebook_version TEXT NOT NULL,
        run_id TEXT REFERENCES run_records(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (utterance_unit_id, dimension, codebook_version)
      );

      CREATE TABLE audit_events (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        entity_type TEXT NOT NULL CHECK (entity_type IN ('project', 'source_turn', 'utterance_unit', 'relation', 'code_assignment')),
        entity_id TEXT NOT NULL,
        action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete', 'split', 'merge')),
        before_json TEXT,
        after_json TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX idx_source_turns_project ON source_turns(project_id, source_turn_number);
      CREATE INDEX idx_units_project ON utterance_units(project_id, source_turn_number, source_segment_number);
      CREATE INDEX idx_relations_project ON discourse_relations(project_id, relation_type);
      CREATE INDEX idx_assignments_project ON code_assignments(project_id, review_status);
      CREATE INDEX idx_runs_project ON run_records(project_id, created_at);
      CREATE INDEX idx_audit_project ON audit_events(project_id, created_at);
    `,
  },
  {
    id: "0002_builtin_codebooks",
    sql: `
      DROP INDEX IF EXISTS idx_assignments_project;
      ALTER TABLE code_assignments RENAME TO legacy_question_code_assignments;

      CREATE TABLE code_assignments (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        utterance_unit_id TEXT NOT NULL REFERENCES utterance_units(id) ON DELETE CASCADE,
        dimension TEXT NOT NULL CHECK (dimension IN (
          'teacher_question_bloom',
          'student_response_solo',
          'teacher_feedback_type'
        )),
        ai_applicability TEXT CHECK (ai_applicability IN ('applicable', 'not_applicable', 'uncertain')),
        ai_code TEXT CHECK (ai_code IS NULL OR ai_code IN (
          'remember', 'understand', 'apply', 'analyze', 'evaluate', 'create',
          'prestructural', 'unistructural', 'multistructural', 'relational', 'extended_abstract',
          'corrective', 'guiding', 'encouraging'
        )),
        ai_rationale TEXT,
        final_applicability TEXT CHECK (final_applicability IN ('applicable', 'not_applicable', 'uncertain')),
        final_code TEXT CHECK (final_code IS NULL OR final_code IN (
          'remember', 'understand', 'apply', 'analyze', 'evaluate', 'create',
          'prestructural', 'unistructural', 'multistructural', 'relational', 'extended_abstract',
          'corrective', 'guiding', 'encouraging'
        )),
        review_status TEXT NOT NULL DEFAULT 'unreviewed' CHECK (review_status IN ('unreviewed', 'needs_review', 'human_confirmed')),
        codebook_version TEXT NOT NULL,
        run_id TEXT REFERENCES run_records(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (
          (ai_applicability IS NULL AND ai_code IS NULL) OR
          (ai_applicability = 'applicable' AND ai_code IS NOT NULL) OR
          (ai_applicability IN ('not_applicable', 'uncertain') AND ai_code IS NULL)
        ),
        CHECK (
          (final_applicability IS NULL AND final_code IS NULL) OR
          (final_applicability = 'applicable' AND final_code IS NOT NULL) OR
          (final_applicability IN ('not_applicable', 'uncertain') AND final_code IS NULL)
        ),
        UNIQUE (utterance_unit_id, dimension, codebook_version)
      );

      CREATE INDEX idx_assignments_project
        ON code_assignments(project_id, dimension, review_status);

      INSERT OR IGNORE INTO coding_schemes
        (id, name, version, dimension, labels_json, created_at)
      VALUES
        (
          'builtin_teacher_question_bloom',
          '教师提问分类（Bloom 六类）',
          'builtin_teacher_question_bloom@1.0.0',
          'teacher_question_bloom',
          '[{"code":"remember","name":"知识型提问"},{"code":"understand","name":"理解型提问"},{"code":"apply","name":"应用型提问"},{"code":"analyze","name":"分析型提问"},{"code":"evaluate","name":"评价型提问"},{"code":"create","name":"创造型提问"}]',
          '2026-11-16T00:00:00.000Z'
        ),
        (
          'builtin_student_response_solo',
          '学生回答分类（SOLO 五类）',
          'builtin_student_response_solo@1.0.0',
          'student_response_solo',
          '[{"code":"prestructural","name":"前结构层次"},{"code":"unistructural","name":"单点结构层次"},{"code":"multistructural","name":"多点结构层次"},{"code":"relational","name":"关联结构层次"},{"code":"extended_abstract","name":"抽象拓展层次"}]',
          '2026-11-16T00:00:00.000Z'
        ),
        (
          'builtin_teacher_feedback_type',
          '教师反馈分类（三类）',
          'builtin_teacher_feedback_type@1.0.0',
          'teacher_feedback_type',
          '[{"code":"corrective","name":"纠正型反馈"},{"code":"guiding","name":"启发型反馈"},{"code":"encouraging","name":"鼓励型反馈"}]',
          '2026-11-16T00:00:00.000Z'
        );
    `,
  },
  genericCodingFrameworkMigration,
  recoverableStructureMigration,
  structureRuleVersionsMigration,
  structureCalibrationMigration,
  structureRuleReleasesMigration,
  builtInCodingRequiredLabelsMigration,
  projectCodingSchemesMigration,
  modelAdaptersMigration,
  modelConnectionsMigration,
  knowledgeBasesMigration,
  builtInUncertainMigration,
  evaluationDatasetsMigration,
  goldDatasetsMigration,
];
