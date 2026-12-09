import type {
  SourceTurn,
  SpeakerRole,
  UtteranceUnit,
} from "@classtalk-lens/domain";

const SPEAKER_ALIASES: Record<string, SpeakerRole> = {
  teacher: "teacher",
  教师: "teacher",
  老师: "teacher",
  师: "teacher",
  student: "student",
  学生: "student",
  生: "student",
};

export interface TranscriptParseIssue {
  lineNumber: number;
  line: string;
  code: "missing_separator" | "missing_speaker" | "missing_text" | "unknown_speaker";
  message: string;
}

export interface TranscriptParseResult {
  sourceTurns: SourceTurn[];
  utteranceUnits: UtteranceUnit[];
  issues: TranscriptParseIssue[];
}

export interface ParseTranscriptOptions {
  projectId: string;
  now?: string;
  allowUnknownSpeaker?: boolean;
}

function paddedNumber(value: number): string {
  return String(value).padStart(3, "0");
}

function resolveSpeaker(label: string): SpeakerRole | undefined {
  return SPEAKER_ALIASES[label.trim().toLowerCase()];
}

export function parseTranscript(
  input: string,
  options: ParseTranscriptOptions,
): TranscriptParseResult {
  const createdAt = options.now ?? new Date().toISOString();
  const sourceTurns: SourceTurn[] = [];
  const utteranceUnits: UtteranceUnit[] = [];
  const issues: TranscriptParseIssue[] = [];

  for (const [lineIndex, rawLine] of input.split(/\r?\n/).entries()) {
    const lineNumber = lineIndex + 1;
    const line = rawLine.trim();
    if (!line) continue;

    const separatorIndex = line.search(/[：:]/);
    if (separatorIndex < 0) {
      issues.push({
        lineNumber,
        line: rawLine,
        code: "missing_separator",
        message: "该行缺少中文或英文冒号。",
      });
      continue;
    }

    const speakerDisplay = line.slice(0, separatorIndex).trim();
    const text = line.slice(separatorIndex + 1).trim();
    if (!speakerDisplay) {
      issues.push({
        lineNumber,
        line: rawLine,
        code: "missing_speaker",
        message: "冒号前缺少说话人。",
      });
      continue;
    }
    if (!text) {
      issues.push({
        lineNumber,
        line: rawLine,
        code: "missing_text",
        message: "冒号后缺少发言内容。",
      });
      continue;
    }

    const speaker = resolveSpeaker(speakerDisplay);
    if (!speaker && !options.allowUnknownSpeaker) {
      issues.push({
        lineNumber,
        line: rawLine,
        code: "unknown_speaker",
        message: `无法识别说话人“${speakerDisplay}”。`,
      });
      continue;
    }

    const sourceTurnNumber = sourceTurns.length + 1;
    const sequence = paddedNumber(sourceTurnNumber);
    const sourceTurnId = `${options.projectId}:T${sequence}`;
    const utteranceId = `U${sequence}`;

    sourceTurns.push({
      id: sourceTurnId,
      projectId: options.projectId,
      sourceTurnNumber,
      sourceLineNumber: lineNumber,
      speaker: speaker ?? "other",
      speakerDisplay,
      originalText: text,
      createdAt,
    });

    utteranceUnits.push({
      id: `${options.projectId}:${utteranceId}`,
      projectId: options.projectId,
      sourceTurnId,
      utteranceId,
      sourceTurnNumber,
      sourceSegmentNumber: 1,
      speaker: speaker ?? "other",
      text,
      active: true,
      aiStructuralRole: null,
      finalStructuralRole: null,
      reviewStatus: "unreviewed",
      createdAt,
      updatedAt: createdAt,
    });
  }

  return { sourceTurns, utteranceUnits, issues };
}
