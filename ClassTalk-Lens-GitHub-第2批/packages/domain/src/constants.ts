export const SPEAKER_ROLES = ["teacher", "student", "other"] as const;

export const STRUCTURAL_ROLES = [
  "question",
  "response",
  "feedback",
  "other",
] as const;

export const RELATION_TYPES = ["responds_to", "feedback_on"] as const;

export const STRUCTURE_RULE_STATUSES = [
  "candidate",
  "published",
  "archived",
] as const;

export const STRUCTURE_RULE_ENGINE_TYPES = ["local_rules", "llm"] as const;

export const BUILT_IN_DIMENSION_CODES = [
  "teacher_question_bloom",
  "student_response_solo",
  "teacher_feedback_type",
] as const;

export const SCHEME_ORIGINS = ["built_in", "custom"] as const;

export const SCHEME_STATUSES = ["draft", "published", "archived"] as const;

export const CODING_UNIT_TYPES = ["utterance", "relation", "episode"] as const;

export const CODING_OBJECT_TYPES = ["utterance", "relation", "episode"] as const;

export const CODING_CARDINALITIES = ["single", "multiple"] as const;

export const SCHEME_EXAMPLE_TYPES = [
  "few_shot",
  "counterexample",
  "contrast",
] as const;

export const CODING_APPLICABILITIES = [
  "applicable",
  "not_applicable",
  "uncertain",
] as const;

export const TEACHER_QUESTION_CODES = [
  "remember",
  "understand",
  "apply",
  "analyze",
  "evaluate",
  "create",
] as const;

export const STUDENT_RESPONSE_CODES = [
  "prestructural",
  "unistructural",
  "multistructural",
  "relational",
  "extended_abstract",
] as const;

export const TEACHER_FEEDBACK_CODES = [
  "corrective",
  "guiding",
  "encouraging",
] as const;

export const BUILT_IN_CODES = [
  ...TEACHER_QUESTION_CODES,
  ...STUDENT_RESPONSE_CODES,
  ...TEACHER_FEEDBACK_CODES,
] as const;

export const REVIEW_STATUSES = [
  "unreviewed",
  "needs_review",
  "human_confirmed",
] as const;

export const PROJECT_STATUSES = ["draft", "active", "archived"] as const;

export const RUN_TYPES = [
  "structure",
  "coding",
  "calibration",
  "evaluation",
] as const;

export const RUN_STATUSES = [
  "pending",
  "running",
  "succeeded",
  "failed",
] as const;

export const SOURCE_FORMATS = ["txt_upload", "text_paste", "seed"] as const;

export const BUILT_IN_CODEBOOK_VERSION = "builtin_codebooks_v0.4";
