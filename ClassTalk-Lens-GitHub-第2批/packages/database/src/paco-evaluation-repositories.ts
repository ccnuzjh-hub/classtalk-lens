import type { DatabaseSync } from "node:sqlite";
import { evaluatePacoSingleLabel, type PacoEvaluationPair, type PacoEvaluationResult } from "@classtalk-lens/domain";
import { getProjectCodingWorkspace } from "./coding-repositories";

export interface PacoDimensionEvaluation {
  dimensionId: string;
  dimensionName: string;
  schemeVersion: string;
  confirmedCount: number;
  missingPredictionCount: number;
  pairs: PacoEvaluationPair[];
  result: PacoEvaluationResult | null;
  errors: Array<PacoEvaluationPair & { utteranceId: string; text: string }>;
}

export interface ProjectPacoEvaluation {
  project: { id: string; name: string };
  engine: "paco_singlelabel_ts_v1";
  dimensions: PacoDimensionEvaluation[];
}

export function getProjectPacoEvaluation(
  database: DatabaseSync,
  projectId: string,
): ProjectPacoEvaluation | null {
  const workspace = getProjectCodingWorkspace(database, projectId);
  if (!workspace) return null;
  return {
    project: workspace.project,
    engine: "paco_singlelabel_ts_v1",
    dimensions: workspace.dimensions.map((dimension) => {
      const confirmed = workspace.items.filter((item) =>
        item.dimensionId === dimension.id && item.reviewStatus === "human_confirmed" &&
        (item.finalApplicability === "applicable" || item.finalApplicability === "uncertain"));
      const evaluable = confirmed.filter((item) =>
        item.aiApplicability === "uncertain" || item.aiLabels.length === 1);
      const pairs = evaluable.map((item): PacoEvaluationPair => ({
        id: item.id,
        gold: item.finalApplicability === "uncertain" ? "n/a" : item.finalLabels[0]!.code,
        predicted: item.aiApplicability === "uncertain" ? "n/a" : item.aiLabels[0]!.code,
      }));
      const universe = dimension.labels.map((label) => label.code);
      if (dimension.allowUncertain) universe.push("n/a");
      const result = pairs.length ? evaluatePacoSingleLabel(pairs, universe) : null;
      const byId = new Map(evaluable.map((item) => [item.id, item]));
      return {
        dimensionId: dimension.id,
        dimensionName: dimension.name,
        schemeVersion: dimension.schemeVersion,
        confirmedCount: confirmed.length,
        missingPredictionCount: confirmed.length - evaluable.length,
        pairs,
        result,
        errors: (result?.errors ?? []).map((pair) => ({
          ...pair,
          utteranceId: byId.get(pair.id)!.utteranceId,
          text: byId.get(pair.id)!.text,
        })),
      };
    }),
  };
}
