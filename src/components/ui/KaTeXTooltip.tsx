import { createPortal } from "react-dom";
import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from "react";

interface KatexLike {
  renderToString(
    formula: string,
    options: Record<string, unknown>,
  ): string;
}

/**
 * PERF: KaTeX is ~280 kB of JS and pulls ~1 MB of webfonts via
 * `katex/dist/katex.min.css`. A static `import katex from "katex"` put all of
 * it in the startup bundle even though the tooltips in this app only ever
 * render trivial formulas (`\text{...}`, `\infty`, `\%`) and only after a hover.
 *
 * Both the renderer and its stylesheet are therefore loaded through a single
 * shared dynamic import, so they land in their own chunk and are fetched once,
 * during idle time, instead of blocking the first paint.
 *
 * Until the chunk arrives, the bubble shows the plain-text fallback — the same
 * fallback KaTeX errors already used — so nothing is ever blank or broken.
 */
type KatexNamespace = KatexLike & { default?: KatexLike };

let katexPromise: Promise<KatexLike | null> | null = null;
let katexPreloadScheduled = false;

function loadKatex(): Promise<KatexLike | null> {
  katexPromise ??= Promise.all([
    import("katex"),
    import("katex/dist/katex.min.css"),
  ])
    .then(([namespace]) => {
      // Vite interops the CommonJS build as `{ default: katex }`, but keep the
      // namespace form working for ESM-compatible resolutions.
      const candidate = namespace as unknown as KatexNamespace;
      return typeof candidate.renderToString === "function"
        ? candidate
        : (candidate.default ?? null);
    })
    .catch(() => null);
  return katexPromise;
}

/**
 * Start fetching the KaTeX chunk once, as soon as anything renders a tooltip.
 * There are several tooltips on screen (three per track card), so the shared
 * promise keeps this to a single network request.
 */
function preloadKatexOnce(): void {
  if (katexPreloadScheduled) return;
  katexPreloadScheduled = true;
  const start = () => {
    void loadKatex();
  };
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(start);
  } else {
    window.setTimeout(start, 200);
  }
}

interface KaTeXTooltipProps {
  formula: string;
  children: ReactElement;
  placement?: "top" | "bottom" | "left" | "right";
  wrapperClassName?: string;
}

type InteractiveProps = {
  onMouseEnter?: (event: MouseEvent) => void;
  onMouseLeave?: (event: MouseEvent) => void;
  onFocus?: (event: FocusEvent) => void;
  onBlur?: (event: FocusEvent) => void;
  "aria-describedby"?: string;
};

export function KaTeXTooltip({
  formula,
  children,
  placement = "top",
  wrapperClassName,
}: KaTeXTooltipProps) {
  const tooltipId = useId();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const bubbleRef = useRef<HTMLSpanElement>(null);
  const [bubbleStyle, setBubbleStyle] = useState<CSSProperties>();
  const [safePlacement, setSafePlacement] = useState(placement);

  // PERF: render the KaTeX markup lazily — only once the tooltip actually
  // opens. Previously every mounted tooltip (3 per track card!) rendered its
  // formula on mount even if it was never hovered. Now it also waits for the
  // (separately chunked) KaTeX module, showing the plain-text fallback until it
  // lands.
  const katexRef = useRef<KatexLike | null>(null);
  const [html, setHtml] = useState("");

  useEffect(() => {
    preloadKatexOnce();
  }, []);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", dismiss, true);
    return () => window.removeEventListener("keydown", dismiss, true);
  }, [open]);

  const renderFormula = useCallback(
    (katex: KatexLike, target: string) => {
      try {
        return katex.renderToString(target, {
          throwOnError: false,
          displayMode: false,
          output: "html",
        });
      } catch {
        return escapeHtml(formulaToText(target));
      }
    },
    [],
  );

  useEffect(() => {
    if (!open) {
      setHtml("");
      return;
    }

    const loaded = katexRef.current;
    if (loaded) {
      setHtml(renderFormula(loaded, formula));
      return;
    }

    setHtml(escapeHtml(formulaToText(formula)));
    let active = true;
    void loadKatex().then((katex) => {
      if (!active || !katex) return;
      katexRef.current = katex;
      setHtml(renderFormula(katex, formula));
    });
    return () => {
      active = false;
    };
  }, [formula, open, renderFormula]);

  useLayoutEffect(() => {
    if (!open || !wrapperRef.current || !bubbleRef.current) return;

    const updatePosition = () => {
      const anchor = wrapperRef.current?.getBoundingClientRect();
      const bubble = bubbleRef.current?.getBoundingClientRect();
      if (!anchor || !bubble) return;

      const gap = 9;
      const margin = 8;
      let nextPlacement = placement;
      if (placement === "top" && anchor.top - bubble.height - gap < margin) {
        nextPlacement = "bottom";
      } else if (
        placement === "bottom" &&
        anchor.bottom + bubble.height + gap > window.innerHeight - margin
      ) {
        nextPlacement = "top";
      } else if (placement === "left" && anchor.left - bubble.width - gap < margin) {
        nextPlacement = "right";
      } else if (
        placement === "right" &&
        anchor.right + bubble.width + gap > window.innerWidth - margin
      ) {
        nextPlacement = "left";
      }

      const vertical =
        nextPlacement === "top"
          ? anchor.top - bubble.height - gap
          : nextPlacement === "bottom"
            ? anchor.bottom + gap
            : anchor.top + (anchor.height - bubble.height) / 2;
      const horizontal =
        nextPlacement === "left"
          ? anchor.left - bubble.width - gap
          : nextPlacement === "right"
            ? anchor.right + gap
            : anchor.left + (anchor.width - bubble.width) / 2;

      setSafePlacement(nextPlacement);
      setBubbleStyle({
        "--tip-max": "18rem",
        top: Math.max(margin, Math.min(vertical, window.innerHeight - bubble.height - margin)),
        left: Math.max(margin, Math.min(horizontal, window.innerWidth - bubble.width - margin)),
      } as CSSProperties);
    };

    const frame = window.requestAnimationFrame(updatePosition);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, placement, formula]);

  if (!isValidElement(children)) {
    return children as ReactNode;
  }

  const existing = children.props as InteractiveProps;

  const child = cloneElement(children, {
    "aria-describedby": open ? tooltipId : undefined,
    onMouseEnter: (event: MouseEvent) => {
      setOpen(true);
      existing.onMouseEnter?.(event);
    },
    onMouseLeave: (event: MouseEvent) => {
      setOpen(false);
      existing.onMouseLeave?.(event);
    },
    onFocus: (event: FocusEvent) => {
      setOpen(true);
      existing.onFocus?.(event);
    },
    onBlur: (event: FocusEvent) => {
      setOpen(false);
      existing.onBlur?.(event);
    },
  } as InteractiveProps);

  return (
    <span
      ref={wrapperRef}
      className={`katex-tip katex-tip--${safePlacement} ${wrapperClassName ?? ""}`.trim()}
    >
      {child}
      {open ? (
        createPortal(
          <span
            id={tooltipId}
            role="tooltip"
            ref={bubbleRef}
            className="katex-tip__bubble"
            dangerouslySetInnerHTML={{ __html: html }}
            style={bubbleStyle}
          />,
          document.body,
        )
      ) : null}
    </span>
  );
}

function formulaToText(formula: string): string {
  return formula
    .replace(/\\texttt\{([^{}]*)\}/g, "$1")
    .replace(/\\text\{([^{}]*)\}/g, "$1")
    .replace(/\\infty/g, "∞")
    .replace(/\\%/g, "%")
    .replace(/\\[a-zA-Z]+/g, "")
    .replace(/[{}]/g, "")
    .replace(/~/g, " ")
    .replace(/\\\\/g, "\\")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
