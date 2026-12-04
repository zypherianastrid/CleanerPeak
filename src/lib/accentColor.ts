export interface AccentTokenSet {
  accent: string;
  accentHover: string;
  accentFg: string;
  accentTint: string;
  accentGlow: string;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function normalizeHex(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const r = cleaned[0]!;
    const g = cleaned[1]!;
    const b = cleaned[2]!;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toLowerCase()}`;
  }
  return null;
}

export function hexToRgb(hex: string): [number, number, number] {
  const norm = normalizeHex(hex) ?? "#2dd4a7";
  return [
    parseInt(norm.slice(1, 3), 16),
    parseInt(norm.slice(3, 5), 16),
    parseInt(norm.slice(5, 7), 16),
  ];
}

export function rgbToHex(r: number, g: number, b: number): string {
  return (
    "#" +
    [clampByte(r), clampByte(g), clampByte(b)].map((x) => x.toString(16).padStart(2, "0")).join("")
  );
}

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rf = r / 255;
  const gf = g / 255;
  const bf = b / 255;
  const max = Math.max(rf, gf, bf);
  const min = Math.min(rf, gf, bf);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rf) {
      h = (gf - bf) / d + (gf < bf ? 6 : 0);
    } else if (max === gf) {
      h = (bf - rf) / d + 2;
    } else {
      h = (rf - gf) / d + 4;
    }
    h /= 6;
  }

  return [h * 360, s * 100, l * 100];
}

export function hslToRgb(hDeg: number, sPct: number, lPct: number): [number, number, number] {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  const s = Math.max(0, Math.min(100, sPct)) / 100;
  const l = Math.max(0, Math.min(100, lPct)) / 100;

  if (s === 0) {
    const v = clampByte(l * 255);
    return [v, v, v];
  }

  const hue2rgb = (p: number, q: number, tInput: number) => {
    let t = tInput;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };

  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    clampByte(hue2rgb(p, q, h + 1 / 3) * 255),
    clampByte(hue2rgb(p, q, h) * 255),
    clampByte(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const lin = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!;
}

export function contrastRatio(
  rgbA: [number, number, number],
  rgbB: [number, number, number],
): number {
  const lA = relativeLuminance(rgbA);
  const lB = relativeLuminance(rgbB);
  const lighter = Math.max(lA, lB);
  const darker = Math.min(lA, lB);
  return (lighter + 0.05) / (darker + 0.05);
}

function mixRgb(
  base: [number, number, number],
  tint: [number, number, number],
  ratio: number,
): [number, number, number] {
  return [
    clampByte(base[0] * (1 - ratio) + tint[0] * ratio),
    clampByte(base[1] * (1 - ratio) + tint[1] * ratio),
    clampByte(base[2] * (1 - ratio) + tint[2] * ratio),
  ];
}

export function buildAccessibleAccentTokens(
  baseHex: string,
  resolvedTheme: "dark" | "light",
): AccentTokenSet {
  const [h, sRaw, lRaw] = rgbToHsl(...hexToRgb(baseHex));
  const sat = Math.max(42, Math.min(84, sRaw < 18 ? 62 : sRaw));

  if (resolvedTheme === "dark") {
    const darkSurface: [number, number, number] = [18, 22, 27];
    let light = Math.max(54, Math.min(74, lRaw));
    let rgb = hslToRgb(h, sat, light);
    let tintRgb = mixRgb(darkSurface, rgb, 0.16);

    while (contrastRatio(rgb, tintRgb) < 6.0 && light < 86) {
      light += 2;
      rgb = hslToRgb(h, sat, light);
      tintRgb = mixRgb(darkSurface, rgb, 0.16);
    }

    const hoverRgb = hslToRgb(h, sat, Math.min(88, light + 6));
    const darkFg: [number, number, number] = [4, 32, 26];
    const whiteFg: [number, number, number] = [255, 255, 255];
    const accentFg = contrastRatio(rgb, darkFg) >= 4.8 ? "#04201a" : "#ffffff";
    const accentFgRgb = accentFg === "#04201a" ? darkFg : whiteFg;
    if (contrastRatio(rgb, accentFgRgb) < 4.6) {
      // Fall back safely to #04201a on raised lightness
      rgb = hslToRgb(h, sat, Math.max(light, 68));
    }

    return {
      accent: rgbToHex(...rgb),
      accentHover: rgbToHex(...hoverRgb),
      accentFg: contrastRatio(rgb, darkFg) >= 4.8 ? "#04201a" : "#ffffff",
      accentTint: rgbToHex(...tintRgb),
      accentGlow: `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.25)`,
    };
  }

  // Light theme: text accent sits on #f4f7f6 and pale tint, white text sits inside solid buttons
  const lightCanvas: [number, number, number] = [244, 247, 246];
  const pureWhite: [number, number, number] = [255, 255, 255];
  let light = Math.min(34, Math.max(18, lRaw));
  let rgb = hslToRgb(h, sat, light);
  let tintRgb = mixRgb(pureWhite, hslToRgb(h, sat, 62), 0.16);

  while (
    (contrastRatio(rgb, tintRgb) < 5.2 ||
      contrastRatio(rgb, lightCanvas) < 5.2 ||
      contrastRatio(rgb, pureWhite) < 5.2) &&
    light > 14
  ) {
    light -= 2;
    rgb = hslToRgb(h, sat, light);
    tintRgb = mixRgb(pureWhite, hslToRgb(h, sat, 62), 0.16);
  }

  const hoverRgb = hslToRgb(h, sat, Math.max(12, light - 5));

  return {
    accent: rgbToHex(...rgb),
    accentHover: rgbToHex(...hoverRgb),
    accentFg: "#ffffff",
    accentTint: rgbToHex(...tintRgb),
    accentGlow: `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.22)`,
  };
}
