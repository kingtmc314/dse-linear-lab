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
    name: "兩種產品",
    subtitle: "資源限制與最大利潤",
    objective: "P = 3x + 2y",
    constraints: ["x + y ≤ 8", "2x + y ≤ 12", "x ≥ 0", "y ≥ 0"],
    optimisation: "max" as Optimisation,
  },
  {
    name: "成本下限",
    subtitle: "最少成本組合",
    objective: "C = 4x + 3y",
    constraints: ["x + y ≥ 6", "x + 2y ≥ 10", "x ≤ 8", "y ≤ 8", "x ≥ 0", "y ≥ 0"],
    optimisation: "min" as Optimisation,
  },
  {
    name: "座位配置",
    subtitle: "整數頂點的視覺練習",
    objective: "R = 4x + 3y",
    constraints: ["x + y ≤ 7", "2x + y ≤ 10", "x ≥ 0", "y ≥ 0"],
    optimisation: "max" as Optimisation,
  },
];

const formulaKeys = ["x", "y", "α", "β", "+", "−", "≤", "≥"];

function normaliseForCheck(value: string) {
  return value.replace(/\s+/g, "").replace(/−/g, "-").replace(/≤/g, "<=").replace(/≥/g, ">=").toLowerCase();
}

function modeCopy(mode: Mode) {
  if (mode === "guide") {
    return {
      kicker: "GUIDED PRACTICE · 4 STEPS",
      title: "逐步把文字題轉成圖與答案。",
      description: "每一步都可即時核對；不只知道答案，亦知道 DSE 作答需要寫甚麼。",
    };
  }
  if (mode === "challenge") {
    return {
      kicker: "DSE-STYLE CHALLENGE · 6 MARKS",
      title: "在限時中完成一題完整線性規劃。",
      description: "先選擇正確列式，再判斷最優頂點；完成後查看分步參考作答。",
    };
  }
  return {
    kicker: "HKDSE MATHS · COMPULSORY PART",
    title: "把不等式變成你看得到的答案。",
    description: "輸入目標函數與限制條件，立即看到邊界、可行域、頂點及最優解。",
  };
}

function ModeNavigation({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  const items: Array<{ key: Mode; label: string; caption: string; icon: typeof FlaskConical }> = [
    { key: "explore", label: "概念探索", caption: "看懂可行域", icon: FlaskConical },
    { key: "guide", label: "引導練習", caption: "逐步作答", icon: BookOpen },
    { key: "challenge", label: "DSE 題型挑戰", caption: "限時自測", icon: Target },
  ];

  return (
    <nav className="mode-tabs" aria-label="學習模式">
      {items.map(item => {
        const Icon = item.icon;
        return (
          <button
            key={item.key}
            className={`mode-tab ${mode === item.key ? "is-active" : ""}`}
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

function GuidedPractice({ onLoad }: { onLoad: () => void }) {
  const [answers, setAnswers] = useState({
    objective: "",
    inequalities: "",
    vertices: "",
    conclusion: "",
  });
  const [checked, setChecked] = useState(false);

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
      .map(parseConstraint)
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
  }, [answers]);

  const complete = checks.filter(Boolean).length;

  const field = (
    label: string,
    key: keyof typeof answers,
    placeholder: string,
    hint: string,
    index: number,
  ) => (
    <label className={`practice-field ${checked ? (checks[index] ? "is-correct" : "is-review") : ""}`}>
      <span className="practice-label"><b>{index + 1}</b>{label}</span>
      <input
        value={answers[key]}
        onChange={event => setAnswers(current => ({ ...current, [key]: event.target.value }))}
        placeholder={placeholder}
      />
      <small>{checked && !checks[index] ? `提示：${hint}` : hint}</small>
      {checked && <span className="field-status">{checks[index] ? <><Check size={14} /> 正確</> : <><AlertCircle size={14} /> 再試一次</>}</span>}
    </label>
  );

  return (
    <section className="practice-card elevated-card">
      <div className="section-lead compact-lead">
        <div>
          <p className="eyebrow">GUIDED PRACTICE · 6 MARKS</p>
          <h2>小食部組合題</h2>
          <p>每份 A 餐帶來 $5 利潤、每份 B 餐帶來 $3 利潤。每天可用的兩種資源分別給出 <em>x + y ≤ 8</em> 及 <em>2x + y ≤ 12</em>。設 A、B 餐數量分別為 <em>x</em>、<em>y</em>。</p>
        </div>
        <button className="secondary-button" onClick={onLoad}><Crosshair size={16} /> 載入圖像工作區</button>
      </div>
      <div className="practice-grid">
        {field("寫出目標函數", "objective", "例如 P = 5x + 3y", "最大化 P", 0)}
        {field("列出所有限制", "inequalities", "以 ; 分隔，例如 x+y≤8 ; x≥0", "請明確寫出 x ≥ 0、y ≥ 0", 1)}
        {field("寫出可行域頂點", "vertices", "例如 (0,0), (6,0), ...", "按順序列出四個頂點", 2)}
        {field("寫出有情境的結論", "conclusion", "最大利潤為 $…，當 …", "比較後，最大值為 32，對應 (4,4)", 3)}
      </div>
      <div className="practice-footer">
        <div className="progress-note"><span style={{ width: `${complete * 25}%` }} /> 已掌握 {complete}/4 個關鍵步驟</div>
        <button className="primary-button" onClick={() => setChecked(true)}><CheckCircle2 size={17} /> 核對四步</button>
      </div>
      {checked && (
        <div className="model-solution">
          <span className="solution-check"><Sparkles size={16} /> 參考作答</span>
          <p>令 <MathExpression latex="x" />、<MathExpression latex="y" /> 分別為 A、B 餐數量。最大化 <MathExpression latex="P=5x+3y" />，受限於 <MathExpression latex="x+y\le8,\ 2x+y\le12,\ x\ge0,\ y\ge0" />。檢查頂點 <MathExpression latex="(0,0),(6,0),(4,4),(0,8)" />，其中 <MathExpression latex="P(4,4)=32" /> 最大。因此最多利潤為 $32，製作 A、B 餐各 4 份。</p>
        </div>
      )}
    </section>
  );
}

function ChallengePanel({ onLoad }: { onLoad: () => void }) {
  const [seconds, setSeconds] = useState(300);
  const [running, setRunning] = useState(false);
  const [formulaChoice, setFormulaChoice] = useState("");
  const [answerChoice, setAnswerChoice] = useState("");
  const [marked, setMarked] = useState(false);
  const [showSolution, setShowSolution] = useState(false);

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
          <p className="eyebrow">DSE-STYLE CHALLENGE · 6 MARKS</p>
          <h2>社區工作坊座位配置</h2>
        </div>
        <div className={`timer-chip ${seconds < 60 ? "is-urgent" : ""}`}><Clock3 size={16} /> {time}</div>
      </div>
      <p className="challenge-prompt">一個工作坊可安排兩類座位，數量分別為 <em>x</em>、<em>y</em>。總座位不超過 7，而第一類座位每張使用兩個單位資源，合共不超過 10 個單位。收入為 <MathExpression latex="R=4x+3y" />。求最大收入。</p>
      {!running && !marked && (
        <button className="primary-button start-button" onClick={() => setRunning(true)}><Play size={16} /> 開始 5 分鐘挑戰</button>
      )}
      <div className="challenge-questions">
        <div className="challenge-question">
          <div className="question-number">01 <span>列式 · 3 分</span></div>
          <p>哪組限制條件正確？</p>
          <div className="choice-row">
            <button className={`choice ${formulaChoice === "a" ? "is-selected" : ""}`} onClick={() => setFormulaChoice("a")} disabled={choicesLocked}>A. <MathExpression latex="x+y\le7,\ 2x+y\le10,\ x\ge0,\ y\ge0" /></button>
            <button className={`choice ${formulaChoice === "b" ? "is-selected" : ""}`} onClick={() => setFormulaChoice("b")} disabled={choicesLocked}>B. <MathExpression latex="x+y\le10,\ 2x+y\le7,\ x\ge0,\ y\ge0" /></button>
          </div>
        </div>
        <div className="challenge-question">
          <div className="question-number">02 <span>比較頂點 · 3 分</span></div>
          <p>以下哪個是最大收入的頂點？</p>
          <div className="choice-row">
            <button className={`choice ${answerChoice === "a" ? "is-selected" : ""}`} onClick={() => setAnswerChoice("a")} disabled={choicesLocked}>A. <MathExpression latex="(5,0),\ R=20" /></button>
            <button className={`choice ${answerChoice === "b" ? "is-selected" : ""}`} onClick={() => setAnswerChoice("b")} disabled={choicesLocked}>B. <MathExpression latex="(3,4),\ R=24" /></button>
            <button className={`choice ${answerChoice === "c" ? "is-selected" : ""}`} onClick={() => setAnswerChoice("c")} disabled={choicesLocked}>C. <MathExpression latex="(0,7),\ R=21" /></button>
          </div>
        </div>
      </div>
      <div className="challenge-footer">
        <button className="text-button" onClick={reset}><TimerReset size={16} /> 重設</button>
        <div className="challenge-actions">
          <button className="secondary-button" onClick={onLoad}><Crosshair size={16} /> 以圖驗證</button>
          <button className="primary-button" onClick={() => { setRunning(false); setMarked(true); }} disabled={!running || !formulaChoice || !answerChoice}>交卷 <ArrowRight size={16} /></button>
        </div>
      </div>
      {marked && (
        <div className="challenge-result">
          <div><span className="result-score">{score}</span><span>/6</span><p>{score === 6 ? "準確！你的列式和頂點比較都正確。" : "完成後先找所有頂點，再逐個代入目標函數。"}</p></div>
          <button className="text-button" onClick={() => setShowSolution(current => !current)}>{showSolution ? "收起參考作答" : "查看參考作答"} <ChevronRight size={16} /></button>
        </div>
      )}
      {showSolution && <p className="challenge-solution">將 <MathExpression latex="x\ge0,\ y\ge0" /> 明確列入限制後，可行域頂點為 <MathExpression latex="(0,0),(5,0),(3,4),(0,7)" />。代入 <MathExpression latex="R=4x+3y" /> 後得到 <MathExpression latex="0,20,24,21" />，故最大收入為 24，當 <MathExpression latex="x=3,y=4" /> 時取得。</p>}
    </section>
  );
}

export default function Home() {
  const [mode, setMode] = useState<Mode>("explore");
  const [objective, setObjective] = useState(classicPreset.objective);
  const [optimisation, setOptimisation] = useState<Optimisation>(classicPreset.optimisation);
  const [constraints, setConstraints] = useState(classicPreset.constraints);
  const [activeTarget, setActiveTarget] = useState<InputTarget>({ kind: "objective" });
  const [activeStep, setActiveStep] = useState(0);
  const copy = modeCopy(mode);
  const result = useMemo(
    () => solveLinearProgram(objective, optimisation, constraints),
    [constraints, objective, optimisation],
  );

  const objectiveName = objectiveLabel(objective);
  const objectiveLatex = `${objectiveName} = ${latexForExpression(result.objective)}`;
  const variablePairLatex = `${variableLatex(result.variables[0])},\ ${variableLatex(result.variables[1])}`;
  const optimumLabel = !result.isReady
    ? "模型尚未完整"
    : !result.isFeasible
      ? "可行域為空"
      : result.objectiveUnbounded
        ? "目標函數無界"
        : result.optimum
          ? `${optimisation === "max" ? "最大" : "最小"}`
          : "等待完整輸入";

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
    { number: "01", title: "設變數", text: `令 ${result.variables[0]}、${result.variables[1]} 分別代表兩種決策量；如題目要求非負，必須明確列入限制。`, latex: variablePairLatex },
    { number: "02", title: "列不等式", text: `${result.constraints.length || 0} 項已輸入的限制會同時成立；系統不會隱含加入任何象限限制。`, latex: result.constraints.length ? result.constraints.map(item => latexForInput(item.raw)).join(",\\;") : "\\text{請加入限制}" },
    { number: "03", title: "繪圖找可行域", text: "以實線畫出每條邊界；同色箭號指向符合該不等式的半平面。可把不在邊界上的測試點代入驗證（通常可用原點；若原點在邊界上便換一點）。", latex: `a${variableLatex(result.variables[0])}+b${variableLatex(result.variables[1])}\\le c\\Rightarrow\\text{arrow toward }(-a,-b)` },
    { number: "04", title: "找頂點", text: result.vertices.length ? `圖中已找出 ${result.vertices.length} 個候選頂點。` : "輸入完整限制後會列出候選頂點。", latex: result.vertices.length ? result.vertices.map((point, index) => `${String.fromCharCode(65 + index)}${pointLatex(point)}`).join(",\\;") : "\\text{—}" },
    { number: "05", title: "代入比較", text: "把每個頂點代入目標函數；線性規劃的有界極值會在頂點出現。", latex: objectiveLatex },
    { number: "06", title: "寫結論", text: result.optimum ? `因此 ${objectiveName} 的${optimisation === "max" ? "最大" : "最小"}值為 ${formatRational(result.optimum.value)}。` : "若可行域為空或目標函數無界，結論要如實說明。", latex: result.optimum ? `${objectiveName}_{${optimisation === "max" ? "\\max" : "\\min"}}=${latexForExpression({ coefficients: {}, constant: result.optimum.value, variables: [] })}` : "\\text{—}" },
  ];

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="線域首頁">
          <span className="brand-mark"><i /><i /><i /></span>
          <span>線域<small>LINEAR LAB</small></span>
        </a>
        <div className="syllabus-badge"><span /> HKDSE 必修部分 · 單元 8.4–8.6</div>
        <button className="reset-link" onClick={resetWorkspace}><RotateCcw size={15} /> 重設工作區</button>
      </header>

      <main id="top">
        <section className="hero-section">
          <div className="hero-copy">
            <p className="eyebrow">{copy.kicker}</p>
            <h1>{copy.title}</h1>
            <p>{copy.description}</p>
          </div>
          <div className="hero-orbit" aria-hidden="true">
            <span className="orbit-region" />
            <span className="orbit-line line-one" />
            <span className="orbit-line line-two" />
            <span className="orbit-point point-one" />
            <span className="orbit-point point-two" />
          </div>
        </section>

        <ModeNavigation mode={mode} onChange={setMode} />

        {mode === "guide" && <GuidedPractice onLoad={() => loadPreset({ ...classicPreset, objective: "P = 5x + 3y" })} />}
        {mode === "challenge" && <ChallengePanel onLoad={() => loadPreset(presets[2])} />}

        {mode === "explore" && (
          <section className="concept-strip" aria-label="線性規劃三個核心概念">
            <article><span className="concept-number">01</span><h2>限制條件</h2><p>每個二元一次不等式都把平面分成「符合」與「不符合」兩側。</p></article>
            <article><span className="concept-number">02</span><h2>可行域</h2><p>同時滿足所有已輸入限制的交疊區域；只有題目要求時才加入 <MathExpression latex="x,y\ge0" />。</p></article>
            <article><span className="concept-number">03</span><h2>頂點比較</h2><p>對有界可行域，代入每個頂點便能找出線性目標函數的極值。</p></article>
          </section>
        )}

        <section id="workspace" className="workspace-section">
          <div className="workspace-title-row">
            <div>
              <p className="eyebrow">INTERACTIVE WORKSPACE</p>
              <h2>你的線性規劃工作台</h2>
            </div>
            <div className="workspace-status"><span className="live-dot" /> 即時計算中</div>
          </div>
          <div className="workspace-grid">
            <section className="input-panel elevated-card">
              <div className="panel-heading">
                <div><p className="eyebrow">01 · DEFINE</p><h2>輸入模型</h2></div>
                <span className="input-help">支援 a–z、α–ω、≤ ≥、分數</span>
              </div>

              <div className="optimisation-switch" role="group" aria-label="選擇極值類型">
                <button className={optimisation === "max" ? "is-active" : ""} onClick={() => setOptimisation("max")}><Maximize2 size={15} /> 求最大值</button>
                <button className={optimisation === "min" ? "is-active" : ""} onClick={() => setOptimisation("min")}><Target size={15} /> 求最小值</button>
              </div>

              <label className="formula-field objective-field">
                <span>目標函數 <small>例如 P = 3x + 2y</small></span>
                <input value={objective} onFocus={() => setActiveTarget({ kind: "objective" })} onChange={event => setObjective(event.target.value)} aria-label="目標函數" />
                <div className="latex-preview"><MathExpression latex={objectiveLatex} ariaLabel="目標函數預覽" /></div>
              </label>

              <div className="constraint-header"><span>限制條件</span><small>只套用你輸入的條件；需要時請自行加入 <MathExpression latex="x\ge0,\ y\ge0" /></small></div>
              <div className="constraints-list">
                {constraints.map((constraint, index) => {
                  const parsed = constraint.trim() ? parseConstraint(constraint) : null;
                  const invalid = parsed && "error" in parsed;
                  return (
                    <div className={`constraint-row ${invalid ? "has-error" : ""}`} key={`constraint-${index}`}>
                      <span className="constraint-index">{index + 1}</span>
                      <div>
                        <input
                          value={constraint}
                          onFocus={() => setActiveTarget({ kind: "constraint", index })}
                          onChange={event => updateConstraint(index, event.target.value)}
                          placeholder="例如 2x + y ≤ 12"
                          aria-label={`限制條件 ${index + 1}`}
                        />
                        {constraint.trim() && !invalid && <div className="constraint-preview"><MathExpression latex={latexForInput(constraint)} /></div>}
                        {invalid && <small className="input-error"><AlertCircle size={12} /> {parsed.error}</small>}
                      </div>
                      <button className="delete-constraint" aria-label={`刪除限制條件 ${index + 1}`} onClick={() => setConstraints(current => current.filter((_, itemIndex) => itemIndex !== index))} disabled={constraints.length === 1}><Trash2 size={14} /></button>
                    </div>
                  );
                })}
              </div>
              <button className="add-constraint" onClick={() => { setConstraints(current => [...current, ""]); setActiveTarget({ kind: "constraint", index: constraints.length }); }}><Plus size={15} /> 加入限制條件</button>

              <div className="formula-pad" aria-label="數式輸入快捷鍵">
                <span>快捷輸入</span>
                <div>{formulaKeys.map(key => <button key={key} onClick={() => insertToken(key)}>{key}</button>)}</div>
              </div>

              {result.errors.length > 0 && <div className="validation-note"><AlertCircle size={15} /><span>{result.errors[0]}</span></div>}
            </section>

            <CoordinateGraph result={result} />

            <aside className="solution-panel elevated-card">
              <div className="panel-heading">
                <div><p className="eyebrow">02 · SOLVE</p><h2>頂點法分析</h2></div>
                <span className={`answer-chip ${result.optimum ? "is-ready" : ""}`}>{!result.isReady ? "需修正" : !result.isFeasible ? "無可行解" : result.objectiveUnbounded ? "無界" : result.optimum ? "已求解" : "待補全"}</span>
              </div>
              <div className="solution-summary">
                <span>{optimisation === "max" ? "最大化" : "最小化"}</span>
                <strong>{result.optimum ? <>{optimumLabel} <MathExpression latex={latexRational(result.optimum.value)} /></> : optimumLabel}</strong>
                {result.optimum && <p>於 <b><MathExpression latex={pointLatex(result.optimum.point)} /></b> 取得{result.optimum.multiple ? "；存在多個最優解" : ""}</p>}
              </div>

              {result.objectiveUnbounded && <div className="unbounded-note"><AlertCircle size={15} /> 沿可行方向可令 {objectiveName} 持續{optimisation === "max" ? "增加" : "減少"}，沒有有限{optimisation === "max" ? "最大" : "最小"}值。</div>}
              {!result.isReady && <div className="unbounded-note"><AlertCircle size={15} /> 修正輸入格式後才會計算頂點及極值。</div>}
              {result.isReady && !result.isFeasible && <div className="unbounded-note"><AlertCircle size={15} /> 所有限制沒有共同滿足的點，故可行域為空。</div>}
              {!result.objectiveUnbounded && result.hasRecessionDirection && result.optimum && <div className="unbounded-note"><AlertCircle size={15} /> 可行域可向外延伸，但此目標函數仍有有限{optimisation === "max" ? "最大" : "最小"}值。</div>}

              <div className="vertex-table" aria-label="頂點代入比較表">
                <div className="vertex-head"><span>頂點</span><span>坐標</span><span><MathExpression latex={objectiveName} /></span></div>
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
                }) : <div className="empty-vertices">完整輸入後，這裡會列出頂點。</div>}
              </div>
              <div className="solution-footnote"><Lightbulb size={15} /> DSE 寫法：顯示每個頂點代入值，才寫出結論。</div>
            </aside>
          </div>
        </section>

        <section className="method-section">
          <div className="method-copy"><p className="eyebrow">DSE ANSWER FLOW</p><h2>由列式到結論，每一步都有根據。</h2><p>按評卷可見的邏輯排列。點選步驟可聚焦查看，而圖像和數值會同步更新。</p></div>
          <div className="method-steps">
            {dseSteps.map((step, index) => (
              <button key={step.number} className={`method-step ${activeStep === index ? "is-open" : ""}`} onClick={() => setActiveStep(index)}>
                <span className="step-index">{step.number}</span>
                <span className="step-copy"><strong>{step.title}</strong><small>{activeStep === index ? step.text : "點擊查看"}</small>{activeStep === index && <MathExpression latex={step.latex} className="step-math" />}</span>
                <ChevronRight size={17} />
              </button>
            ))}
          </div>
        </section>

        <section className="preset-section">
          <div><p className="eyebrow">STARTING POINTS</p><h2>從一個典型情境開始。</h2></div>
          <div className="preset-row">
            {presets.map(preset => (
              <button className="preset-card" key={preset.name} onClick={() => loadPreset(preset)}>
                <span><Sparkles size={15} /> {preset.optimisation === "max" ? "最大化" : "最小化"}</span>
                <strong>{preset.name}</strong>
                <small>{preset.subtitle}</small>
                <ArrowRight size={16} />
              </button>
            ))}
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="brand footer-brand"><span className="brand-mark"><i /><i /><i /></span><span>線域<small>LINEAR LAB</small></span></div>
        <p>依 HKDSE 數學科必修部分「不等式與線性規劃」學習目標 8.4–8.6 編排。</p>
        <a href="https://www.edb.gov.hk/attachment/en/curriculum-development/kla/ma/curr/CA_2017_e.pdf" target="_blank" rel="noreferrer">查看官方課程指引 <ArrowRight size={14} /></a>
      </footer>
    </div>
  );
}
