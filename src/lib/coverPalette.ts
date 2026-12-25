import { rgbToHex } from "./color";

/**
 * Dominant colours of a track cover. Feeds the "Z okładki" theme, which turns
 * them into a readable palette (see `paletteFromCover` in themes.ts).
 */
export interface CoverPalette {
  primary: string;
  secondary: string;
  tertiary: string;
}

export const DEFAULT_COVER_PALETTE: CoverPalette = {
  primary: "#5d6f9d",
  secondary: "#c88c68",
  tertiary: "#171a2e",
};

interface ColorBucket {
  red: number;
  green: number;
  blue: number;
  count: number;
}

interface RGBColor {
  red: number;
  green: number;
  blue: number;
}

const PALETTE_SAMPLE_SIZE = 32;
const MAX_PALETTE_CACHE_SIZE = 24;
const paletteCache = new Map<string, CoverPalette>();

function colorDistance(first: RGBColor, second: RGBColor): number {
  return Math.sqrt(
    (first.red - second.red) ** 2 +
      (first.green - second.green) ** 2 +
      (first.blue - second.blue) ** 2,
  );
}

function createPalette(colors: RGBColor[]): CoverPalette {
  const [first, second = first, third = second] = colors.map((color) =>
    rgbToHex({ r: color.red, g: color.green, b: color.blue }),
  );
  return {
    primary: first,
    secondary: second,
    tertiary: third,
  };
}

/**
 * Reduces a small RGBA image to three separated representative colors.
 * Kept independent from the DOM so the color logic can be tested cheaply.
 */
export function paletteFromPixels(
  pixels: Uint8ClampedArray,
): CoverPalette {
  const buckets = new Map<number, ColorBucket>();

  for (let index = 0; index + 3 < pixels.length; index += 4) {
    const alpha = pixels[index + 3];
    if (alpha < 96) continue;

    const red = pixels[index];
    const green = pixels[index + 1];
    const blue = pixels[index + 2];
    const brightness = (red + green + blue) / 3;
    if (brightness < 12) continue;

    const quantizedRed = Math.min(255, Math.round(red / 24) * 24);
    const quantizedGreen = Math.min(255, Math.round(green / 24) * 24);
    const quantizedBlue = Math.min(255, Math.round(blue / 24) * 24);
    const key =
      (quantizedRed << 16) | (quantizedGreen << 8) | quantizedBlue;
    const bucket = buckets.get(key) ?? {
      red: 0,
      green: 0,
      blue: 0,
      count: 0,
    };

    bucket.red += red;
    bucket.green += green;
    bucket.blue += blue;
    bucket.count += 1;
    buckets.set(key, bucket);
  }

  const candidates = [...buckets.values()]
    .sort((first, second) => second.count - first.count)
    .map((bucket) => ({
      red: bucket.red / bucket.count,
      green: bucket.green / bucket.count,
      blue: bucket.blue / bucket.count,
    }));
  const colors: RGBColor[] = [];

  for (const candidate of candidates) {
    if (
      colors.length === 0 ||
      colors.every((selected) => colorDistance(selected, candidate) > 42)
    ) {
      colors.push(candidate);
    }
    if (colors.length === 3) break;
  }

  return colors.length === 0 ? DEFAULT_COVER_PALETTE : createPalette(colors);
}

function cachePalette(url: string, palette: CoverPalette): void {
  if (paletteCache.has(url)) paletteCache.delete(url);
  paletteCache.set(url, palette);
  if (paletteCache.size <= MAX_PALETTE_CACHE_SIZE) return;
  const oldestUrl = paletteCache.keys().next().value;
  if (oldestUrl) paletteCache.delete(oldestUrl);
}

export function extractCoverPalette(
  url: string,
): Promise<CoverPalette> {
  const cached = paletteCache.get(url);
  if (cached) return Promise.resolve(cached);
  if (typeof Image === "undefined" || typeof document === "undefined") {
    return Promise.resolve(DEFAULT_COVER_PALETTE);
  }

  return new Promise((resolve) => {
    const image = new Image();
    image.decoding = "async";
    image.crossOrigin = "anonymous";

    const finish = (palette: CoverPalette) => {
      image.onload = null;
      image.onerror = null;
      cachePalette(url, palette);
      resolve(palette);
    };

    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = PALETTE_SAMPLE_SIZE;
      canvas.height = PALETTE_SAMPLE_SIZE;
      const context = canvas.getContext("2d", {
        willReadFrequently: true,
      });

      if (!context) {
        finish(DEFAULT_COVER_PALETTE);
        return;
      }

      try {
        context.drawImage(
          image,
          0,
          0,
          PALETTE_SAMPLE_SIZE,
          PALETTE_SAMPLE_SIZE,
        );
        finish(
          paletteFromPixels(
            context.getImageData(
              0,
              0,
              PALETTE_SAMPLE_SIZE,
              PALETTE_SAMPLE_SIZE,
            ).data,
          ),
        );
      } catch {
        // Cross-origin images without CORS headers cannot be sampled.
        finish(DEFAULT_COVER_PALETTE);
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
    image.onerror = () => finish(DEFAULT_COVER_PALETTE);
    image.src = url;
  });
}
