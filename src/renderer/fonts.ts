import * as Font from 'expo-font';
import { Platform } from 'react-native';
import type { FontSources } from '../surface/types';

/** Families downloaded for the current surfaces, with the weights each one has. */
const families = new Map<string, number[]>();

const key = (family: string, weight: number) => `${family}__${weight}`;

/** Download the fonts a surface declares. Resolves when they are usable (or failed: text then falls back to the system font). */
export async function loadFonts(fonts: FontSources | undefined): Promise<void> {
  if (!fonts) return;
  const toLoad: Record<string, string> = {};
  for (const [family, src] of Object.entries(fonts)) {
    const byWeight = typeof src === 'string' ? { '400': src } : src;
    const weights: number[] = [];
    for (const [w, url] of Object.entries(byWeight)) {
      const k = key(family, Number(w));
      if (!Font.isLoaded(k)) toLoad[k] = url;
      weights.push(Number(w));
    }
    families.set(family, weights.sort((a, b) => a - b));
  }
  if (Object.keys(toLoad).length === 0) return;
  try {
    await Font.loadAsync(toLoad);
  } catch (e) {
    console.warn('[surface] font download failed', e);
  }
}

const WEIGHTS: Record<string, number> = { regular: 400, medium: 500, semibold: 600, bold: 700, heavy: 800 };

/**
 * Pick the font file for a family and weight. Downloaded families have one file per weight, so the weight
 * selects the file (closest available) and fontWeight is cleared, otherwise iOS would ignore the family.
 */
export function fontStyle(font: string | undefined, weight?: string | number): { fontFamily?: string; fontWeight?: '400' | '500' | '600' | '700' | '800' } {
  const w = typeof weight === 'number' ? weight : weight ? Number(weight) || WEIGHTS[weight] || 400 : 400;
  const asWeight = String(Math.round(w / 100) * 100) as '400';
  const custom = font ? families.get(font) : undefined;
  if (custom && font && Font.isLoaded(key(font, custom[0]))) {
    const best = custom.reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a));
    return { fontFamily: key(font, best), fontWeight: undefined };
  }
  const family =
    font === 'serif' ? Platform.select({ ios: 'Georgia', default: 'serif' })
    : font === 'mono' ? Platform.select({ ios: 'Menlo', default: 'monospace' })
    : font === 'rounded' ? Platform.select({ ios: 'ui-rounded', default: undefined })
    : undefined;
  return { fontFamily: family, fontWeight: weight === undefined ? undefined : asWeight };
}
