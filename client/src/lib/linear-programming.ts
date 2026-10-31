import type { Locale } from "./locale";

export type Optimisation = "max" | "min";
export type Comparator = "<=" | ">=";

export interface Rational {
  numerator: bigint;
  denominator: bigint;
}

export interface LinearExpression {
  coefficients: Record<string, Rational>;
  constant: Rational;
  variables: string[];
}

export interface ParsedConstraint {
  raw: string;
  coefficients: Record<string, Rational>;
  rhs: Rational;
  comparator: Comparator;
  variables: string[];
}

export interface Point {
  x: number;
  y: number;
  exactX: Rational;
  exactY: Rational;
}

export interface AxisBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  span: number;
}

export interface Optimum {
  point: Point;
  value: Rational;
  optimalPoints: Point[];
  multiple: boolean;
}

export interface SolveResult {
  objective: LinearExpression | null;
  constraints: ParsedConstraint[];
  variables: [string, string];
  errors: string[];
  vertices: Point[];
  feasiblePolygon: Array<{ x: number; y: number }>;
  optimum: Optimum | null;
  bounds: AxisBounds;
  isReady: boolean;
  isFeasible: boolean;
  hasRecessionDirection: boolean;
  objectiveUnbounded: boolean;
}

const EPSILON = 1e-8;
const GREEK_LETTERS = "αβγδεζηθικλμνξοπρστυφχψω";
const GREEK_LATEX: Record<string, string> = {
  α: "\\alpha",
  β: "\\beta",
  γ: "\\gamma",
  δ: "\\delta",
  ε: "\\epsilon",
  ζ: "\\zeta",
  η: "\\eta",
  θ: "\\theta",
  ι: "\\iota",
  κ: "\\kappa",
  λ: "\\lambda",
  μ: "\\mu",
  ν: "\\nu",
  ξ: "\\xi",
  ο: "o",
  π: "\\pi",
  ρ: "\\rho",
  σ: "\\sigma",
  τ: "\\tau",
  υ: "\\upsilon",
  φ: "\\phi",
  χ: "\\chi",
  ψ: "\\psi",
  ω: "\\omega",
};

const ZERO: Rational = { numerator: 0n, denominator: 1n };
const ONE: Rational = { numerator: 1n, denominator: 1n };

function errorCopy(locale: Locale) {
  if (locale === "en") {
    return {
      comparator: "Use ≤ or ≥ to separate the two sides.",
      equality: "Constraints must use ≤ or ≥, not =.",
      unsupported: "Only lowercase Latin or Greek letters, constants, fractions, decimals, + and − are supported.",
      noVariable: "A constraint must contain at least one decision variable.",
      objective: "Objective-function format not recognised; for example, P = 3x + 2y.",
      constraint: (index: number, message: string) => `Constraint ${index}: ${message}`,
      noConstraints: "Enter at least one constraint.",
      tooManyVariables: "This graphing tool currently supports two decision variables.",
      tooFewVariables: "Use two decision variables in the objective function and constraints.",
    };
  }
  return {
    comparator: "請以 ≤ 或 ≥ 連接左右兩邊",
    equality: "限制條件請使用 ≤ 或 ≥，不是 =",
    unsupported: "只支援兩個英文字母／小寫希臘字母、常數、分數、小數、+、−",
    noVariable: "限制條件必須包含至少一個決策變數",
    objective: "目標函數格式未能識別，例如 P = 3x + 2y",
    constraint: (index: number, message: string) => `限制 ${index}：${message}`,
    noConstraints: "請至少輸入一項限制條件",
    tooManyVariables: "此圖像工具目前支援兩個決策變數",
    tooFewVariables: "請在目標函數及限制中使用兩個決策變數",
  };
}

function absBigInt(value: bigint) {
  return value < 0n ? -value : value;
}

function gcd(first: bigint, second: bigint): bigint {
  let a = absBigInt(first);
  let b = absBigInt(second);
  while (b !== 0n) {
    const next = a % b;
    a = b;
    b = next;
  }
  return a || 1n;
}

export function rational(numerator: bigint, denominator = 1n): Rational {
  if (denominator === 0n) throw new Error("Zero denominator");
  const sign = denominator < 0n ? -1n : 1n;
  const divisor = gcd(numerator, denominator);
  return {
    numerator: (numerator / divisor) * sign,
    denominator: absBigInt(denominator / divisor),
  };
}

export function addRational(first: Rational, second: Rational) {
  return rational(
    first.numerator * second.denominator + second.numerator * first.denominator,
    first.denominator * second.denominator,
  );
}

export function subtractRational(first: Rational, second: Rational) {
  return rational(
    first.numerator * second.denominator - second.numerator * first.denominator,
    first.denominator * second.denominator,
  );
}

export function multiplyRational(first: Rational, second: Rational) {
  return rational(first.numerator * second.numerator, first.denominator * second.denominator);
}

export function divideRational(first: Rational, second: Rational) {
  return rational(first.numerator * second.denominator, first.denominator * second.numerator);
}

export function negateRational(value: Rational) {
  return rational(-value.numerator, value.denominator);
}

export function compareRational(first: Rational, second: Rational) {
  const difference = first.numerator * second.denominator - second.numerator * first.denominator;
  return difference === 0n ? 0 : difference > 0n ? 1 : -1;
}

export function equalRational(first: Rational | undefined, second: Rational | undefined) {
  return Boolean(first && second && first.numerator === second.numerator && first.denominator === second.denominator);
}

export function rationalToNumber(value: Rational) {
  return Number(value.numerator) / Number(value.denominator);
}

function parseDecimal(text: string): Rational | null {
  const match = text.match(/^([+-]?)(\d*)(?:\.(\d+))?$/);
  if (!match) return null;
  const [, sign, integerPart, decimalPart = ""] = match;
  if (!integerPart && !decimalPart) return null;
  const digits = `${integerPart || "0"}${decimalPart}`.replace(/^0+(?=\d)/, "") || "0";
  const denominator = 10n ** BigInt(decimalPart.length);
  return rational((sign === "-" ? -1n : 1n) * BigInt(digits), denominator);
}

export function parseRational(text: string): Rational | null {
  const pieces = text.split("/");
  if (pieces.length > 2) return null;
  const numerator = parseDecimal(pieces[0]);
  if (!numerator) return null;
  if (pieces.length === 1) return numerator;
  const denominator = parseDecimal(pieces[1]);
  if (!denominator || denominator.numerator === 0n) return null;
  return divideRational(numerator, denominator);
}

export function formatRational(value: Rational) {
  if (value.denominator === 1n) return value.numerator.toString();
  return `${value.numerator.toString()}/${value.denominator.toString()}`;
}

export function latexRational(value: Rational) {
  if (value.denominator === 1n) return value.numerator.toString();
  const numerator = absBigInt(value.numerator).toString();
  const fraction = `\\frac{${numerator}}{${value.denominator.toString()}}`;
  return value.numerator < 0n ? `-${fraction}` : fraction;
}

export function formatExactNumber(value: number) {
  if (Math.abs(value) < EPSILON) return "0";
  const rounded = Number(value.toFixed(9));
  const parsed = parseRational(String(rounded));
  return parsed ? formatRational(parsed) : String(rounded);
}

export function variableLatex(variable: string) {
  return GREEK_LATEX[variable] ?? variable;
}

export function pointText(point: Point) {
  return `(${formatRational(point.exactX)}, ${formatRational(point.exactY)})`;
}

export function pointLatex(point: Point) {
  return `\\left(${latexRational(point.exactX)},\\,${latexRational(point.exactY)}\\right)`;
}

const numberPattern = "(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:/(?:\\d+(?:\\.\\d+)?|\\.\\d+))?";
const variablePattern = `[a-z${GREEK_LETTERS}]`;
const variableTermPattern = new RegExp(`^([+-]?)(?:(${numberPattern}))?(${variablePattern})$`, "u");
const constantPattern = new RegExp(`^[+-]?${numberPattern}$`, "u");

function normalise(input: string) {
  let value = input
    .replace(/−/g, "-")
    .replace(/×/g, "*")
    .replace(/\s+/g, "")
    .replace(/,/g, ".")
    .toLowerCase();
  Object.entries(GREEK_LATEX).forEach(([symbol, latex]) => {
    value = value.replaceAll(latex, symbol);
  });
  return value;
}

function uniqueVariables(variables: string[]) {
  return variables.filter((variable, index) => variables.indexOf(variable) === index);
}

function coefficientOf(coefficients: Record<string, Rational>, variable: string) {
  return coefficients[variable] ?? ZERO;
}

function withoutZeroCoefficients(coefficients: Record<string, Rational>) {
  return Object.fromEntries(
    Object.entries(coefficients).filter(([, coefficient]) => coefficient.numerator !== 0n),
  ) as Record<string, Rational>;
}

export function parseLinearSide(input: string): LinearExpression | null {
  const raw = normalise(input).replace(/\*/g, "");
  if (!raw || /[()]/.test(raw)) return null;

  const expression = raw.replace(/-/g, "+-").replace(/^\+/, "");
  const terms = expression.split("+");
  if (!terms.length || terms.some(term => !term)) return null;

  const coefficients: Record<string, Rational> = {};
  const variables: string[] = [];
  let constant = ZERO;

  for (const term of terms) {
    const variableMatch = term.match(variableTermPattern);
    if (variableMatch) {
      const [, sign, coefficientText, variable] = variableMatch;
      const magnitude = coefficientText ? parseRational(coefficientText) : ONE;
      if (!magnitude) return null;
      const coefficient = sign === "-" ? negateRational(magnitude) : magnitude;
      coefficients[variable] = addRational(coefficientOf(coefficients, variable), coefficient);
      variables.push(variable);
      continue;
    }

    if (constantPattern.test(term)) {
      const value = parseRational(term);
      if (!value) return null;
      constant = addRational(constant, value);
      continue;
    }

    return null;
  }

  return { coefficients: withoutZeroCoefficients(coefficients), constant, variables: uniqueVariables(variables) };
}

export function parseConstraint(input: string, locale: Locale = "zh-HK"): ParsedConstraint | { error: string } {
  const messages = errorCopy(locale);
  const raw = input.trim();
  const comparatorMatch = raw.match(/(<=|>=|≤|≥|=)/);
  if (!comparatorMatch || comparatorMatch.index === undefined) {
    return { error: messages.comparator };
  }

  const sign = comparatorMatch[0];
  if (sign === "=") return { error: messages.equality };

  const left = raw.slice(0, comparatorMatch.index);
  const right = raw.slice(comparatorMatch.index + sign.length);
  const leftExpression = parseLinearSide(left);
  const rightExpression = parseLinearSide(right);
  if (!leftExpression || !rightExpression) {
    return { error: messages.unsupported };
  }

  const variables = uniqueVariables([...leftExpression.variables, ...rightExpression.variables]);
  const coefficients = Object.fromEntries(
    variables.map(variable => [
      variable,
      subtractRational(coefficientOf(leftExpression.coefficients, variable), coefficientOf(rightExpression.coefficients, variable)),
    ]),
  ) as Record<string, Rational>;
  const cleanedCoefficients = withoutZeroCoefficients(coefficients);
  if (!Object.keys(cleanedCoefficients).length) {
    return { error: messages.noVariable };
  }

  return {
    raw,
    coefficients: cleanedCoefficients,
    rhs: subtractRational(rightExpression.constant, leftExpression.constant),
    comparator: sign === ">=" || sign === "≥" ? ">=" : "<=",
    variables,
  };
}

export function parseObjective(input: string) {
  const withoutName = input.includes("=") ? input.slice(input.indexOf("=") + 1) : input;
  return parseLinearSide(withoutName);
}

export function objectiveLabel(input: string) {
  const match = normalise(input).match(new RegExp(`^(${variablePattern})\\s*=`, "u"));
  return match ? match[1].toUpperCase() : "P";
}

function canonical(constraint: ParsedConstraint) {
  if (constraint.comparator === "<=") return { coefficients: constraint.coefficients, rhs: constraint.rhs };
  return {
    coefficients: Object.fromEntries(
      Object.entries(constraint.coefficients).map(([variable, coefficient]) => [variable, negateRational(coefficient)]),
    ) as Record<string, Rational>,
    rhs: negateRational(constraint.rhs),
  };
}

export function constraintNumbers(constraint: ParsedConstraint, variables: [string, string]) {
  const item = canonical(constraint);
  return {
    a: rationalToNumber(coefficientOf(item.coefficients, variables[0])),
    b: rationalToNumber(coefficientOf(item.coefficients, variables[1])),
    rhs: rationalToNumber(item.rhs),
  };
}

function makePoint(exactX: Rational, exactY: Rational): Point {
  return { x: rationalToNumber(exactX), y: rationalToNumber(exactY), exactX, exactY };
}

function satisfies(point: Point, constraint: ParsedConstraint, variables: [string, string]) {
  const item = canonical(constraint);
  const left = addRational(
    multiplyRational(coefficientOf(item.coefficients, variables[0]), point.exactX),
    multiplyRational(coefficientOf(item.coefficients, variables[1]), point.exactY),
  );
  return compareRational(left, item.rhs) <= 0;
}

function intersect(first: ParsedConstraint, second: ParsedConstraint, variables: [string, string]): Point | null {
  const a = canonical(first);
  const b = canonical(second);
  const a1 = coefficientOf(a.coefficients, variables[0]);
  const b1 = coefficientOf(a.coefficients, variables[1]);
  const a2 = coefficientOf(b.coefficients, variables[0]);
  const b2 = coefficientOf(b.coefficients, variables[1]);
  const determinant = subtractRational(multiplyRational(a1, b2), multiplyRational(a2, b1));
  if (determinant.numerator === 0n) return null;

  const x = divideRational(
    subtractRational(multiplyRational(a.rhs, b2), multiplyRational(b.rhs, b1)),
    determinant,
  );
  const y = divideRational(
    subtractRational(multiplyRational(a1, b.rhs), multiplyRational(a2, a.rhs)),
    determinant,
  );
  return makePoint(x, y);
}

function uniquePoints(points: Point[]) {
  return points.filter(
    (point, index) =>
      points.findIndex(candidate => equalRational(candidate.exactX, point.exactX) && equalRational(candidate.exactY, point.exactY)) === index,
  );
}

function orderPolygon<T extends { x: number; y: number }>(points: T[]) {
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

function clipPolygon(
  polygon: Array<{ x: number; y: number }>,
  constraint: ParsedConstraint,
  variables: [string, string],
) {
  const item = constraintNumbers(constraint, variables);
  const next: Array<{ x: number; y: number }> = [];
  const value = (point: { x: number; y: number }) => item.a * point.x + item.b * point.y - item.rhs;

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

  return next.filter(
    (point, index) =>
      next.findIndex(candidate => Math.abs(candidate.x - point.x) < 1e-7 && Math.abs(candidate.y - point.y) < 1e-7) === index,
  );
}

function hasExplicitNonNegative(constraints: ParsedConstraint[], variable: string, variables: [string, string]) {
  return constraints.some(constraint => {
    const item = canonical(constraint);
    const own = coefficientOf(item.coefficients, variable);
    const otherVariable = variables[0] === variable ? variables[1] : variables[0];
    return own.numerator < 0n && coefficientOf(item.coefficients, otherVariable).numerator === 0n && item.rhs.numerator === 0n;
  });
}

function estimateBounds(constraints: ParsedConstraint[], variables: [string, string]) {
  const xValues = [0];
  const yValues = [0];
  const numeric = constraints.map(constraint => constraintNumbers(constraint, variables));

  numeric.forEach(item => {
    if (Math.abs(item.a) > EPSILON) xValues.push(item.rhs / item.a);
    if (Math.abs(item.b) > EPSILON) yValues.push(item.rhs / item.b);
  });

  constraints.forEach((constraint, index) => {
    constraints.slice(index + 1).forEach(next => {
      const point = intersect(constraint, next, variables);
      if (point && Number.isFinite(point.x) && Number.isFinite(point.y)) {
        xValues.push(point.x);
        yValues.push(point.y);
      }
    });
  });

  const finiteX = xValues.filter(Number.isFinite);
  const finiteY = yValues.filter(Number.isFinite);
  const rawMinX = Math.min(...finiteX);
  const rawMaxX = Math.max(...finiteX);
  const rawMinY = Math.min(...finiteY);
  const rawMaxY = Math.max(...finiteY);
  const rawSpan = Math.max(rawMaxX - rawMinX, rawMaxY - rawMinY, 4);
  const span = rawSpan * 1.35;
  const centerX = (rawMinX + rawMaxX) / 2;
  const centerY = (rawMinY + rawMaxY) / 2;
  let minX = centerX - span / 2;
  let maxX = centerX + span / 2;
  let minY = centerY - span / 2;
  let maxY = centerY + span / 2;

  if (hasExplicitNonNegative(constraints, variables[0], variables)) {
    minX = 0;
    maxX = Math.max(maxX, span);
  }
  if (hasExplicitNonNegative(constraints, variables[1], variables)) {
    minY = 0;
    maxY = Math.max(maxY, span);
  }

  return { minX, maxX, minY, maxY, span: Math.max(maxX - minX, maxY - minY) };
}

interface ExactDirection {
  x: Rational;
  y: Rational;
}

function directionValue(coefficients: Record<string, Rational>, direction: ExactDirection, variables: [string, string]) {
  return addRational(
    multiplyRational(coefficientOf(coefficients, variables[0]), direction.x),
    multiplyRational(coefficientOf(coefficients, variables[1]), direction.y),
  );
}

function findRecessionDirections(constraints: ParsedConstraint[], variables: [string, string]) {
  const candidates: ExactDirection[] = [
    { x: ONE, y: ZERO },
    { x: negateRational(ONE), y: ZERO },
    { x: ZERO, y: ONE },
    { x: ZERO, y: negateRational(ONE) },
  ];
  constraints.forEach(constraint => {
    const item = canonical(constraint);
    const a = coefficientOf(item.coefficients, variables[0]);
    const b = coefficientOf(item.coefficients, variables[1]);
    candidates.push(
      { x: negateRational(b), y: a },
      { x: b, y: negateRational(a) },
    );
  });

  return candidates.filter(direction =>
    (direction.x.numerator !== 0n || direction.y.numerator !== 0n) &&
    constraints.every(constraint => {
      const item = canonical(constraint);
      return compareRational(directionValue(item.coefficients, direction, variables), ZERO) <= 0;
    }),
  );
}

export function evaluateExpression(expression: LinearExpression, point: Point, variables: [string, string]) {
  return addRational(
    addRational(
      expression.constant,
      multiplyRational(coefficientOf(expression.coefficients, variables[0]), point.exactX),
    ),
    multiplyRational(coefficientOf(expression.coefficients, variables[1]), point.exactY),
  );
}

export function solveLinearProgram(
  objectiveInput: string,
  optimisation: Optimisation,
  constraintInputs: string[],
  locale: Locale = "zh-HK",
): SolveResult {
  const messages = errorCopy(locale);
  const objective = parseObjective(objectiveInput);
  const errors: string[] = [];
  if (!objective) errors.push(messages.objective);

  const constraints: ParsedConstraint[] = [];
  constraintInputs
    .map(input => input.trim())
    .filter(Boolean)
    .forEach((input, index) => {
      const parsed = parseConstraint(input, locale);
      if ("error" in parsed) errors.push(messages.constraint(index + 1, parsed.error));
      else constraints.push(parsed);
    });
  if (!constraints.length) errors.push(messages.noConstraints);

  const foundVariables = uniqueVariables([
    ...(objective?.variables ?? []),
    ...constraints.flatMap(constraint => constraint.variables),
  ]);
  if (foundVariables.length !== 2) {
    errors.push(foundVariables.length > 2 ? messages.tooManyVariables : messages.tooFewVariables);
  }
  const variables: [string, string] = [foundVariables[0] ?? "x", foundVariables[1] ?? "y"];
  const bounds = estimateBounds(constraints, variables);

  if (errors.length || !objective) {
    return {
      objective,
      constraints,
      variables,
      errors,
      vertices: [],
      feasiblePolygon: [],
      optimum: null,
      bounds,
      isReady: false,
      isFeasible: false,
      hasRecessionDirection: false,
      objectiveUnbounded: false,
    };
  }

  const boundaryIntersections = uniquePoints(
    constraints.flatMap((constraint, index) =>
      constraints.slice(index + 1).flatMap(next => {
        const point = intersect(constraint, next, variables);
        return point ? [point] : [];
      }),
    ),
  );
  const vertices = orderPolygon(boundaryIntersections.filter(point => constraints.every(item => satisfies(point, item, variables))));

  const interceptCandidates = constraints.flatMap(constraint => {
    const item = canonical(constraint);
    const a = coefficientOf(item.coefficients, variables[0]);
    const b = coefficientOf(item.coefficients, variables[1]);
    const candidates: Point[] = [];
    if (a.numerator !== 0n) candidates.push(makePoint(divideRational(item.rhs, a), ZERO));
    if (b.numerator !== 0n) candidates.push(makePoint(ZERO, divideRational(item.rhs, b)));
    return candidates;
  });
  const feasibleCandidates = uniquePoints([makePoint(ZERO, ZERO), ...boundaryIntersections, ...interceptCandidates]).filter(point =>
    constraints.every(constraint => satisfies(point, constraint, variables)),
  );

  let feasiblePolygon: Array<{ x: number; y: number }> = [
    { x: bounds.minX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.maxY },
    { x: bounds.minX, y: bounds.maxY },
  ];
  constraints.forEach(constraint => {
    feasiblePolygon = clipPolygon(feasiblePolygon, constraint, variables);
  });
  feasiblePolygon = orderPolygon(feasiblePolygon);
  const isFeasible = feasibleCandidates.length > 0;

  if (!isFeasible) {
    return {
      objective,
      constraints,
      variables,
      errors,
      vertices,
      feasiblePolygon: [],
      optimum: null,
      bounds,
      isReady: true,
      isFeasible: false,
      hasRecessionDirection: false,
      objectiveUnbounded: false,
    };
  }

  const recessionDirections = findRecessionDirections(constraints, variables);
  const hasRecessionDirection = recessionDirections.length > 0;
  const objectiveChange = (direction: ExactDirection) => directionValue(objective.coefficients, direction, variables);
  const objectiveUnbounded = recessionDirections.some(direction =>
    optimisation === "max"
      ? compareRational(objectiveChange(direction), ZERO) > 0
      : compareRational(objectiveChange(direction), ZERO) < 0,
  );

  let optimum: Optimum | null = null;
  if (!objectiveUnbounded) {
    const evaluationPoints = vertices.length ? vertices : feasibleCandidates;
    const values = evaluationPoints.map(point => ({ point, value: evaluateExpression(objective, point, variables) }));
    if (values.length) {
      const best = values.reduce((current, next) =>
        (optimisation === "max" ? compareRational(next.value, current.value) > 0 : compareRational(next.value, current.value) < 0)
          ? next
          : current,
      );
      const optimalPoints = values.filter(item => equalRational(item.value, best.value)).map(item => item.point);
      const multiple = optimalPoints.length > 1 || recessionDirections.some(direction => compareRational(objectiveChange(direction), ZERO) === 0);
      optimum = { point: optimalPoints[0], value: best.value, optimalPoints, multiple };
    }
  }

  return {
    objective,
    constraints,
    variables,
    errors,
    vertices,
    feasiblePolygon,
    optimum,
    bounds,
    isReady: true,
    isFeasible,
    hasRecessionDirection,
    objectiveUnbounded,
  };
}

export function latexForExpression(expression: LinearExpression | null) {
  if (!expression) return "\\text{—}";
  const terms = [
    ...expression.variables.map(variable => ({ coefficient: coefficientOf(expression.coefficients, variable), variable })),
    { coefficient: expression.constant, variable: undefined },
  ].filter(term => term.coefficient.numerator !== 0n);

  if (!terms.length) return "0";
  return terms
    .map((term, index) => {
      const negative = term.coefficient.numerator < 0n;
      const absolute = negative ? negateRational(term.coefficient) : term.coefficient;
      const coefficient = term.variable && equalRational(absolute, ONE) ? "" : latexRational(absolute);
      const body = `${coefficient}${term.variable ? variableLatex(term.variable) : ""}`;
      if (index === 0) return negative ? `-${body}` : body;
      return negative ? ` - ${body}` : ` + ${body}`;
    })
    .join("");
}

export function latexForInput(input: string) {
  let latex = input
    .trim()
    .replace(/−/g, "-")
    .replace(/×/g, "\\times ")
    .replace(/<=|≤/g, "\\le ")
    .replace(/>=|≥/g, "\\ge ")
    .replace(/\*/g, "\\cdot ")
    .replace(/(-?\d+)\/(\d+)/g, "\\frac{$1}{$2}")
    .replace(/\s+/g, " ");
  Object.entries(GREEK_LATEX).forEach(([symbol, greekLatex]) => {
    latex = latex.replaceAll(symbol, greekLatex);
  });
  return latex;
}
