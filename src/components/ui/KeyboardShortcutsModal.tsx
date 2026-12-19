import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { shouldIgnoreEscape } from "../../lib/dom";
import { Icon } from "./Icon";

const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "a[href]",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

interface ShortcutItem {
  keys: string[];
  description: string;
}

interface ShortcutCategory {
  title: string;
  items: ShortcutItem[];
}

const SHORTCUT_CATEGORIES: ShortcutCategory[] = [
  {
    title: "Odtwarzanie i Audio",
    items: [
      { keys: ["Spacja"], description: "Start / Pauza sesji i audio" },
      { keys: ["R"], description: "Losowe odtwarzanie wł. / wył. (shuffle)" },
      { keys: ["Shift", "R"], description: "Powtarzanie utworu wł. / wył. (repeat)" },
      { keys: ["→", "N"], description: "Następny utwór" },
      { keys: ["←", "P"], description: "Poprzedni utwór" },
      { keys: ["[", "]"], description: "Zwolnij / Przyspiesz muzykę (±10%)" },
    ],
  },
  {
    title: "Nawigacja i Widoki",
    items: [
      { keys: ["L"], description: "Otwórz / Zamknij Bibliotekę Muzyki" },
      { keys: ["T"], description: "Otwórz / Zamknij Ustawienia Timera" },
      { keys: ["S"], description: "Otwórz / Zamknij Statystyki i Profil" },
      { keys: ["Esc"], description: "Zamknij aktywne okno / Odpnij" },
    ],
  },
  {
    title: "Sztuczna Inteligencja & Zadania",
    items: [
      // `Ctrl+M` used to be listed here. It was never wired to anything: the
      // global handler matched the chord and then returned without acting, and
      // the per-row AI button in MiniGoalChecklist is the only real trigger.
      { keys: ["?"], description: "Otwórz / Zamknij tę ściągę skrótów" },
    ],
  },
];

export function KeyboardShortcutsModal({
  open,
  onClose,
}: KeyboardShortcutsModalProps) {
  const shouldReduceMotion = useReducedMotion() ?? false;
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const focusTimer = setTimeout(() => {
      closeButtonRef.current?.focus({ preventScroll: true });
    }, 0);
    return () => {
      clearTimeout(focusTimer);
      // Restore focus to whatever opened the cheatsheet; without this it
      // landed on <body> with no visible focus anywhere.
      previousFocusRef.current?.focus?.({ preventScroll: true });
      previousFocusRef.current = null;
    };
  }, [open]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      if (shouldIgnoreEscape(event)) return;
      event.preventDefault();
      onClose();
      return;
    }
    // Trap Tab inside the dialog. Without it a single Tab moved focus onto the
    // player controls behind the overlay, so Space/L/T kept firing while the
    // cheatsheet was on screen.
    if (event.key !== "Tab" || !panelRef.current) return;
    const focusables = Array.from(
      panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
    );
    if (focusables.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !panelRef.current.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const backdropTransition = shouldReduceMotion
    ? { duration: 0 }
    : { duration: 0.2, ease: "easeOut" as const };

  const modalTransition = shouldReduceMotion
    ? { duration: 0 }
    : { type: "spring" as const, stiffness: 400, damping: 32 };

  return (
    <AnimatePresence>
      {open ? (
        <div
          className="shortcuts-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shortcuts-title"
          onKeyDown={handleKeyDown}
        >
          <motion.button
            type="button"
            className="shortcuts-modal-backdrop"
            /* The backdrop is a SIBLING of the panel inside the
               `aria-modal="true"` container. Without `aria-hidden` it was
               announced as a second, focusable "Close" control inside the modal
               region — the exact defect MobileMenu.tsx already documents and
               fixes. `tabIndex={-1}` keeps it out of the tab order. */
            aria-hidden="true"
            tabIndex={-1}
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={backdropTransition}
          />

          <motion.div
            ref={panelRef}
            className="shortcuts-modal-panel"
            initial={
              shouldReduceMotion
                ? { opacity: 1 }
                : { opacity: 0, scale: 0.95, y: 12 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.95, y: 8 }
            }
            transition={modalTransition}
          >
            <header className="shortcuts-modal-header">
              <div className="shortcuts-modal-heading">
                <span className="shortcuts-modal-badge" aria-hidden="true">
                  <Icon name="keyboard" size={18} />
                </span>
                <div>
                  <strong id="shortcuts-title">Skróty Klawiszowe</strong>
                  <span className="shortcuts-modal-subtitle">Szybka nawigacja i kontrola</span>
                </div>
              </div>
              <button
                ref={closeButtonRef}
                type="button"
                className="icon-btn ghost"
                aria-label="Close shortcuts cheatsheet"
                onClick={onClose}
              >
                <Icon name="close" size={18} />
              </button>
            </header>

            <div className="shortcuts-modal-body">
              {SHORTCUT_CATEGORIES.map((category) => (
                <section className="shortcuts-category" key={category.title}>
                  <h3 className="shortcuts-category-title">{category.title}</h3>
                  <div className="shortcuts-list">
                    {category.items.map((item) => (
                      <div className="shortcut-row" key={item.description}>
                        <span className="shortcut-desc">{item.description}</span>
                        <div className="shortcut-keys">
                          {item.keys.map((k) => (
                            <kbd className="shortcut-key" key={k}>
                              {k}
                            </kbd>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
