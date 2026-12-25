import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/figtree/index.css";
import "@fontsource-variable/outfit/index.css";
import App from "./App";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { loadPreferences } from "./lib/preferences";
import { applyPalette, resolvePalette, resolveThemeId } from "./lib/themes";
import "./styles.css";

// Before the first paint, so the chosen theme does not flash in.
applyPalette(resolvePalette(resolveThemeId(loadPreferences().theme), null, null));

// Polish letters live in a font file of their own, which would otherwise load
// with the first word that needs it and make that word jump.
void document.fonts?.load('1em "Figtree Variable"', "łąśż");

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
