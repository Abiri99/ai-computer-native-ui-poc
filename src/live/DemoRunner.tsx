import { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import { getTarget, measure } from './demo';

type Step =
  | { tap: string; note?: string }
  | { type: string; text: string; cps?: number; note?: string }
  | { wait: number }
  | { waitFor: string; timeout?: number };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Plays scripted demos from the server (npm run demo): moves a touch indicator to each element by id,
 * then presses it or types into it. Every step is also reported to the server timeline.
 */
export function DemoRunner({ base }: { base: string }) {
  const pos = useRef(new Animated.ValueXY({ x: -100, y: -100 })).current;
  const scale = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const seen = useRef<number | null>(null);

  useEffect(() => {
    let stop = false;
    const report = (type: string, data: Record<string, unknown>) =>
      fetch(`${base}/timeline`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type, ...data }) }).catch(() => {});

    const find = async (id: string, timeout = 6000) => {
      const end = Date.now() + timeout;
      while (Date.now() < end && !stop) {
        const t = getTarget(id);
        const r = t && (await measure(t));
        if (t && r) return { t, r };
        await sleep(150);
      }
      return null;
    };

    const moveTo = async (r: { x: number; y: number; w: number; h: number }) => {
      const to = { x: r.x + r.w / 2 - 22, y: r.y + r.h / 2 - 22 };
      Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
      await new Promise((res) => Animated.timing(pos, { toValue: to, duration: 520, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start(() => res(null)));
    };
    const press = () =>
      new Promise((res) =>
        Animated.sequence([
          Animated.timing(scale, { toValue: 0.72, duration: 110, useNativeDriver: true }),
          Animated.timing(scale, { toValue: 1, duration: 160, useNativeDriver: true }),
        ]).start(() => res(null)),
      );

    const run = async (steps: Step[]) => {
      for (const s of steps) {
        if (stop) return;
        if ('wait' in s) await sleep(s.wait);
        else if ('waitFor' in s) {
          report('driver.waitFor', { id: s.waitFor });
          await find(s.waitFor, s.timeout ?? 30000);
        } else if ('tap' in s) {
          const f = await find(s.tap);
          if (!f) {
            report('driver.missing', { id: s.tap });
            continue;
          }
          await moveTo(f.r);
          report('driver.tap', { id: s.tap, note: s.note });
          await press();
          f.t.press?.();
          await sleep(350);
        } else if ('type' in s) {
          const f = await find(s.type);
          if (!f?.t.setText) {
            report('driver.missing', { id: s.type });
            continue;
          }
          await moveTo(f.r);
          await press();
          report('driver.type', { id: s.type, text: s.text, note: s.note });
          const gap = 1000 / (s.cps ?? 22);
          for (let i = 1; i <= s.text.length && !stop; i++) {
            f.t.setText(s.text.slice(0, i));
            await sleep(gap);
          }
          await sleep(250);
        }
        Animated.timing(opacity, { toValue: 0.0, duration: 600, delay: 900, useNativeDriver: true }).start();
      }
      await fetch(`${base}/demo/done`, { method: 'POST' }).catch(() => {});
    };

    const poll = async () => {
      try {
        const r = await fetch(`${base}/demo/script`, { cache: 'no-store' });
        const d = (await r.json()) as { runId: number; steps: Step[]; done: boolean };
        if (seen.current === null) seen.current = d.done ? d.runId : d.runId - 1;
        if (d.runId !== seen.current && !d.done) {
          seen.current = d.runId;
          await run(d.steps);
        }
      } catch {
        // server offline
      }
      if (!stop) setTimeout(poll, 600);
    };
    poll();
    return () => {
      stop = true;
    };
  }, [base]);

  return (
    <Animated.View
      pointerEvents="none"
      style={{ position: 'absolute', top: 0, left: 0, width: 44, height: 44, opacity, transform: [{ translateX: pos.x }, { translateY: pos.y }, { scale }] }}
    >
      <View style={{ flex: 1, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.55)', borderWidth: 2, borderColor: 'rgba(40,40,48,0.55)', shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } }} />
    </Animated.View>
  );
}
