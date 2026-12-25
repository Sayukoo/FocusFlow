import { memo, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { isTauriRuntime } from "../../lib/audio";
import {
  GEMINI_KEY_CHANGED_EVENT,
  getStoredGeminiApiKey,
  hasGeminiConfiguration,
  saveStoredGeminiApiKey,
} from "../../lib/gemini";
import { Icon } from "../ui/Icon";

interface GeminiApiKeySectionProps {
  className?: string;
  onKeyChange?: (newKey: string) => void;
}

/**
 * Klucz Gemini API zwinięty do jednej linijki ze statusem; rozwija się sam
 * tylko wtedy, gdy klucza brakuje.
 */
export const GeminiApiKeySection = memo(function GeminiApiKeySection({
  className = "",
  onKeyChange,
}: GeminiApiKeySectionProps) {
  const [apiKeyDraft, setApiKeyDraft] = useState(() => getStoredGeminiApiKey());
  const [isConfigured, setIsConfigured] = useState(() => hasGeminiConfiguration());
  const [showKey, setShowKey] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  // Brak klucza → od razu rozwiń (trzeba wkleić). Klucz zapisany → minimalistycznie zwinięte.
  const [expanded, setExpanded] = useState(() => !hasGeminiConfiguration());
  const savedTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (savedTimer.current !== null) window.clearTimeout(savedTimer.current);
    };
  }, []);

  useEffect(() => {
    const handleKeyChanged = () => {
      const stored = getStoredGeminiApiKey();
      setApiKeyDraft(stored);
      const configured = hasGeminiConfiguration();
      setIsConfigured(configured);
      // Zewnętrzna zmiana (np. inny panel) — dopasuj rozwinięcie tylko gdy klucza brakuje.
      if (!configured) setExpanded(true);
    };

    window.addEventListener(GEMINI_KEY_CHANGED_EVENT, handleKeyChanged);
    window.addEventListener("storage", handleKeyChanged);
    return () => {
      window.removeEventListener(GEMINI_KEY_CHANGED_EVENT, handleKeyChanged);
      window.removeEventListener("storage", handleKeyChanged);
    };
  }, []);

  const storedKey = getStoredGeminiApiKey();
  const isChanged = apiKeyDraft.trim() !== storedKey;

  const handleSave = () => {
    const trimmed = apiKeyDraft.trim();
    saveStoredGeminiApiKey(trimmed);
    setIsConfigured(Boolean(trimmed));
    onKeyChange?.(trimmed);
    setJustSaved(true);
    if (savedTimer.current !== null) window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => setJustSaved(false), 2000);
    // Po zapisie wróć do formy ikonki.
    if (trimmed) setExpanded(false);
  };

  const handleDelete = () => {
    saveStoredGeminiApiKey("");
    setApiKeyDraft("");
    setIsConfigured(hasGeminiConfiguration());
    onKeyChange?.("");
    setExpanded(true);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleSave();
    } else if (event.key === "Escape" && isConfigured) {
      event.preventDefault();
      setExpanded(false);
    }
  };

  const handleOpenAiStudio = () => {
    const url = "https://aistudio.google.com/app/apikey";
    if (isTauriRuntime()) {
      import("@tauri-apps/plugin-opener")
        .then(({ openUrl }) => openUrl(url))
        .catch(() => window.open(url, "_blank", "noopener,noreferrer"));
    } else {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <div
      className={[
        "gemini-key",
        isConfigured ? "is-active" : "is-missing",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <button
        type="button"
        className="gemini-key-toggle"
        aria-expanded={expanded}
        aria-label={expanded ? "Zwiń klucz Gemini API" : "Rozwiń klucz Gemini API"}
        data-tip="Klucz zostaje tylko na tym urządzeniu"
        onClick={() => setExpanded((prev) => !prev)}
      >
        <Icon name="sparkles" size={16} />
        <span className="gemini-key-name">Klucz Gemini</span>
        <span className="gemini-key-status">
          {isConfigured ? "Aktywny" : "Brak klucza"}
        </span>
        <Icon
          name="chevron-down"
          size={14}
          className={expanded ? "chevron is-open" : "chevron"}
        />
      </button>

      {expanded ? (
        <div className="field-row">
          <input
            type={showKey ? "text" : "password"}
            className="field"
            value={apiKeyDraft}
            placeholder="Wklej klucz API"
            aria-label="Klucz API Gemini"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setApiKeyDraft(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          <button
            type="button"
            className="icon-btn icon-btn--small"
            aria-label={showKey ? "Ukryj klucz API" : "Pokaż klucz API"}
            data-tip={showKey ? "Ukryj" : "Pokaż"}
            onClick={() => setShowKey((prev) => !prev)}
          >
            <Icon name={showKey ? "eye-off" : "eye"} size={16} />
          </button>
          <button
            type="button"
            className={
              justSaved ? "icon-btn icon-btn--small is-active" : "icon-btn icon-btn--small"
            }
            disabled={!isChanged && !justSaved}
            onClick={handleSave}
            aria-label="Zapisz klucz API"
            data-tip="Zapisz"
          >
            <Icon name="check" size={16} />
          </button>
          {storedKey ? (
            <button
              type="button"
              className="icon-btn icon-btn--small"
              aria-label="Usuń zapisany klucz API"
              data-tip="Usuń klucz"
              onClick={handleDelete}
            >
              <Icon name="trash" size={16} />
            </button>
          ) : (
            <button
              type="button"
              className="icon-btn icon-btn--small"
              onClick={handleOpenAiStudio}
              aria-label="Pobierz bezpłatny klucz w Google AI Studio (otwiera stronę zewnętrzną)"
              data-tip="Pobierz bezpłatny klucz"
            >
              <Icon name="link" size={16} />
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
});
