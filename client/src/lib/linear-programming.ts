export type Optimisation = "max" | "min";
export type Comparator = "<=" | ">=";

export interface LinearExpression {
  x: number;
  y: number;
  constant: number;
}

export interface ParsedConstraint {
  raw: string;
  a: number;
  b: number;
  rhs: number;
  comparator: Comparator;
}

export interface Point {
  x: number;
  y: number;
}

export interface Optimum {
  point: Point;
  value: number;
  optimalPoints: Point[];
  multiple: boolean;
}

export interface SolveResult {
  objective: LinearExpression | null;
  constraints: ParsedConstraint[];
  errors: string[];
  vertices: Point[];
  feasiblePolygon: Point[];
  optimum: Optimum | null;
  axisMax: number;
  isReady: boolean;
  isFeasible: boolean;
  hasRecessionDirection: boolean;
  objectiveUnbounded: boolean;
}

const EPSILON = 1e-8;

const numberText = (value: number) => {
  if (Math.abs(value) < EPSILON) return "0";
  if (Math.abs(value - Math.round(value)) < EPSILON) return String(Math.round(value));
  return String(Number(value.toFixed(3)));
};

export const formatValue = (value: number) => numberText(value);

const normalise = (input: string) =>
  input
    .replace(/−/g, "-")
    .replace(/×/g, "*")
    .replace(/\s+/g, "")
    .replace(/,/g, ".")
    .toLowerCase();

export function parseLinearSide(input: string): LinearExpression | null {
  const raw = normalise(input).replace(/\*/g, "");
  if (!raw || /[()]/.test(raw)) return null;

  const expression = raw.replace(/-/g, "+-").replace(/^\+/, "");
  const terms = expression.split("+");
  if (!terms.length || terms.some(term => !term)) return null;

  const result: LinearExpression = { x: 0, y: 0, constant: 0 };
  for (const term of terms) {
    const variableMatch = term.match(/^([+-]?(?:\d+(?:\.\d+)?|\.\d+)?)?([xy])$/);
    if (variableMatch) {
      const [, coefficientText = "", variable] = variableMatch;
      const coefficient =
        coefficientText === "" || coefficientText === "+"
          ? 1
          : coefficientText === "-"
            ? -1
            : Number(coefficientText);
      if (!Number.isFinite(coefficient)) return null;
      result[variable as "x" | "y"] += coefficient;
      continue;
    }

    if (/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(term)) {
      const constant = Number(term);
      if (!Number.isFinite(constant)) return null;
      result.constant += constant;
      continue;
    }

    return null;
  }

  return result;
}

export function parseConstraint(input: string): ParsedConstraint | { error: string } {
  const raw = input.trim();
  const comparatorMatch = raw.match(/(<=|>=|≤|≥|=)/);
  if (!comparatorMatch || comparatorMatch.index === undefined) {
    return { error: "請以 ≤ 或 ≥ 連接左右兩邊" };
  }

  const sign = comparatorMatch[0];
  if (sign === "=") return { error: "限制條件請使用 ≤ 或 ≥，不是 =" };

  const left = raw.slice(0, comparatorMatch.index);
  const right = raw.slice(comparatorMatch.index + sign.length);
  const leftExpression = parseLinearSide(left);
  const rightExpression = parseLinearSide(right);

  if (!leftExpression || !rightExpression) {
    return { error: "只支援 x、y、常數、+、− 及小數" };
  }

  const comparator: Comparator = sign === ">=" || sign === "≥" ? ">=" : "<=";
  const a = leftExpression.x - rightExpression.x;
  const b = leftExpression.y - rightExpression.y;
  const rhs = rightExpression.constant - leftExpression.constant;

  if (Math.abs(a) < EPSILON && Math.abs(b) < EPSILON) {
    return { error: "限制條件必須包含 x 或 y" };
  }

  return { raw, a, b, rhs, comparator };
}

export function parseObjective(input: string): LinearExpression | null {
  const withoutName = input.includes("=") ? input.slice(input.indexOf("=") + 1) : input;
  return parseLinearSide(withoutName);
}

export function objectiveLabel(input: string) {
  const match = input.match(/^\s*([A-Za-z][A-Za-z0-9_]*)\s*=/);
  return match ? match[1].toUpperCase() : "P";
}

function canonical(constraint: ParsedConstraint): Omit<ParsedConstraint, "comparator"> {
  if (constraint.comparator === "<=") {
    return { raw: constraint.raw, a: constraint.a, b: constraint.b, rhs: constraint.rhs };
  }
  return { raw: constraint.raw, a: -constraint.a, b: -constraint.b, rhs: -constraint.rhs };
}

function satisfies(point: Point, constraint: ParsedConstraint) {
  const item = canonical(constraint);
  return item.a * point.x + item.b * point.y <= item.rhs + EPSILON;
}

function uniquePoints(points: Point[]) {
  return points.filter(
    (point, index) =>
      points.findIndex(
        candidate =>
          Math.abs(candidate.x - point.x) < 1e-6 && Math.abs(candidate.y - point.y) < 1e-6,
      ) === index,
  );
}

function intersect(first: ParsedConstraint, second: ParsedConstraint): Point | null {
  const a = canonical(first);
  const b = canonical(second);
  const determinant = a.a * b.b - b.a * a.b;
  if (Math.abs(determinant) < EPSILON) return null;

  return {
    x: (a.rhs * b.b - b.rhs * a.b) / determinant,
    y: (a.a * b.rhs - b.a * a.rhs) / determinant,
  };
}

function clipPolygon(polygon: Point[], constraint: ParsedConstraint): Point[] {
  const item = canonical(constraint);
  const next: Point[] = [];
  const value = (point: Point) => item.a * point.x + item.b * point.y - item.rhs;

  for (let index = 0; index < polygon.length; index += 1) {
    const current = polygon[index];
    const previous = polygon[(index + polygon.length - 1) % polygon.length];
    const currentValue = value(current);
    const previousValue = value(previous);
    const currentInside = currentValue <= EPSILON;
    const previousInside = previousValue <= EPSILON;

    if (currentInside !== previousInside) {
      const ratio = previousValue / (previousValue - currentValue);
      next.push({
        x: previous.x + ratio * (current.x - previous.x),
        y: previous.y + ratio * (current.y - previous.y),
      });
    }
    if (currentInside) next.push(current);
  }

  return uniquePoints(next);
}

function orderPolygon(points: Point[]) {
  if (points.length < 3) return points;
  const center = points.reduce(
    (total, point) => ({ x: total.x + point.x / points.length, y: total.y + point.y / points.length }),
    { x: 0, y: 0 },
  );
  return [...points].sort(
    (first, second) =>
      Math.atan2(first.y - center.y, first.x - center.x) -
      Math.atan2(second.y - center.y, second.x - center.x),
  );
}

function estimateAxisMax(constraints: ParsedConstraint[]) {
  const intercepts: number[] = [10];
  constraints.forEach(constraint => {
    const item = canonical(constraint);
    if (Math.abs(item.a) > EPSILON) {
      const xIntercept = item.rhs / item.a;
      if (Number.isFinite(xIntercept) && xIntercept > 0) intercepts.push(xIntercept);
    }
    if (Math.abs(item.b) > EPSILON) {
      const yIntercept = item.rhs / item.b;
      if (Number.isFinite(yIntercept) && yIntercept > 0) intercepts.push(yIntercept);
    }
  });

  const candidate = Math.max(...intercepts) * 1.18;
  const scale = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(candidate, 1))) - 1);
  return Math.max(10, Math.ceil(candidate / (5 * scale)) * 5 * scale);
}

function findRecessionDirections(constraints: ParsedConstraint[]) {
  const candidates: Point[] = [{ x: 1, y: 0 }, { x: 0, y: 1 }];
  constraints.forEach(constraint => {
    const item = canonical(constraint);
    candidates.push({ x: -item.b, y: item.a }, { x: item.b, y: -item.a });
  });

  return candidates
    .filter(direction => Math.hypot(direction.x, direction.y) > EPSILON)
    .map(direction => {
      const length = Math.hypot(direction.x, direction.y);
      return { x: direction.x / length, y: direction.y / length };
    })
    .filter(direction =>
      constraints.every(constraint => {
        const item = canonical(constraint);
        return item.a * direction.x + item.b * direction.y <= EPSILON;
      }),
    )
    .filter(
      (direction, index, directions) =>
        directions.findIndex(
          candidate =>
            Math.abs(candidate.x - direction.x) < 1e-6 && Math.abs(candidate.y - direction.y) < 1e-6,
        ) === index,
    );
}

export function solveLinearProgram(
  objectiveInput: string,
  optimisation: Optimisation,
  constraintInputs: string[],
): SolveResult {
  const objective = parseObjective(objectiveInput);
  const errors: string[] = [];
  if (!objective) errors.push("目標函數格式未能識別，例如 P = 3x + 2y");

  const constraints: ParsedConstraint[] = [];
  constraintInputs
    .map(input => input.trim())
    .filter(Boolean)
    .forEach((input, index) => {
      const parsed = parseConstraint(input);
      if ("error" in parsed) errors.push(`限制 ${index + 1}：${parsed.error}`);
      else constraints.push(parsed);
    });

  if (!constraints.length) errors.push("請至少輸入一項限制條件");

  const nonNegative: ParsedConstraint[] = [
    { raw: "x ≥ 0", a: -1, b: 0, rhs: 0, comparator: "<=" },
    { raw: "y ≥ 0", a: 0, b: -1, rhs: 0, comparator: "<=" },
  ];
  const allConstraints = [...constraints, ...nonNegative];
  const axisMax = estimateAxisMax(allConstraints);

  if (errors.length) {
    return {
      objective,
      constraints,
      errors,
      vertices: [],
      feasiblePolygon: [],
      optimum: null,
      axisMax,
      isReady: false,
      isFeasible: false,
      hasRecessionDirection: false,
      objectiveUnbounded: false,
    };
  }

  const vertices = orderPolygon(
    uniquePoints(
      allConstraints.flatMap((constraint, index) =>
        allConstraints.slice(index + 1).flatMap(next => {
          const point = intersect(constraint, next);
          return point && allConstraints.every(item => satisfies(point, item)) ? [point] : [];
        }),
      ),
    ),
  );
  const isFeasible = vertices.length > 0;

  let feasiblePolygon: Point[] = [
    { x: 0, y: 0 },
    { x: axisMax, y: 0 },
    { x: axisMax, y: axisMax },
    { x: 0, y: axisMax },
  ];
  allConstraints.forEach(constraint => {
    feasiblePolygon = clipPolygon(feasiblePolygon, constraint);
  });
  feasiblePolygon = orderPolygon(feasiblePolygon);

  if (!isFeasible || !objective) {
    return {
      objective,
      constraints,
      errors,
      vertices,
      feasiblePolygon,
      optimum: null,
      axisMax,
      isReady: true,
      isFeasible,
      hasRecessionDirection: false,
      objectiveUnbounded: false,
    };
  }

  const recessionDirections = findRecessionDirections(allConstraints);
  const hasRecessionDirection = recessionDirections.length > 0;
  const objectiveChange = (direction: Point) => objective.x * direction.x + objective.y * direction.y;
  const objectiveUnbounded = recessionDirections.some(direction =>
    optimisation === "max" ? objectiveChange(direction) > EPSILON : objectiveChange(direction) < -EPSILON,
  );

  let optimum: Optimum | null = null;
  if (!objectiveUnbounded) {
    const valueAt = (point: Point) => objective.x * point.x + objective.y * point.y + objective.constant;
    const values = vertices.map(valueAt);
    const bestValue = optimisation === "max" ? Math.max(...values) : Math.min(...values);
    const optimalPoints = vertices.filter(point => Math.abs(valueAt(point) - bestValue) < 1e-6);
    const multiple =
      optimalPoints.length > 1 ||
      recessionDirections.some(direction => Math.abs(objectiveChange(direction)) < EPSILON);
    optimum = { point: optimalPoints[0], value: bestValue, optimalPoints, multiple };
  }

  return {
    objective,
    constraints,
    errors,
    vertices,
    feasiblePolygon,
    optimum,
    axisMax,
    isReady: true,
    isFeasible,
    hasRecessionDirection,
    objectiveUnbounded,
  };
}

export function latexForExpression(expression: LinearExpression | null) {
  if (!expression) return "\\text{—}";
  const terms: Array<{ coefficient: number; variable?: string }> = [
    { coefficient: expression.x, variable: "x" },
    { coefficient: expression.y, variable: "y" },
    { coefficient: expression.constant },
  ].filter(item => Math.abs(item.coefficient) > EPSILON);

  if (!terms.length) return "0";

  return terms
    .map((term, index) => {
      const negative = term.coefficient < 0;
      const absolute = Math.abs(term.coefficient);
      const coefficient = term.variable && Math.abs(absolute - 1) < EPSILON ? "" : numberText(absolute);
      const body = `${coefficient}${term.variable ?? ""}`;
      if (index === 0) return negative ? `-${body}` : body;
      return negative ? ` - ${body}` : ` + ${body}`;
    })
    .join("");
}

export function latexForInput(input: string) {
  return input
    .trim()
    .replace(/−/g, "-")
    .replace(/×/g, "\\times ")
    .replace(/<=|≤/g, "\\le ")
    .replace(/>=|≥/g, "\\ge ")
    .replace(/\*/g, "\\cdot ")
    .replace(/\s+/g, " ");
}
