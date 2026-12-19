/**
 * Escapes the characters KaTeX treats as syntax so arbitrary user data (track
 * titles, Windows paths, …) can be embedded in a `\text{...}` tooltip without
 * producing a parse error. Duplicated in several components before; kept here
 * as the single source of truth.
 */
export function escapeTex(value: string): string {
  return value.replace(/([\\{}$&#^_~%])/g, "\\$1");
}

/**
 * Matches anything `cssUrl` would actually have to change: a character that
 * breaks out of a CSS string, a percent-unsafe byte, or a `data:` URL whose
 * payload could be re-interpreted. Thumbnails are routinely 50–200 KB base64
 * `data:` strings and `cssUrl` runs inline in render bodies for every visible
 * track, so `encodeURI` (a full string copy) used to re-encode megabytes on
 * every timer tick. The overwhelmingly common case needs no rewriting at all.
 */
const NEEDS_ESCAPE =
  /["'()\\\n\r<>{}|^`]|[^!-~]|^(?!data:)[a-z][a-z0-9+.-]*:/i;

const ESCAPED = /["'()\\]/g;

/**
 * Escapes a URL for safe interpolation into a CSS `url("…")` value. React
 * swallows CSS parse errors, so an unescaped `)` / `\` / newline silently
 * dropped the whole background-image declaration.
 */
export function cssUrl(url: string): string {
  if (!NEEDS_ESCAPE.test(url)) return `url("${url}")`;
  return `url("${encodeURI(url).replace(
    ESCAPED,
    (char) => `%${char.charCodeAt(0).toString(16).padStart(2, "0")}`,
  )}")`;
}
