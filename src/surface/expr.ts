import type { Condition } from './types';

export type Var = { value: unknown; path?: string };
export type Scope = { state: Record<string, unknown>; vars: Record<string, Var> };

export const FILTERS = [
  'count', 'length', 'sum', 'countTrue', 'countFalse', 'upper', 'lower',
  'percent', 'fixed', 'default', 'date', 'time', 'not', 'json',
] as const;

export function tokens(path: string): string[] {
  return path.trim().split('.').filter((t) => t.length > 0);
}

export function getIn(value: unknown, keys: string[]): unknown {
  let cur: unknown = value;
  for (const key of keys) {
    if (cur == null) return undefined;
    if (Array.isArray(cur)) cur = cur[Number(key)];
    else if (typeof cur === 'object') cur = (cur as Record<string, unknown>)[key];
    else return undefined;
  }
  return cur;
}

/** Read a path such as "state.tasks", "item.title" or "group.key". */
export function resolvePath(path: string, scope: Scope): unknown {
  const [head, ...rest] = tokens(path);
  if (head === 'state') return getIn(scope.state, rest);
  const v = head ? scope.vars[head] : undefined;
  return v ? getIn(v.value, rest) : undefined;
}

/** Convert a writable path into an absolute state path ("state.tasks.3.done"), or null. */
export function absolutePath(path: string, scope: Scope): string | null {
  const [head, ...rest] = tokens(path);
  if (head === 'state') return ['state', ...rest].join('.');
  const v = head ? scope.vars[head] : undefined;
  if (v && v.path) return [v.path, ...rest].join('.');
  return null;
}

function toNumber(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

function applyFilter(value: unknown, filter: string): unknown {
  const i = filter.indexOf(':');
  const name = (i < 0 ? filter : filter.slice(0, i)).trim();
  const arg = i < 0 ? '' : filter.slice(i + 1).trim();
  const arr = Array.isArray(value) ? value : [];
  const field = (x: unknown) => (arg ? getIn(x, tokens(arg)) : x);
  switch (name) {
    case 'count':
    case 'length':
      return Array.isArray(value) ? value.length : typeof value === 'string' ? value.length : 0;
    case 'sum':
      return arr.reduce((a: number, x) => a + toNumber(field(x)), 0);
    case 'countTrue':
      return arr.filter((x) => Boolean(field(x))).length;
    case 'countFalse':
      return arr.filter((x) => !field(x)).length;
    case 'upper':
      return display(value).toUpperCase();
    case 'lower':
      return display(value).toLowerCase();
    case 'percent':
      return `${Math.round(toNumber(value) * 100)}%`;
    case 'fixed':
      return toNumber(value).toFixed(arg ? Number(arg) : 0);
    case 'default':
      return value == null || value === '' ? arg : value;
    case 'date': {
      const d = new Date(value as string | number);
      return isNaN(d.getTime()) ? '' : d.toLocaleDateString();
    }
    case 'time': {
      const d = new Date(value as string | number);
      return isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    case 'not':
      return !value;
    case 'json':
      return JSON.stringify(value);
    default:
      return value;
  }
}

export function display(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

/** Split "a.b | sum:price | fixed:2" into its path/literal and filters. */
export function parseExpr(expr: string): { head: string; filters: string[] } {
  const [head, ...filters] = expr.split('|').map((s) => s.trim());
  return { head: head ?? '', filters };
}

export function isLiteral(head: string): boolean {
  return /^'.*'$/.test(head) || /^-?\d+(\.\d+)?$/.test(head) || head === 'true' || head === 'false';
}

export function evalExpr(expr: string, scope: Scope): unknown {
  const { head, filters } = parseExpr(expr);
  let v: unknown;
  if (/^'.*'$/.test(head)) v = head.slice(1, -1);
  else if (/^-?\d+(\.\d+)?$/.test(head)) v = Number(head);
  else if (head === 'true' || head === 'false') v = head === 'true';
  else v = resolvePath(head, scope);
  for (const f of filters) v = applyFilter(v, f);
  return v;
}

export const TEMPLATE_RE = /\{\{\s*([^}]+?)\s*\}\}/g;

/** "{{x}}" alone returns the raw value; mixed text returns a string. */
export function interpolate(value: unknown, scope: Scope): unknown {
  if (typeof value !== 'string') return value;
  const whole = value.match(/^\{\{\s*([^}]+?)\s*\}\}$/);
  if (whole) return evalExpr(whole[1], scope);
  return value.replace(TEMPLATE_RE, (_m, e: string) => display(evalExpr(e, scope)));
}

export function makeId(): string {
  return Math.random().toString(36).slice(2, 10);
}

/** Resolve refs, generated values and templates anywhere inside a JSON value. */
export function resolveValue(value: unknown, scope: Scope): unknown {
  if (typeof value === 'string') return interpolate(value, scope);
  if (Array.isArray(value)) return value.map((v) => resolveValue(v, scope));
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj);
    if (keys.length === 1 && keys[0] === '$' && typeof obj.$ === 'string') return resolvePath(obj.$, scope);
    if (keys.length === 1 && keys[0] === '$fn') return obj.$fn === 'now' ? Date.now() : makeId();
    const out: Record<string, unknown> = {};
    for (const k of keys) out[k] = resolveValue(obj[k], scope);
    return out;
  }
  return value;
}

function isEmpty(v: unknown): boolean {
  return v == null || v === '' || (Array.isArray(v) && v.length === 0);
}

export function test(cond: Condition | undefined, scope: Scope): boolean {
  if (!cond) return true;
  const v = cond.path ? resolvePath(cond.path, scope) : undefined;
  const r = (x: unknown) => resolveValue(x, scope);
  if ('equals' in cond && v !== r(cond.equals)) return false;
  if ('notEquals' in cond && v === r(cond.notEquals)) return false;
  if (cond.in && !cond.in.map(r).includes(v)) return false;
  if (cond.truthy !== undefined && Boolean(v) !== cond.truthy) return false;
  if (cond.empty !== undefined && isEmpty(v) !== cond.empty) return false;
  if ('gt' in cond && !(toNumber(v) > toNumber(r(cond.gt)))) return false;
  if ('gte' in cond && !(toNumber(v) >= toNumber(r(cond.gte)))) return false;
  if ('lt' in cond && !(toNumber(v) < toNumber(r(cond.lt)))) return false;
  if ('lte' in cond && !(toNumber(v) <= toNumber(r(cond.lte)))) return false;
  if ('contains' in cond) {
    const needle = display(r(cond.contains)).toLowerCase();
    if (needle && !display(v).toLowerCase().includes(needle)) return false;
  }
  if (cond.all && !cond.all.every((c) => test(c, scope))) return false;
  if (cond.any && !cond.any.some((c) => test(c, scope))) return false;
  if (cond.not && test(cond.not, scope)) return false;
  return true;
}
