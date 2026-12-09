import type { DatabaseSync } from "node:sqlite";

import { getProjectCodingWorkspace } from "./coding-repositories";

export interface StatisticsLabelCount {
  code: string;
  name: string;
  count: number;
  percentage: number;
}

export interface StatisticsDimension {
  id: string;
  code: string;
  name: string;
  schemeName: string;
  schemeVersion: string;
  total: number;
  confirmed: number;
  pending: number;
  labels: StatisticsLabelCount[];
}

export interface StatisticsExportRow {
  projectId: string;
  projectName: string;
  utteranceId: string;
  sourceTurnNumber: number;
  speaker: string;
  structuralRole: string;
  utteranceText: string;
  contextRelationType: string;
  contextText: string;
  schemeId: string;
  schemeName: string;
  schemeVersion: string;
  dimensionCode: string;
  dimensionName: string;
  finalLabelCode: string;
  finalLabelName: string;
  reviewStatus: string;
  confirmedAt: string;
}

export interface ProjectStatistics {
  project: { id: string; name: string };
  summary: {
    total: number;
    confirmed: number;
    pending: number;
    completionPercentage: number;
  };
  dimensions: StatisticsDimension[];
  exportRows: StatisticsExportRow[];
}

function percentage(count: number, total: number): number {
  if (total === 0) return 0;
  return Math.round((count / total) * 1000) / 10;
}

export function getProjectStatistics(
  database: DatabaseSync,
  projectId: string,
): ProjectStatistics | null {
  const workspace = getProjectCodingWorkspace(database, projectId);
  if (!workspace) return null;

  const isFinal = (item: ProjectCodingWorkspaceItem) =>
    item.reviewStatus === "human_confirmed" &&
    item.finalApplicability === "applicable" &&
    item.finalLabels.length > 0;
  const confirmedItems = workspace.items.filter(isFinal);

  const dimensions = workspace.dimensions.map((dimension): StatisticsDimension => {
    const items = workspace.items.filter((item) => item.dimensionId === dimension.id);
    const finals = items.filter(isFinal);
    const first = items[0];
    return {
      id: dimension.id,
      code: dimension.code,
      name: dimension.name,
      schemeName: first?.schemeName ?? dimension.name,
      schemeVersion: first?.schemeVersion ?? "—",
      total: items.length,
      confirmed: finals.length,
      pending: items.length - finals.length,
      labels: dimension.labels.map((label) => {
        const count = finals.filter((item) =>
          item.finalLabels.some((finalLabel) => finalLabel.code === label.code),
        ).length;
        return {
          code: label.code,
          name: label.name,
          count,
          percentage: percentage(count, finals.length),
        };
      }),
    };
  });

  return {
    project: workspace.project,
    summary: {
      total: workspace.items.length,
      confirmed: confirmedItems.length,
      pending: workspace.items.length - confirmedItems.length,
      completionPercentage: percentage(confirmedItems.length, workspace.items.length),
    },
    dimensions,
    exportRows: confirmedItems.map((item) => ({
      projectId: workspace.project.id,
      projectName: workspace.project.name,
      utteranceId: item.utteranceId,
      sourceTurnNumber: item.sourceTurnNumber,
      speaker: item.speaker,
      structuralRole: item.structuralRole,
      utteranceText: item.text,
      contextRelationType: item.contextRelationType ?? "",
      contextText: item.contextText ?? "",
      schemeId: item.schemeId,
      schemeName: item.schemeName,
      schemeVersion: item.schemeVersion,
      dimensionCode: item.dimensionCode,
      dimensionName: item.dimensionName,
      finalLabelCode: item.finalLabels[0]!.code,
      finalLabelName: item.finalLabels[0]!.name,
      reviewStatus: item.reviewStatus,
      confirmedAt: item.updatedAt,
    })),
  };
}

type ProjectCodingWorkspaceItem = NonNullable<
  ReturnType<typeof getProjectCodingWorkspace>
>["items"][number];

const CSV_COLUMNS: Array<[keyof StatisticsExportRow, string]> = [
  ["projectId", "project_id"],
  ["projectName", "project_name"],
  ["utteranceId", "utterance_id"],
  ["sourceTurnNumber", "source_turn_number"],
  ["speaker", "speaker"],
  ["structuralRole", "structural_role"],
  ["utteranceText", "utterance_text"],
  ["contextRelationType", "context_relation_type"],
  ["contextText", "context_text"],
  ["schemeId", "scheme_id"],
  ["schemeName", "scheme_name"],
  ["schemeVersion", "scheme_version"],
  ["dimensionCode", "dimension_code"],
  ["dimensionName", "dimension_name"],
  ["finalLabelCode", "final_label_code"],
  ["finalLabelName", "final_label_name"],
  ["reviewStatus", "review_status"],
  ["confirmedAt", "confirmed_at"],
];

function csvCell(value: string | number): string {
  let text = String(value).replace(/\r\n?/g, "\n");
  if (/^[=+\-@]/u.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function createProjectStatisticsCsv(statistics: ProjectStatistics): string {
  const header = CSV_COLUMNS.map(([, name]) => csvCell(name)).join(",");
  const rows = statistics.exportRows.map((row) =>
    CSV_COLUMNS.map(([key]) => csvCell(row[key])).join(","),
  );
  return `\uFEFF${[header, ...rows].join("\r\n")}\r\n`;
}
