import type { State, Surface } from './types';

export function stateKey(surface: Surface): string {
  return `${surface.id}::${surface.stateVersion ?? ''}`;
}

function kind(v: unknown): string {
  if (Array.isArray(v)) return 'array';
  if (v === null) return 'null';
  return typeof v;
}

/**
 * Keep the running state when a new version of the same surface arrives.
 * Keys present in the new initial state keep their current value if the type still matches;
 * new keys take their initial value; keys no longer declared are dropped.
 */
export function mergeState(initial: unknown, current: unknown): unknown {
  if (kind(initial) !== kind(current)) return initial;
  if (kind(initial) !== 'object') return current;
  const out: Record<string, unknown> = {};
  const init = initial as Record<string, unknown>;
  const cur = current as Record<string, unknown>;
  for (const k of Object.keys(init)) out[k] = k in cur ? mergeState(init[k], cur[k]) : init[k];
  return out;
}

export function initialState(surface: Surface): State {
  return JSON.parse(JSON.stringify(surface.state ?? {}));
}
