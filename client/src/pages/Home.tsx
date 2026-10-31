import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Crosshair,
  FlaskConical,
  Languages,
  Lightbulb,
  Maximize2,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
  TimerReset,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import CoordinateGraph from "@/components/CoordinateGraph";
import MathExpression from "@/components/MathExpression";
import { getCopy } from "@/lib/copy";
import {
  equalRational,
  evaluateExpression,
  formatRational,
  latexForExpression,
  latexForInput,
  latexRational,
  objectiveLabel,
  parseConstraint,
  parseObjective,
  pointLatex,
  rationalToNumber,
  solveLinearProgram,
  type Optimisation,
  variableLatex,
} from "@/lib/linear-programming";
import type { Locale } from "@/lib/locale";

type Mode = "explore" | "guide" | "challenge";
type InputTarget = { kind: "objective" } | { kind: "constraint"; index: number };
type WorkspacePreset = {
  objective: string;
  constraints: string[];
  optimisation: Optimisation;
};

const classicPreset = {
  objective: "P = 3x + 2y",
  constraints: ["x + y ≤ 8", "2x + y ≤ 12", "x ≥ 0", "y ≥ 0"],
  optimisation: "max" as Optimisation,
};

const presets = [
  {
    objective: "P = 3x + 2y",
    constraints: ["x + y ≤ 8", "2x + y ≤ 12", "x ≥ 0", "y ≥ 0"],
    optimisation: "max" as Optimisation,
  },
  {
    objective: "C = 4x + 3y",
    constraints: ["x + y ≥ 6", "x + 2y ≥ 10", "x ≤ 8", "y ≤ 8", "x ≥ 0", "y ≥ 0"],
    optimisation: "min" as Optimisation,
  },
  {
    objective: "R = 4x + 3y",
    constraints: ["x + y ≤ 7", "2x + y ≤ 10", "x ≥ 0", "y ≥ 0"],
    optimisation: "max" as Optimisation,
  },
];

const formulaKeys = ["x", "y", "α", "β", "+", "−", "≤", "≥"];

function initialLocale(): Locale {
  if (typeof window === "undefined") return "zh-HK";
  const requested = new URLSearchParams(window.location.search).get("lang");
  if (requested === "en") return "en";
  try {
    return window.localStorage.getItem("linspace-locale") === "en" ? "en" : "zh-HK";
  } catch {
    return "zh-HK";
  }
}

function normaliseForCheck(value: string) {
  return value.replace(/\s+/g, "").replace(/−/g, "-").replace(/≤/g, "<=").replace(/≥/g, ">=").toLowerCase();
}

function tokenAriaLabel(token: string, locale: Locale) {
  const labels: Record<string, [string, string]> = {
    x: ["插入 x", "Insert x"],
    y: ["插入 y", "Insert y"],
    α: ["插入 α", "Insert α"],
    β: ["插入 β", "Insert β"],
    "+": ["插入加號", "Insert plus"],
    "−": ["插入減號", "Insert minus"],
    "≤": ["插入小於或等於", "Insert less than or equal to"],
    "≥": ["插入大於或等於", "Insert greater than or equal to"],
  };
  return labels[token][locale === "en" ? 1 : 0];
}

function modeCopy(mode: Mode, locale: Locale) {
  return getCopy(locale).hero[mode];
}

function ModeNavigation({ mode, onChange, locale }: { mode: Mode; onChange: (mode: Mode) => void; locale: Locale }) {
  const copy = getCopy(locale).mode;
  const items: Array<{ key: Mode; label: string; caption: string; icon: typeof FlaskConical }> = [
    { key: "explore", label: copy.explore.label, caption: copy.explore.caption, icon: FlaskConical },
    { key: "guide", label: copy.guide.label, caption: copy.guide.caption, icon: BookOpen },
    { key: "challenge", label: copy.challenge.label, caption: copy.challenge.caption, icon: Target },
  ];

  return (
    <nav className="mode-tabs" aria-label={copy.aria}>
      {items.map(item => {
        const Icon = item.icon;
        return (
          <button
            key={item.key}
            className={`mode-tab ${mode === item.key ? "is-active" : ""}`}
            aria-pressed={mode === item.key}
            onClick={() => onChange(item.key)}
          >
            <span className="mode-tab-icon"><Icon size={16} /></span>
            <span><strong>{item.label}</strong><small>{item.caption}</small></span>
          </button>
        );
      })}
    </nav>
  );
}

function GuidedPractice({ onLoad, locale }: { onLoad: () => void; locale: Locale }) {
  const [answers, setAnswers] = useState({
    objective: "",
    inequalities: "",
    vertices: "",
    conclusion: "",
  });
  const [checked, setChecked] = useState(false);
  const copy = getCopy(locale).guide;

  const checks = useMemo(() => {
    const objective = parseObjective(answers.objective);
    const targetOk = Boolean(
      objective &&
      rationalToNumber(objective.coefficients.x ?? { numerator: 0n, denominator: 1n }) === 5 &&
      rationalToNumber(objective.coefficients.y ?? { numerator: 0n, denominator: 1n }) === 3,
    );
    const submittedConstraints = answers.inequalities
      .split(/[;\n]/)
      .map(value => value.trim())
      .filter(Boolean)
      .map(value => parseConstraint(value, locale))
      .filter(item => !("error" in item));
    const hasConstraint = (x: number, y: number, rhs: number, comparator: "<=" | ">=") => submittedConstraints.some(item =>
      !("error" in item) &&
      rationalToNumber(item.coefficients.x ?? { numerator: 0n, denominator: 1n }) === x &&
      rationalToNumber(item.coefficients.y ?? { numerator: 0n, denominator: 1n }) === y &&
      rationalToNumber(item.rhs) === rhs &&
      item.comparator === comparator,
    );
    const constraintOk = hasConstraint(1, 1, 8, "<=") && hasConstraint(2, 1, 12, "<=") && hasConstraint(1, 0, 0, ">=") && hasConstraint(0, 1, 0, ">=");
    const vertexOk = ["(0,0)", "(6,0)", "(4,4)", "(0,8)"].every(point => normaliseForCheck(answers.vertices).includes(point));
    const conclusionText = normaliseForCheck(answers.conclusion);
    const conclusionOk = /32/.test(conclusionText) && /\(?4,4\)?/.test(conclusionText);
    return [targetOk, constraintOk, vertexOk, conclusionOk];
  }, [answers, locale]);

  const complete = checks.filter(Boolean).length;

  const field = (
    key: keyof typeof answers,
    index: number,
  ) => {
    const definition = copy.fields[index];
    return (
      <label className={`practice-field ${checked ? (checks[index] ? "is-correct" : "is-review") : ""}`}>
        <span className="practice-label"><b>{index + 1}</b>{definition.label}</span>
        <input
          value={answers[key]}
          onChange={event => setAnswers(current => ({ ...current, [key]: event.target.value }))}
          placeholder={definition.placeholder}
        />
        <small>{checked && !checks[index] ? `${copy.hintPrefix}${definition.hint}` : definition.hint}</small>
        {checked && <span className="field-status">{checks[index] ? <><Check size={14} /> {copy.correct}</> : <><AlertCircle size={14} /> {copy.tryAgain}</>}</span>}
      </label>
    );
  };

  return (
    <section className="practice-card elevated-card">
      <div className="section-lead compact-lead">
        <div>
          <p className="eyebrow">{copy.kicker}</p>
          <h2>{copy.title}</h2>
          <p>{copy.description}</p>
        </div>
        <button className="secondary-button" onClick={onLoad}><Crosshair size={16} /> {copy.load}</button>
      </div>
      <div className="practice-grid">
        {field("objective", 0)}
        {field("inequalities", 1)}
        {field("vertices", 2)}
        {field("conclusion", 3)}
      </div>
      <div className="practice-footer">
        <div className="progress-note"><span style={{ width: `${complete * 25}%` }} /> {copy.progress(complete)}</div>
        <button className="primary-button" onClick={() => setChecked(true)}><CheckCircle2 size={17} /> {copy.check}</button>
      </div>
      {checked && (
        <div className="model-solution">
          <span className="solution-check"><Sparkles size={16} /> {copy.modelSolution}</span>
          <p>
            {copy.solutionBefore} <MathExpression latex="x" />{locale === "zh-HK" ? "、" : " and "}<MathExpression latex="y" /> {copy.solutionMiddle} <MathExpression latex="P=5x+3y" /> {copy.solutionAfter} <MathExpression latex="x+y\le8,\ 2x+y\le12,\ x\ge0,\ y\ge0" />{copy.solutionTail} <MathExpression latex="(0,0),(6,0),(4,4),(0,8)" />{locale === "zh-HK" ? "，" : ". "}<MathExpression latex="P(4,4)=32" />{locale === "zh-HK" ? " 最大" : " is the largest value"}{copy.solutionEnd}
          </p>
        </div>
      )}
    </section>
  );
}

function ChallengePanel({ onLoad, locale }: { onLoad: () => void; locale: Locale }) {
  const [seconds, setSeconds] = useState(300);
  const [running, setRunning] = useState(false);
  const [formulaChoice, setFormulaChoice] = useState("");
  const [answerChoice, setAnswerChoice] = useState("");
  const [marked, setMarked] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const copy = getCopy(locale).challenge;

  useEffect(() => {
    if (seconds === 0 && running) {
      setRunning(false);
      setMarked(true);
      return;
    }
    if (!running || seconds === 0) return;
    const timer = window.setInterval(() => setSeconds(current => Math.max(0, current - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [running, seconds]);

  const reset = () => {
    setSeconds(300);
    setRunning(false);
    setFormulaChoice("");
    setAnswerChoice("");
    setMarked(false);
    setShowSolution(false);
  };
  const score = (formulaChoice === "a" ? 3 : 0) + (answerChoice === "b" ? 3 : 0);
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const choicesLocked = !running || marked || seconds === 0;

  return (
    <section className="challenge-card elevated-card">
      <div className="challenge-title-row">
        <div>
          <p className="eyebrow">{copy.kicker}</p>
          <h2>{copy.title}</h2>
        </div>
        <div className={`timer-chip ${seconds < 60 ? "is-urgent" : ""}`} role="timer" aria-label={locale === "zh-HK" ? `剩餘時間：${time}` : `Time remaining: ${time}`}><Clock3 size={16} /> {time}</div>
      </div>
      <p className="challenge-prompt">{copy.promptBefore} <em>x</em>{locale === "zh-HK" ? "、" : " and "}<em>y</em>{copy.promptMiddle} <MathExpression latex="R=4x+3y" />{copy.promptEnd}</p>
      {!running && !marked && (
        <button className="primary-button start-button" onClick={() => setRunning(true)}><Play size={16} /> {copy.start}</button>
      )}
      <div className="challenge-questions">
        <div className="challenge-question">
          <div className="question-number">01 <span>{copy.modelMarks}</span></div>
          <p>{copy.modelQuestion}</p>
          <div className="choice-row">
            <button className={`choice ${formulaChoice === "a" ? "is-selected" : ""}`} aria-pressed={formulaChoice === "a"} onClick={() => setFormulaChoice("a")} disabled={choicesLocked}>A. <MathExpression latex="x+y\le7,\ 2x+y\le10,\ x\ge0,\ y\ge0" /></button>
            <button className={`choice ${formulaChoice === "b" ? "is-selected" : ""}`} aria-pressed={formulaChoice === "b"} onClick={() => setFormulaChoice("b")} disabled={choicesLocked}>B. <MathExpression latex="x+y\le10,\ 2x+y\le7,\ x\ge0,\ y\ge0" /></button>
          </div>
        </div>
        <div className="challenge-question">
          <div className="question-number">02 <span>{copy.vertexMarks}</span></div>
          <p>{copy.vertexQuestion}</p>
          <div className="choice-row">
            <button className={`choice ${answerChoice === "a" ? "is-selected" : ""}`} aria-pressed={answerChoice === "a"} onClick={() => setAnswerChoice("a")} disabled={choicesLocked}>A. <MathExpression latex="(5,0),\ R=20" /></button>
            <button className={`choice ${answerChoice === "b" ? "is-selected" : ""}`} aria-pressed={answerChoice === "b"} onClick={() => setAnswerChoice("b")} disabled={choicesLocked}>B. <MathExpression latex="(3,4),\ R=24" /></button>
            <button className={`choice ${answerChoice === "c" ? "is-selected" : ""}`} aria-pressed={answerChoice === "c"} onClick={() => setAnswerChoice("c")} disabled={choicesLocked}>C. <MathExpression latex="(0,7),\ R=21" /></button>
          </div>
        </div>
      </div>
      <div className="challenge-footer">
        <button className="text-button" onClick={reset}><TimerReset size={16} /> {copy.reset}</button>
        <div className="challenge-actions">
          <button className="secondary-button" onClick={onLoad}><Crosshair size={16} /> {copy.verify}</button>
          <button className="primary-button" onClick={() => { setRunning(false); setMarked(true); }} disabled={!running || !formulaChoice || !answerChoice}>{copy.submit} <ArrowRight size={16} /></button>
        </div>
      </div>
      {marked && (
        <div className="challenge-result">
          <div><span className="result-score">{score}</span><span>/6</span><p>{score === 6 ? copy.perfect : copy.review}</p></div>
          <button className="text-button" aria-expanded={showSolution} aria-controls="challenge-model-solution" onClick={() => setShowSolution(current => !current)}>{showSolution ? copy.hideSolution : copy.showSolution} <ChevronRight size={16} /></button>
        </div>
      )}
      {showSolution && <p id="challenge-model-solution" className="challenge-solution">{copy.solutionBefore} <MathExpression latex="x\ge0,\ y\ge0" />{copy.solutionMiddle} <MathExpression latex="(0,0),(5,0),(3,4),(0,7)" />{copy.solutionAfter} <MathExpression latex="R=4x+3y" /> {copy.solutionEnd} <MathExpression latex="x=3,y=4" />{copy.solutionFinal}</p>}
    </section>
  );
}

export default function Home() {
  const [locale, setLocale] = useState<Locale>(initialLocale);
  const [mode, setMode] = useState<Mode>("explore");
  const [objective, setObjective] = useState(classicPreset.objective);
  const [optimisation, setOptimisation] = useState<Optimisation>(classicPreset.optimisation);
  const [constraints, setConstraints] = useState(classicPreset.constraints);
  const [activeTarget, setActiveTarget] = useState<InputTarget>({ kind: "objective" });
  const [activeStep, setActiveStep] = useState(0);
  const copy = getCopy(locale);
  const hero = modeCopy(mode, locale);
  const result = useMemo(
    () => solveLinearProgram(objective, optimisation, constraints, locale),
    [constraints, locale, objective, optimisation],
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem("linspace-locale", locale);
    } catch {
      // The current in-memory language choice still works when browser storage is unavailable.
    }
    document.documentElement.lang = locale === "zh-HK" ? "zh-Hant-HK" : "en";
    document.title = locale === "zh-HK" ? "線域 · DSE 線性規劃" : "Linear Lab · HKDSE Linear Programming";
    const url = new URL(window.location.href);
    if (locale === "en") url.searchParams.set("lang", "en");
    else url.searchParams.delete("lang");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
  }, [locale]);

  const objectiveName = objectiveLabel(objective);
  const objectiveLatex = `${objectiveName} = ${latexForExpression(result.objective)}`;
  const variablePairLatex = `${variableLatex(result.variables[0])},\\ ${variableLatex(result.variables[1])}`;
  const extremumLabel = optimisation === "max" ? copy.solution.maximum : copy.solution.minimum;
  const optimumLabel = !result.isReady
    ? copy.solution.incomplete
    : !result.isFeasible
      ? copy.solution.empty
      : result.objectiveUnbounded
        ? copy.solution.objectiveUnbounded
        : result.optimum
          ? extremumLabel
          : copy.solution.waitingInput;

  const loadPreset = (preset: WorkspacePreset) => {
    setObjective(preset.objective);
    setConstraints(preset.constraints);
    setOptimisation(preset.optimisation);
    setActiveStep(0);
    window.setTimeout(() => document.getElementById("workspace")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  };

  const resetWorkspace = () => loadPreset(classicPreset);

  const insertToken = (token: string) => {
    if (activeTarget.kind === "objective") {
      setObjective(current => `${current}${current && !current.endsWith(" ") ? " " : ""}${token}`);
      return;
    }
    setConstraints(current =>
      current.map((value, index) =>
        index === activeTarget.index ? `${value}${value && !value.endsWith(" ") ? " " : ""}${token}` : value,
      ),
    );
  };

  const updateConstraint = (index: number, value: string) =>
    setConstraints(current => current.map((item, itemIndex) => (itemIndex === index ? value : item)));

  const dseSteps = [
    { number: "01", title: copy.dse.define, text: copy.dse.defineText(result.variables[0], result.variables[1]), latex: variablePairLatex },
    { number: "02", title: copy.dse.inequalities, text: copy.dse.inequalitiesText(result.constraints.length || 0), latex: result.constraints.length ? result.constraints.map(item => latexForInput(item.raw)).join(",\\;") : `\\text{${copy.dse.addConstraints}}` },
    { number: "03", title: copy.dse.graph, text: copy.dse.graphText, latex: `a${variableLatex(result.variables[0])}+b${variableLatex(result.variables[1])}\\le c\\Rightarrow${locale === "zh-HK" ? "\\text{箭號指向 }" : "\\text{arrow toward }"}(-a,-b)` },
    { number: "04", title: copy.dse.vertices, text: copy.dse.verticesText(result.vertices.length), latex: result.vertices.length ? result.vertices.map((point, index) => `${String.fromCharCode(65 + index)}${pointLatex(point)}`).join(",\\;") : "\\text{—}" },
    { number: "05", title: copy.dse.compare, text: copy.dse.compareText, latex: objectiveLatex },
    { number: "06", title: copy.dse.conclude, text: result.optimum ? copy.dse.conclusionText(objectiveName, extremumLabel, formatRational(result.optimum.value)) : copy.dse.exceptionalConclusion, latex: result.optimum ? `${objectiveName}_{${optimisation === "max" ? "\\max" : "\\min"}}=${latexForExpression({ coefficients: {}, constant: result.optimum.value, variables: [] })}` : "\\text{—}" },
  ];

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label={copy.brand.home}>
          <span className="brand-mark"><i /><i /><i /></span>
          <span>{copy.brand.title}<small>{copy.brand.subtitle}</small></span>
        </a>
        <div className="syllabus-badge"><span /> {copy.header.syllabus}</div>
        <div className="topbar-actions">
          <div className="locale-switch" role="group" aria-label={copy.language.label}>
            <Languages size={14} aria-hidden="true" />
            <button className={locale === "zh-HK" ? "is-active" : ""} aria-pressed={locale === "zh-HK"} onClick={() => setLocale("zh-HK")}>{copy.language.zh}</button>
            <button className={locale === "en" ? "is-active" : ""} aria-pressed={locale === "en"} onClick={() => setLocale("en")}>{copy.language.en}</button>
          </div>
          <button className="reset-link" onClick={resetWorkspace}><RotateCcw size={15} /> {copy.header.reset}</button>
        </div>
      </header>

      <main id="top">
        <section className="hero-section">
          <div className="hero-copy">
            <p className="eyebrow">{hero.kicker}</p>
            <h1>{hero.title}</h1>
            <p>{hero.description}</p>
          </div>
          <div className="hero-orbit" aria-hidden="true">
            <span className="orbit-region" />
            <span className="orbit-line line-one" />
            <span className="orbit-line line-two" />
            <span className="orbit-point point-one" />
            <span className="orbit-point point-two" />
          </div>
        </section>

        <ModeNavigation mode={mode} onChange={setMode} locale={locale} />

        {mode === "guide" && <GuidedPractice locale={locale} onLoad={() => loadPreset({ ...classicPreset, objective: "P = 5x + 3y" })} />}
        {mode === "challenge" && <ChallengePanel locale={locale} onLoad={() => loadPreset(presets[2])} />}

        {mode === "explore" && (
          <section className="concept-strip" aria-label={copy.concepts.aria}>
            <article><span className="concept-number">01</span><h2>{copy.concepts.constraint.title}</h2><p>{copy.concepts.constraint.description}</p></article>
            <article><span className="concept-number">02</span><h2>{copy.concepts.feasible.title}</h2><p>{copy.concepts.feasible.before} <MathExpression latex="x,y\ge0" />.</p></article>
            <article><span className="concept-number">03</span><h2>{copy.concepts.vertex.title}</h2><p>{copy.concepts.vertex.description}</p></article>
          </section>
        )}

        <section id="workspace" className="workspace-section">
          <div className="workspace-title-row">
            <div>
              <p className="eyebrow">{copy.workspace.kicker}</p>
              <h2>{copy.workspace.title}</h2>
            </div>
            <div className="workspace-status" role="status" aria-live="polite"><span className="live-dot" /> {copy.workspace.live}</div>
          </div>
          <div className="workspace-grid">
            <section className="input-panel elevated-card">
              <div className="panel-heading">
                <div><p className="eyebrow">{copy.workspace.inputKicker}</p><h2>{copy.workspace.inputTitle}</h2></div>
                <span className="input-help">{copy.workspace.inputHelp}</span>
              </div>

              <div className="optimisation-switch" role="group" aria-label={copy.workspace.optimisationAria}>
                <button className={optimisation === "max" ? "is-active" : ""} aria-pressed={optimisation === "max"} onClick={() => setOptimisation("max")}><Maximize2 size={15} /> {copy.workspace.maximise}</button>
                <button className={optimisation === "min" ? "is-active" : ""} aria-pressed={optimisation === "min"} onClick={() => setOptimisation("min")}><Target size={15} /> {copy.workspace.minimise}</button>
              </div>

              <label className="formula-field objective-field">
                <span>{copy.workspace.objective} <small>{copy.workspace.objectiveExample}</small></span>
                <input value={objective} onFocus={() => setActiveTarget({ kind: "objective" })} onChange={event => setObjective(event.target.value)} aria-label={copy.workspace.objectiveAria} />
                <div className="latex-preview"><MathExpression latex={objectiveLatex} ariaLabel={copy.workspace.objectivePreviewAria} /></div>
              </label>

              <div className="constraint-header"><span>{copy.workspace.constraints}</span><small>{copy.workspace.constraintHelpBefore} <MathExpression latex="x\ge0,\ y\ge0" /></small></div>
              <div className="constraints-list">
                {constraints.map((constraint, index) => {
                  const parsed = constraint.trim() ? parseConstraint(constraint, locale) : null;
                  const invalid = parsed && "error" in parsed;
                  return (
                    <div className={`constraint-row ${invalid ? "has-error" : ""}`} key={`constraint-${index}`}>
                      <span className="constraint-index">{index + 1}</span>
                      <div>
                        <input
                          value={constraint}
                          onFocus={() => setActiveTarget({ kind: "constraint", index })}
                          onChange={event => updateConstraint(index, event.target.value)}
                          placeholder={copy.workspace.constraintPlaceholder}
                          aria-label={copy.workspace.constraintAria(index + 1)}
                        />
                        {constraint.trim() && !invalid && <div className="constraint-preview"><MathExpression latex={latexForInput(constraint)} /></div>}
                        {invalid && <small className="input-error"><AlertCircle size={12} /> {parsed.error}</small>}
                      </div>
                      <button className="delete-constraint" aria-label={copy.workspace.deleteConstraint(index + 1)} onClick={() => setConstraints(current => current.filter((_, itemIndex) => itemIndex !== index))} disabled={constraints.length === 1}><Trash2 size={14} /></button>
                    </div>
                  );
                })}
              </div>
              <button className="add-constraint" onClick={() => { setConstraints(current => [...current, ""]); setActiveTarget({ kind: "constraint", index: constraints.length }); }}><Plus size={15} /> {copy.workspace.addConstraint}</button>

              <div className="formula-pad" aria-label={copy.workspace.quickInput}>
                <span>{copy.workspace.quickInput}</span>
                <div>{formulaKeys.map(key => <button key={key} aria-label={tokenAriaLabel(key, locale)} onClick={() => insertToken(key)}>{key}</button>)}</div>
              </div>

              {result.errors.length > 0 && <div className="validation-note"><AlertCircle size={15} /><span>{result.errors[0]}</span></div>}
            </section>

            <CoordinateGraph result={result} locale={locale} />

            <aside className="solution-panel elevated-card">
              <div className="panel-heading">
                <div><p className="eyebrow">{copy.workspace.solveKicker}</p><h2>{copy.workspace.solveTitle}</h2></div>
                <span className={`answer-chip ${result.optimum ? "is-ready" : ""}`} role="status" aria-live="polite">{!result.isReady ? copy.solution.needsRevision : !result.isFeasible ? copy.solution.noFeasible : result.objectiveUnbounded ? copy.solution.unbounded : result.optimum ? copy.solution.solved : copy.solution.waiting}</span>
              </div>
              <div className="solution-summary">
                <span>{optimisation === "max" ? copy.solution.maximise : copy.solution.minimise}</span>
                <strong>{result.optimum ? <>{optimumLabel} <MathExpression latex={latexRational(result.optimum.value)} /></> : optimumLabel}</strong>
                {result.optimum && <p>{copy.solution.attainedAt} <b><MathExpression latex={pointLatex(result.optimum.point)} /></b>{copy.solution.attainedSuffix}{result.optimum.multiple ? copy.solution.multiple : ""}</p>}
              </div>

              {result.objectiveUnbounded && <div className="unbounded-note"><AlertCircle size={15} /> {copy.solution.unboundedNote(objectiveName, optimisation === "max" ? (locale === "zh-HK" ? "增加" : "increasing") : (locale === "zh-HK" ? "減少" : "decreasing"), extremumLabel)}</div>}
              {!result.isReady && <div className="unbounded-note"><AlertCircle size={15} /> {copy.solution.reviseNote}</div>}
              {result.isReady && !result.isFeasible && <div className="unbounded-note"><AlertCircle size={15} /> {copy.solution.infeasibleNote}</div>}
              {!result.objectiveUnbounded && result.hasRecessionDirection && result.optimum && <div className="unbounded-note"><AlertCircle size={15} /> {copy.solution.finiteOnUnbounded(extremumLabel)}</div>}

              <div className="vertex-table" aria-label={copy.solution.tableAria}>
                <div className="vertex-head"><span>{copy.solution.vertex}</span><span>{copy.solution.coordinate}</span><span><MathExpression latex={objectiveName} /></span></div>
                {result.vertices.length ? result.vertices.map((point, index) => {
                  const value = result.objective ? evaluateExpression(result.objective, point, result.variables) : null;
                  const selected = result.optimum?.optimalPoints.some(optimalPoint =>
                    equalRational(optimalPoint.exactX, point.exactX) && equalRational(optimalPoint.exactY, point.exactY),
                  );
                  return (
                    <div className={`vertex-row ${selected ? "is-best" : ""}`} key={`${point.exactX.numerator}/${point.exactX.denominator}-${point.exactY.numerator}/${point.exactY.denominator}`}>
                      <span>{String.fromCharCode(65 + index)}</span><span><MathExpression latex={pointLatex(point)} /></span><span>{value === null ? "—" : <MathExpression latex={latexForExpression({ coefficients: {}, constant: value, variables: [] })} />}</span>
                    </div>
                  );
                }) : <div className="empty-vertices">{copy.solution.emptyVertices}</div>}
              </div>
              <div className="solution-footnote"><Lightbulb size={15} /> {copy.solution.footnote}</div>
            </aside>
          </div>
        </section>

        <div className="learning-lower-grid">
          <section className="method-section">
            <div className="method-copy"><p className="eyebrow">{copy.dse.kicker}</p><h2>{copy.dse.title}</h2><p>{copy.dse.description}</p></div>
            <div className="method-steps">
              {dseSteps.map((step, index) => (
                <button key={step.number} className={`method-step ${activeStep === index ? "is-open" : ""}`} onClick={() => setActiveStep(index)}>
                  <span className="step-index">{step.number}</span>
                  <span className="step-copy"><strong>{step.title}</strong><small>{step.text}</small><MathExpression latex={step.latex} className="step-math" /></span>
                  <ChevronRight size={17} />
                </button>
              ))}
            </div>
          </section>

          <section className="preset-section">
            <div><p className="eyebrow">{copy.presets.kicker}</p><h2>{copy.presets.title}</h2></div>
            <div className="preset-row">
              {presets.map((preset, index) => (
                <button className="preset-card" key={preset.objective} onClick={() => loadPreset(preset)}>
                  <span><Sparkles size={15} /> {preset.optimisation === "max" ? copy.solution.maximise : copy.solution.minimise}</span>
                  <strong>{copy.presets.items[index].name}</strong>
                  <small>{copy.presets.items[index].subtitle}</small>
                  <ArrowRight size={16} />
                </button>
              ))}
            </div>
          </section>
        </div>
      </main>

      <footer className="site-footer">
        <div className="brand footer-brand"><span className="brand-mark"><i /><i /><i /></span><span>{copy.brand.title}<small>{copy.brand.subtitle}</small></span></div>
        <p>{copy.footer.text}</p>
        <a href="https://www.edb.gov.hk/attachment/en/curriculum-development/kla/ma/curr/CA_2017_e.pdf" target="_blank" rel="noreferrer">{copy.footer.link} <ArrowRight size={14} /></a>
      </footer>
    </div>
  );
}
