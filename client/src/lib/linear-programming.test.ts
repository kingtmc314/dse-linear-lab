import { describe, expect, it } from "vitest";
import { formatRational, parseConstraint, pointText, solveLinearProgram } from "./linear-programming";

describe("solveLinearProgram", () => {
  it("does not add non-negative restrictions unless the learner supplies them", () => {
    const result = solveLinearProgram("P = x + y", "max", ["x + y ≤ 2", "x ≥ -1", "y ≥ -1"]);

    expect(result.isFeasible).toBe(true);
    expect(result.bounds.minX).toBeLessThan(0);
    expect(result.bounds.minY).toBeLessThan(0);
    expect(result.vertices.map(pointText)).toEqual(expect.arrayContaining(["(-1, -1)", "(3, -1)", "(-1, 3)"]));
    expect(result.optimum && formatRational(result.optimum.value)).toBe("2");
  });

  it("preserves exact fractional vertices and objective values", () => {
    const result = solveLinearProgram("P = 3x + 2y", "max", ["2x + y ≤ 5", "x + 2y ≤ 5", "x ≥ 0", "y ≥ 0"]);

    expect(result.optimum && pointText(result.optimum.point)).toBe("(5/3, 5/3)");
    expect(result.optimum && formatRational(result.optimum.value)).toBe("25/3");
  });

  it("uses the supplied Latin and lowercase Greek decision-variable names", () => {
    const latin = solveLinearProgram("Q = 3a + 2b", "max", ["a + b ≤ 4", "a ≥ 0", "b ≥ 0"]);
    const greek = solveLinearProgram("P = 3α + 2β", "max", ["α + β ≤ 4", "α ≥ 0", "β ≥ 0"]);

    expect(latin.variables).toEqual(["a", "b"]);
    expect(greek.variables).toEqual(["α", "β"]);
    expect(latin.optimum && formatRational(latin.optimum.value)).toBe("12");
    expect(greek.optimum && formatRational(greek.optimum.value)).toBe("12");
  });

  it("keeps unboundedness scale-invariant for arbitrarily small rational coefficients", () => {
    const tinyObjective = solveLinearProgram("P = 0.0000000001x", "max", ["x ≥ 0", "y ≥ 0"]);
    const scaledConstraint = solveLinearProgram("P = x + y", "max", ["0.0000000001x + 0.0000000001y ≤ 0"]);

    expect(tinyObjective.objectiveUnbounded).toBe(true);
    expect(tinyObjective.optimum).toBeNull();
    expect(scaledConstraint.objectiveUnbounded).toBe(false);
    expect(scaledConstraint.optimum && formatRational(scaledConstraint.optimum.value)).toBe("0");
    expect(scaledConstraint.optimum?.multiple).toBe(true);
  });

  it("rejects an exactly infeasible region even when its gap is below a graphical tolerance", () => {
    const result = solveLinearProgram("P = x + y", "max", ["x ≥ 1", "x ≤ 9999999999/10000000000", "y ≥ 0"]);

    expect(result.isFeasible).toBe(false);
    expect(result.feasiblePolygon).toEqual([]);
    expect(result.optimum).toBeNull();
  });

  it("returns English validation messages when English is selected", () => {
    const malformed = parseConstraint("x + y", "en");
    const result = solveLinearProgram("P = x + y", "max", ["x + y = 3"], "en");

    expect("error" in malformed && malformed.error).toBe("Use ≤ or ≥ to separate the two sides.");
    expect(result.errors).toEqual(expect.arrayContaining(["Constraint 1: Constraints must use ≤ or ≥, not =."]));
  });

  it("accepts signed variables with an implicit unit coefficient", () => {
    const constraint = parseConstraint("2x - y ≤ 4");
    const greekConstraint = parseConstraint("-α + β ≥ 3");
    const result = solveLinearProgram("P = -x + y", "max", ["x ≥ 0", "y ≥ 0", "x ≤ 4", "y ≤ 4"]);

    expect("error" in constraint).toBe(false);
    expect("error" in greekConstraint).toBe(false);
    if (!("error" in constraint)) {
      expect(formatRational(constraint.coefficients.x)).toBe("2");
      expect(formatRational(constraint.coefficients.y)).toBe("-1");
    }
    if (!("error" in greekConstraint)) {
      expect(formatRational(greekConstraint.coefficients.α)).toBe("-1");
      expect(formatRational(greekConstraint.coefficients.β)).toBe("1");
    }
    expect(result.errors).toEqual([]);
    expect(result.optimum && pointText(result.optimum.point)).toBe("(0, 4)");
    expect(result.optimum && formatRational(result.optimum.value)).toBe("4");
  });
});
