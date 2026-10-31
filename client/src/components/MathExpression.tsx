import katex from "katex";
import "katex/dist/katex.min.css";
import { useMemo } from "react";

interface MathExpressionProps {
  latex: string;
  display?: boolean;
  className?: string;
  ariaLabel?: string;
}

export default function MathExpression({
  latex,
  display = false,
  className = "",
  ariaLabel,
}: MathExpressionProps) {
  const html = useMemo(
    () =>
      katex.renderToString(latex || "\\text{—}", {
        throwOnError: false,
        displayMode: display,
        strict: "ignore",
      }),
    [display, latex],
  );

  return (
    <span
      aria-label={ariaLabel}
      className={className}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
