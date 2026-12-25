import { useEffect, useRef, useState, type ReactNode } from "react";

interface MenuButtonProps {
  /** Class of the wrapper; the menu itself is always `.menu`. */
  className: string;
  buttonClassName: string;
  label: string;
  menuLabel: string;
  tip: string;
  tipKey?: string;
  trigger: ReactNode;
  children: (close: () => void) => ReactNode;
}

/** A button with a small menu next to it; closes on Escape and outside clicks. */
export function MenuButton({
  className,
  buttonClassName,
  label,
  menuLabel,
  tip,
  tipKey,
  trigger,
  children,
}: MenuButtonProps) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [open]);

  return (
    <div
      className={className}
      ref={wrapperRef}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.preventDefault();
        setOpen(false);
      }}
    >
      <button
        type="button"
        className={buttonClassName}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        data-tip={open ? undefined : tip}
        data-tip-key={tipKey}
        onClick={() => setOpen((current) => !current)}
      >
        {trigger}
      </button>
      {open ? (
        <div className="menu" role="menu" aria-label={menuLabel}>
          {children(() => setOpen(false))}
        </div>
      ) : null}
    </div>
  );
}
