/** A JSON reference to a value in state or a list variable: { "$": "state.draft" }. */
export type Ref = { $: string };
/** A generated value: { "$fn": "id" } or { "$fn": "now" }. */
export type FnRef = { $fn: 'id' | 'now' };

export interface Condition {
  path?: string;
  equals?: unknown;
  notEquals?: unknown;
  in?: unknown[];
  truthy?: boolean;
  empty?: boolean;
  gt?: unknown;
  gte?: unknown;
  lt?: unknown;
  lte?: unknown;
  contains?: unknown;
  all?: Condition[];
  any?: Condition[];
  not?: Condition;
}

type Guarded = { when?: Condition };
export type Action =
  | ({ type: 'set'; path: string; value: unknown } & Guarded)
  | ({ type: 'toggle'; path: string } & Guarded)
  | ({ type: 'increment'; path: string; by?: number } & Guarded)
  | ({ type: 'append'; path: string; value: unknown } & Guarded)
  | ({ type: 'remove'; path: string; where?: Condition } & Guarded)
  | ({ type: 'toast'; message: string } & Guarded)
  | ({ type: 'sequence'; actions: Action[] } & Guarded);

export type ActionSpec = Action | Action[];

export interface UINode {
  type: string;
  id?: string;
  visible?: Condition;
  [key: string]: unknown;
}

export interface Theme {
  scheme: 'light' | 'dark';
  background: string;
  surface: string;
  text: string;
  muted: string;
  accent: string;
  accentText: string;
  border: string;
  success: string;
  warning: string;
  danger: string;
  /** A built-in family (system, serif, mono, rounded) or a family declared in `fonts`. */
  font: string;
  radius: number;
  /** Fonts the app downloads before showing the surface: family → URL, or family → { weight → URL }. */
  fonts?: FontSources;
}

export type FontSources = Record<string, string | Record<string, string>>;

export interface Surface {
  version: 1;
  id: string;
  title?: string;
  stateVersion?: string | number;
  layout?: 'scroll' | 'fixed';
  theme?: Partial<Theme>;
  state?: Record<string, unknown>;
  root: UINode;
}

export type State = Record<string, unknown>;

export const DEFAULT_THEME: Theme = {
  scheme: 'light',
  background: '#F7F6F3',
  surface: '#FFFFFF',
  text: '#1C1B19',
  muted: '#77736B',
  accent: '#2F4FA8',
  accentText: '#FFFFFF',
  border: '#E4E0D8',
  success: '#2E7D4F',
  warning: '#B7791F',
  danger: '#B42318',
  font: 'system',
  radius: 12,
};

export function resolveTheme(theme?: Partial<Theme>): Theme {
  return { ...DEFAULT_THEME, ...(theme ?? {}) };
}
