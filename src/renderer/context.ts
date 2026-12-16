import { createContext, useContext } from 'react';
import type { Scope } from '../surface/expr';
import type { ActionSpec, Theme } from '../surface/types';

export interface RenderContext {
  theme: Theme;
  run: (action: ActionSpec, scope: Scope) => void;
  setScrollLocked: (locked: boolean) => void;
  /** Show a menu's items in a popover next to the trigger at `anchor` (window coordinates). */
  openMenu: (anchor: Anchor, items: MenuItem[], scope: Scope) => void;
}

export interface Anchor { x: number; y: number; w: number; h: number }
export interface MenuItem { id?: string; label: string; icon?: string; action?: ActionSpec; tone?: 'default' | 'danger' }

export const SurfaceContext = createContext<RenderContext | null>(null);

export function useSurface(): RenderContext {
  const ctx = useContext(SurfaceContext);
  if (!ctx) throw new Error('SurfaceContext missing');
  return ctx;
}
