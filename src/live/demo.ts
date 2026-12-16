import { useEffect, useRef } from 'react';

/**
 * Demo driver targets. Interactive elements with an `id` register here so a scripted demo (npm run demo)
 * can tap them and type into them, with a visible touch indicator. Used for recordings where no one
 * can touch the simulator; real taps go through the same handlers.
 */
/** Any native view handle (RN's element type is not exported under a stable name across versions). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type NativeView = any;

export interface DemoTarget {
  press?: () => void;
  setText?: (text: string) => void;
  view: { current: NativeView | null };
}

const targets = new Map<string, DemoTarget>();

export function getTarget(id: string): DemoTarget | undefined {
  return targets.get(id);
}

/** Register an element under `id`. Returns a ref to attach to its outer view (used to find it on screen). */
export function useDemoTarget(id: unknown, handlers: Omit<DemoTarget, 'view'>) {
  const view = useRef<NativeView | null>(null);
  const latest = useRef(handlers);
  latest.current = handlers;
  useEffect(() => {
    if (typeof id !== 'string' || !id) return;
    const t: DemoTarget = {
      view,
      press: handlers.press ? () => latest.current.press?.() : undefined,
      setText: handlers.setText ? (s) => latest.current.setText?.(s) : undefined,
    };
    targets.set(id, t);
    return () => {
      if (targets.get(id) === t) targets.delete(id);
    };
  }, [id, !!handlers.press, !!handlers.setText]);
  return view;
}

export function measure(t: DemoTarget): Promise<{ x: number; y: number; w: number; h: number } | null> {
  return new Promise((resolve) => {
    const v = t.view.current;
    if (!v) return resolve(null);
    v.measureInWindow((x: number, y: number, w: number, h: number) => resolve(w || h ? { x, y, w, h } : null));
  });
}
