import { describe, expect, it } from "vitest";
import { evaluatePacoSingleLabel } from "../src";

describe("PACO single-label evaluation port", () => {
  it("reports accuracy, macro F1, weighted F1 and sample errors", () => {
    const result = evaluatePacoSingleLabel([
      { id: "1", gold: "a", predicted: "a" },
      { id: "2", gold: "a", predicted: "b" },
      { id: "3", gold: "b", predicted: "b" },
    ], ["a", "b"]);
    expect(result.accuracy).toBeCloseTo(2 / 3);
    expect(result.macroF1).toBeCloseTo((2 / 3 + 2 / 3) / 2);
    expect(result.weightedF1).toBeCloseTo(2 / 3);
    expect(result.errors).toEqual([{ id: "2", gold: "a", predicted: "b" }]);
  });

  it("treats n/a as a separate fallback state and rejects unknown labels", () => {
    const result = evaluatePacoSingleLabel([
      { id: "1", gold: "n/a", predicted: "a" },
    ], ["a", "n/a"]);
    expect(result.errors).toHaveLength(1);
    expect(() => evaluatePacoSingleLabel([
      { id: "1", gold: "a", predicted: "other" },
    ], ["a", "n/a"])).toThrow("标签集之外");
  });
});
