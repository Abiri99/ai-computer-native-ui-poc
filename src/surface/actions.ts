import { absolutePath, getIn, interpolate, display, resolveValue, test, tokens, type Scope } from './expr';
import type { Action, ActionSpec, State } from './types';

export interface ActionResult {
  state: State;
  toasts: string[];
  errors: string[];
}

function setIn(obj: unknown, keys: string[], value: unknown): unknown {
  if (keys.length === 0) return value;
  const [k, ...rest] = keys;
  if (Array.isArray(obj)) {
    const copy = obj.slice();
    copy[Number(k)] = setIn(copy[Number(k)], rest, value);
    return copy;
  }
  const base = obj && typeof obj === 'object' ? (obj as Record<string, unknown>) : {};
  return { ...base, [k]: setIn(base[k], rest, value) };
}

function removeIn(obj: unknown, keys: string[]): unknown {
  if (keys.length === 0) return obj;
  const [k, ...rest] = keys;
  if (rest.length === 0) {
    if (Array.isArray(obj)) return obj.filter((_, i) => i !== Number(k));
    if (obj && typeof obj === 'object') {
      const { [k]: _gone, ...others } = obj as Record<string, unknown>;
      return others;
    }
    return obj;
  }
  if (Array.isArray(obj)) {
    const copy = obj.slice();
    copy[Number(k)] = removeIn(copy[Number(k)], rest);
    return copy;
  }
  if (obj && typeof obj === 'object') {
    const o = obj as Record<string, unknown>;
    return { ...o, [k]: removeIn(o[k], rest) };
  }
  return obj;
}

/** Run typed actions against state. Pure: returns new state, toasts and errors. */
export function runAction(spec: ActionSpec, state: State, scope: Scope): ActionResult {
  const result: ActionResult = { state, toasts: [], errors: [] };
  const list = Array.isArray(spec) ? spec : [spec];
  for (const action of list) step(action, result, scope);
  return result;
}

/** List variables are snapshots taken at render time; re-read them so later actions see earlier changes. */
function refresh(base: Scope, state: State): Scope {
  const vars: Scope['vars'] = {};
  for (const [k, v] of Object.entries(base.vars)) {
    vars[k] = v.path?.startsWith('state.') ? { ...v, value: getIn(state, tokens(v.path).slice(1)) } : v;
  }
  return { state, vars };
}

function step(action: Action, res: ActionResult, baseScope: Scope): void {
  const scope: Scope = refresh(baseScope, res.state);
  if (action.when && !test(action.when, scope)) return;
  if (action.type === 'sequence') {
    for (const a of action.actions) step(a, res, baseScope);
    return;
  }
  if (action.type === 'toast') {
    res.toasts.push(display(interpolate(action.message, scope)));
    return;
  }
  const abs = absolutePath(action.path, scope);
  if (!abs) {
    res.errors.push(`Cannot write to "${action.path}"`);
    return;
  }
  const keys = tokens(abs).slice(1); // drop "state"
  const current = getIn(res.state, keys);
  let next: unknown;
  switch (action.type) {
    case 'set':
      next = resolveValue(action.value, scope);
      break;
    case 'toggle':
      next = !current;
      break;
    case 'increment':
      next = (typeof current === 'number' ? current : Number(current) || 0) + (action.by ?? 1);
      break;
    case 'append': {
      if (current != null && !Array.isArray(current)) {
        res.errors.push(`"${action.path}" is not a list`);
        return;
      }
      next = [...((current as unknown[]) ?? []), resolveValue(action.value, scope)];
      break;
    }
    case 'remove':
      if (action.where) {
        // Remove every item of the list at `path` that matches `where` (tested with the item as "item").
        if (!Array.isArray(current)) {
          res.errors.push(`"${action.path}" is not a list`);
          return;
        }
        const where = action.where;
        next = current.filter((it) => !test(where, { state: res.state, vars: { ...scope.vars, item: { value: it } } }));
        break;
      }
      res.state = removeIn(res.state, keys) as State;
      return;
  }
  res.state = setIn(res.state, keys, next) as State;
}
