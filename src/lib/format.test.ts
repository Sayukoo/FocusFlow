import { describe, expect, it } from "vitest";
import { cssUrl, escapeTex } from "./format";

/** The behaviour `cssUrl` had before it gained a fast path: encode everything. */
function referenceCssUrl(url: string): string {
  return `url("${encodeURI(url).replace(
    /["'()\\]/g,
    (char) => `%${char.charCodeAt(0).toString(16).padStart(2, "0")}`,
  )}")`;
}

describe("cssUrl", () => {
  const samples = [
    "https://example.com/art.jpg",
    "https://example.com/a b.jpg",
    "https://example.com/art(1).jpg",
    "https://example.com/art\"x\".jpg",
    "https://example.com/art\\x.jpg",
    "https://example.com/caf\u00e9.jpg",
    "covers/local-file.jpg",
    "C:\\Users\\me\\cover.jpg",
    "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==",
    "data:image/svg+xml,<svg><rect/></svg>",
    "assetProtocol:localhost/cover",
    "",
  ];

  it("matches the escape-everything reference for every sample", () => {
    for (const sample of samples) {
      expect(cssUrl(sample), sample).toBe(referenceCssUrl(sample));
    }
  });

  it("leaves plain base64 data URLs untouched (the fast path)", () => {
    // The hot path: 50-200 KB thumbnails, one per visible track, re-evaluated
    // on every render. Escaping must not rewrite them.
    const base64 =
      "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAH/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAEFAqf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/AYf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/AYf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAY/Aqf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/IV//2gAMAwEAAgADAAAAEP/EABQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQMBAT8QH//EABQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQIBAT8QH//EABQQAQAAAAAAAAAAAAAAAAAAABD/2gAIAQEAAT8QH//Z";
    expect(cssUrl(base64)).toBe(`url("${base64}")`);
  });

  it("does not double-encode an already percent-encoded data URL", () => {
    // The old implementation ran `encodeURI` unconditionally, turning `%3C`
    // into `%253C` — the browser then decoded it back to the literal text
    // `%3C`, corrupting the image. Already-encoded data URLs are left alone.
    const encoded = "data:image/svg+xml,%3Csvg%3E%3C/svg%3E";
    expect(cssUrl(encoded)).toBe(`url("${encoded}")`);
    expect(cssUrl(encoded)).not.toContain("%253C");
  });

  it("still escapes characters that would break out of the CSS string", () => {
    expect(cssUrl('a");b')).toBe('url("a%22%29;b")');
    expect(cssUrl("a)b")).toBe('url("a%29b")');
  });

  it("keeps the value parseable as a single url() token", () => {
    // The original failure mode: an unescaped `)` or newline made React drop
    // the whole background-image declaration silently.
    for (const sample of samples) {
      const out = cssUrl(sample);
      expect(out.startsWith('url("')).toBe(true);
      expect(out.endsWith('")')).toBe(true);
      expect(out.slice(5, -2)).not.toContain('"');
    }
  });
});

describe("escapeTex", () => {
  it("escapes KaTeX syntax characters", () => {
    expect(escapeTex("a_b{c}d$e&f#g^h~i%j")).toBe(
      "a\\_b\\{c\\}d\\$e\\&f\\#g\\^h\\~i\\%j",
    );
  });

  it("escapes backslashes", () => {
    expect(escapeTex("a\\b")).toBe("a\\\\b");
  });

  it("leaves ordinary text alone", () => {
    expect(escapeTex("Napisz raport kwartalny")).toBe(
      "Napisz raport kwartalny",
    );
  });
});
