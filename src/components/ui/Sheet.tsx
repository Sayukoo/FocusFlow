import {
  useEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { usePresence } from "../../hooks/usePresence";
import { Icon } from "./Icon";

const EXIT_MS = 180;

const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "a[href]",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

interface SheetProps {
  open: boolean;
  onClose: () => void;
  /**
   * dialog — centred, drawer — full height on the right,
   * popover — small and anchored to a corner (see `className`).
   */
  variant: "dialog" | "drawer" | "popover";
  /** Accessible name. */
  label: string;
  /** Visible heading; leave out when the content brings its own header. */
  title?: ReactNode;
  /** Extra controls next to the close button. */
  actions?: ReactNode;
  closeLabel: string;
  id?: string;
  className?: string;
  /** Element focused on open; defaults to `[data-autofocus]`, then the panel. */
  getInitialFocus?: () => HTMLElement | null | undefined;
  children: ReactNode;
}

/**
 * The one surface every panel uses: backdrop, focus trap, Escape, focus
 * restore and enter/exit motion. In the mini window it covers everything.
 */
export function Sheet({
  open,
  onClose,
  variant,
  label,
  title,
  actions,
  closeLabel,
  id,
  className = "",
  getInitialFocus,
  children,
}: SheetProps): ReactElement | null {
  const { mounted, closing } = usePresence(open, EXIT_MS);
  const panelRef = useRef<HTMLElement | null>(null);
  const getInitialFocusRef = useRef(getInitialFocus);
  getInitialFocusRef.current = getInitialFocus;

  useEffect(() => {
    if (!open) return;
    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const timer = window.setTimeout(() => {
      const panel = panelRef.current;
      const target =
        getInitialFocusRef.current?.() ??
        panel?.querySelector<HTMLElement>("[data-autofocus]") ??
        panel;
      target?.focus({ preventScroll: true });
    }, 0);
    return () => {
      window.clearTimeout(timer);
      if (opener?.isConnected && opener !== document.body) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [open]);

  if (!mounted) return null;

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      if (event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== "Tab" || !panelRef.current) return;

    const focusable = [
      ...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
    ];
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }
    const index = focusable.indexOf(document.activeElement as HTMLElement);
    const leavingStart = event.shiftKey && index <= 0;
    const leavingEnd = !event.shiftKey && index === focusable.length - 1;
    if (!leavingStart && !leavingEnd) return;
    event.preventDefault();
    focusable[leavingStart ? focusable.length - 1 : 0].focus();
  };

  return (
    <div
      className={[
        "sheet",
        `sheet--${variant}`,
        closing ? "is-closing" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      onKeyDown={handleKeyDown}
    >
      <button
        type="button"
        className="sheet-backdrop"
        aria-label={closeLabel}
        tabIndex={-1}
        onClick={onClose}
      />
      <section
        ref={panelRef}
        id={id}
        className="sheet-panel"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
      >
        {title !== undefined ? (
          <header className="sheet-header">
            <div className="sheet-title">{title}</div>
            {actions}
            <button
              type="button"
              className="icon-btn"
              aria-label={closeLabel}
              onClick={onClose}
            >
              <Icon name="close" size={16} />
            </button>
          </header>
        ) : null}
        {children}
      </section>
    </div>
  );
}
