import { useEffect, useRef, useState } from 'react';
import type { Surface } from '../surface/types';
import { validateSurface, type Issue } from '../surface/validate';

export interface LiveSnapshot {
  status: 'connecting' | 'live' | 'offline';
  surface: Surface | null;
  version: string | null;
  file: string | null;
  errors: Issue[];
  warnings: Issue[];
  updatedAt: number | null;
  lastCheck: number | null;
  lastError: string | null;
}

interface ServerPayload {
  version: string;
  file?: string;
  surface: unknown;
  errors?: Issue[];
  warnings?: Issue[];
}

/** Polls the surface file. Invalid versions never replace the last valid surface. */
export function useLiveSurface(url: string, intervalMs: number, paused: boolean) {
  const [snap, setSnap] = useState<LiveSnapshot>({
    status: 'connecting', surface: null, version: null, file: null, errors: [], warnings: [], updatedAt: null, lastCheck: null, lastError: null,
  });
  const etag = useRef<string | null>(null);

  useEffect(() => {
    if (paused) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tick = async () => {
      const ctrl = new AbortController();
      const timeout = setTimeout(() => ctrl.abort(), 4000);
      try {
        const res = await fetch(url, {
          headers: etag.current ? { 'If-None-Match': etag.current } : {},
          cache: 'no-store',
          signal: ctrl.signal,
        });
        if (res.status === 304) {
          setSnap((s) => ({ ...s, status: 'live', lastCheck: Date.now(), lastError: null }));
        } else if (res.ok) {
          const body = (await res.json()) as ServerPayload;
          etag.current = body.version;
          // Validate again on the device: the renderer never trusts its input.
          const local = body.surface ? validateSurface(body.surface) : null;
          const errors = body.errors?.length ? body.errors : local && !local.ok ? local.errors : body.surface ? [] : [{ path: '(file)', message: 'No surface' }];
          const accepted = errors.length === 0 ? (body.surface as Surface) : null;
          setSnap((s) => ({
            status: 'live',
            version: body.version,
            file: body.file ?? null,
            errors,
            warnings: body.warnings ?? local?.warnings ?? [],
            surface: accepted ?? s.surface,
            updatedAt: accepted ? Date.now() : s.updatedAt,
            lastCheck: Date.now(),
            lastError: null,
          }));
        } else {
          throw new Error(`HTTP ${res.status}`);
        }
      } catch (e) {
        const message = e instanceof Error ? (e.name === 'AbortError' ? 'timed out' : e.message) : String(e);
        setSnap((s) => ({ ...s, status: 'offline', lastCheck: Date.now(), lastError: message }));
      } finally {
        clearTimeout(timeout);
        if (!stopped) timer = setTimeout(tick, intervalMs);
      }
    };
    tick();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [url, intervalMs, paused]);

  return snap;
}
