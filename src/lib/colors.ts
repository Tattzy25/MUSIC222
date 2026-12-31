export type RGB = [number, number, number];
export type ColorTriplet = [string, string, string];

// Bright, happy fallback palettes (zero navy, zero purple, zero burgundy)
const HAPPY_FALLBACKS: ColorTriplet[] = [
  ['#FF6B6B', '#FFD93D', '#6BCB77'],
  ['#FF8E53', '#FFCA3A', '#4ECDC4'],
  ['#FF6B9D', '#FFC75F', '#45E3C2'],
  ['#00D2FF', '#6EFFC1', '#FFE66D'],
  ['#FF7A59', '#FFD166', '#56E39F'],
  ['#FF5E7E', '#FFA45B', '#F9F871'],
];

function parseHexToRgb(hex: string): RGB | null {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean) && !/^[0-9a-fA-F]{3}$/.test(clean)) return null;
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const hn = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hn < 60) [r, g, b] = [c, x, 0];
  else if (hn < 120) [r, g, b] = [x, c, 0];
  else if (hn < 180) [r, g, b] = [0, c, x];
  else if (hn < 240) [r, g, b] = [0, x, c];
  else if (hn < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (v: number) =>
    Math.round(Math.max(0, Math.min(1, v + m)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

// Reject navy blue, purple/violet/indigo SaaS hues, and dark burgundy/wine hues.
function isHappyColor(hex: string): boolean {
  const rgb = parseHexToRgb(hex);
  if (!rgb) return false;
  const [h, s, l] = rgbToHsl(rgb);
  if (l < 0.42 || s < 0.35) return false; // Skip dark or muddy colors
  if (h >= 218 && h <= 318) return false; // Skip navy, indigo, SaaS purple, violet, magenta-purple
  if ((h >= 318 || h <= 12) && l < 0.56) return false; // Skip burgundy, wine, dark crimson
  return true;
}

function brightenHappyColor(hex: string): string {
  const rgb = parseHexToRgb(hex);
  if (!rgb) return HAPPY_FALLBACKS[0][0];
  const [h, s, l] = rgbToHsl(rgb);
  return hslToHex(h, Math.min(0.95, Math.max(0.68, s)), Math.min(0.68, Math.max(0.55, l)));
}

export function pickHappyTriplet(rawColors: string[] | undefined, seed = 0): ColorTriplet {
  const fallback = HAPPY_FALLBACKS[Math.abs(seed) % HAPPY_FALLBACKS.length];
  const kept: string[] = [];

  if (Array.isArray(rawColors)) {
    for (const c of rawColors) {
      if (typeof c === 'string' && isHappyColor(c)) {
        const bright = brightenHappyColor(c);
        if (!kept.includes(bright)) kept.push(bright);
      }
    }
  }

  for (const fb of fallback) {
    if (kept.length >= 3) break;
    if (!kept.includes(fb)) kept.push(fb);
  }

  return [kept[0], kept[1] ?? fallback[1], kept[2] ?? fallback[2]];
}

export function hexToRgbArray(hex: string): RGB {
  return parseHexToRgb(hex) ?? [255, 160, 80];
}
