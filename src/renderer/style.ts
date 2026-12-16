import { Platform, type TextStyle as RNTextStyle, type ViewStyle as RNViewStyle, type DimensionValue } from 'react-native';

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type ViewStyle = Mutable<RNViewStyle>;
type TextStyle = Mutable<RNTextStyle>;
import type { Theme, UINode } from '../surface/types';
import { fontStyle } from './fonts';

const TOKENS = ['background', 'surface', 'text', 'muted', 'accent', 'accentText', 'border', 'success', 'warning', 'danger'] as const;

export function color(value: unknown, theme: Theme, fallback?: string): string | undefined {
  if (typeof value !== 'string') return fallback;
  if ((TOKENS as readonly string[]).includes(value)) return theme[value as (typeof TOKENS)[number]];
  return value;
}

const JUSTIFY = { start: 'flex-start', center: 'center', end: 'flex-end', between: 'space-between', around: 'space-around', evenly: 'space-evenly' } as const;
const ALIGN = { start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch', baseline: 'baseline' } as const;

const num = (v: unknown): number | undefined => (typeof v === 'number' ? v : undefined);
const dim = (v: unknown): DimensionValue | undefined => (typeof v === 'number' ? v : typeof v === 'string' ? (v as DimensionValue) : undefined);

export function layoutStyle(n: UINode): ViewStyle {
  const s: ViewStyle = {};
  if (num(n.flex) !== undefined) s.flex = n.flex as number;
  if (typeof n.alignSelf === 'string') s.alignSelf = ALIGN[n.alignSelf as keyof typeof ALIGN] as ViewStyle['alignSelf'];
  if (num(n.margin) !== undefined) s.margin = n.margin as number;
  if (num(n.marginX) !== undefined) s.marginHorizontal = n.marginX as number;
  if (num(n.marginY) !== undefined) s.marginVertical = n.marginY as number;
  if (num(n.marginTop) !== undefined) s.marginTop = n.marginTop as number;
  if (num(n.marginBottom) !== undefined) s.marginBottom = n.marginBottom as number;
  if (num(n.marginLeft) !== undefined) s.marginLeft = n.marginLeft as number;
  if (num(n.marginRight) !== undefined) s.marginRight = n.marginRight as number;
  if (dim(n.width) !== undefined) s.width = dim(n.width);
  if (dim(n.height) !== undefined) s.height = dim(n.height);
  if (num(n.minHeight) !== undefined) s.minHeight = n.minHeight as number;
  if (num(n.maxWidth) !== undefined) s.maxWidth = n.maxWidth as number;
  if (num(n.minWidth) !== undefined) s.minWidth = n.minWidth as number;
  if (num(n.maxHeight) !== undefined) s.maxHeight = n.maxHeight as number;
  if (num(n.opacity) !== undefined) s.opacity = n.opacity as number;
  return s;
}

export function boxStyle(n: UINode, theme: Theme): ViewStyle {
  const s: ViewStyle = { ...layoutStyle(n) };
  s.flexDirection = n.direction === 'row' ? 'row' : 'column';
  if (num(n.gap) !== undefined) s.gap = n.gap as number;
  if (num(n.padding) !== undefined) s.padding = n.padding as number;
  if (num(n.paddingX) !== undefined) s.paddingHorizontal = n.paddingX as number;
  if (num(n.paddingY) !== undefined) s.paddingVertical = n.paddingY as number;
  if (num(n.paddingTop) !== undefined) s.paddingTop = n.paddingTop as number;
  if (num(n.paddingBottom) !== undefined) s.paddingBottom = n.paddingBottom as number;
  if (num(n.paddingLeft) !== undefined) s.paddingLeft = n.paddingLeft as number;
  if (num(n.paddingRight) !== undefined) s.paddingRight = n.paddingRight as number;
  if (n.background) s.backgroundColor = color(n.background, theme);
  if (num(n.radius) !== undefined) s.borderRadius = n.radius as number;
  if (num(n.borderWidth) !== undefined) s.borderWidth = n.borderWidth as number;
  if (n.borderColor) s.borderColor = color(n.borderColor, theme);
  else if (num(n.borderWidth)) s.borderColor = theme.border;
  if (typeof n.align === 'string') s.alignItems = ALIGN[n.align as keyof typeof ALIGN] as ViewStyle['alignItems'];
  if (typeof n.justify === 'string') s.justifyContent = JUSTIFY[n.justify as keyof typeof JUSTIFY];
  if (n.wrap) s.flexWrap = 'wrap';
  if (n.shadow === 'soft' || n.shadow === 'lifted') Object.assign(s, shadow(n.shadow === 'lifted' ? 2 : 1));
  return s;
}

export function shadow(level: 1 | 2): ViewStyle {
  return {
    shadowColor: '#000',
    shadowOpacity: level === 2 ? 0.16 : 0.07,
    shadowRadius: level === 2 ? 14 : 6,
    shadowOffset: { width: 0, height: level === 2 ? 6 : 2 },
    elevation: level === 2 ? 6 : 2,
  };
}

/** Font family for a theme or node font name (built-in or downloaded). */
export function fontFamily(font: string | undefined, weight?: string | number): TextStyle {
  const f = fontStyle(font, weight);
  const out: TextStyle = {};
  if (f.fontFamily) out.fontFamily = f.fontFamily;
  if (f.fontWeight) out.fontWeight = f.fontWeight;
  return out;
}

const WEIGHT: Record<string, TextStyle['fontWeight']> = { regular: '400', medium: '500', semibold: '600', bold: '700', heavy: '800' };

const VARIANTS: Record<string, TextStyle & { muted?: boolean }> = {
  display: { fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -0.6 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '700', letterSpacing: -0.3 },
  headline: { fontSize: 19, lineHeight: 25, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 23 },
  callout: { fontSize: 15, lineHeight: 21 },
  caption: { fontSize: 13, lineHeight: 18, muted: true },
  label: { fontSize: 12, lineHeight: 16, fontWeight: '600', letterSpacing: 1.1, textTransform: 'uppercase', muted: true },
  mono: { fontSize: 13, lineHeight: 18 },
};

export function textStyle(n: UINode, theme: Theme, struck = false): TextStyle {
  const variant = typeof n.variant === 'string' ? n.variant : 'body';
  const { muted, ...base } = VARIANTS[variant] ?? VARIANTS.body;
  const s: TextStyle = { ...base, ...(layoutStyle(n) as TextStyle) };
  s.color = color(n.color, theme) ?? (muted ? theme.muted : theme.text);
  if (typeof n.size === 'number') {
    s.fontSize = n.size;
    s.lineHeight = Math.round(n.size * 1.35);
  }
  if (typeof n.weight === 'string') s.fontWeight = WEIGHT[n.weight];
  const font = typeof n.font === 'string' ? n.font : variant === 'mono' ? 'mono' : theme.font;
  const f = fontStyle(font, s.fontWeight ?? 400);
  if (f.fontFamily) s.fontFamily = f.fontFamily;
  s.fontWeight = f.fontWeight ?? (f.fontFamily ? undefined : s.fontWeight);
  if (typeof n.align === 'string') s.textAlign = n.align as TextStyle['textAlign'];
  if (n.italic) s.fontStyle = 'italic';
  if (struck) {
    s.textDecorationLine = 'line-through';
    s.color = theme.muted;
  }
  return s;
}
