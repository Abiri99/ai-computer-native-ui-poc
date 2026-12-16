import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, KeyboardAvoidingView, Platform, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { runAction } from '../surface/actions';
import { resolvePath, type Scope } from '../surface/expr';
import { initialState, mergeState, stateKey } from '../surface/state';
import { resolveTheme, type ActionSpec, type State, type Surface } from '../surface/types';
import { SurfaceContext } from '../renderer/context';
import { NodeView, RenderError } from '../renderer/Renderer';
import { MenuPopover, Overlay } from '../renderer/Overlays';
import type { Anchor, MenuItem } from '../renderer/context';
import type { UINode } from '../surface/types';
import { OVERLAY_TYPES } from '../surface/validate';

/** Breakpoint between phone-like (compact) and tablet-like (regular) widths. */
export const REGULAR_WIDTH = 700;

export interface SurfaceHostHandle {
  reset: () => void;
}

/** Renders one surface and owns its local state, preserving it across edits of the same surface. */
export function SurfaceHost({ surface, version, onReady, onOverlay }: { surface: Surface; version: string | null; onReady: (h: SurfaceHostHandle & { preserved: boolean }) => void; onOverlay?: (open: boolean) => void }) {
  const insets = useSafeAreaInsets();
  const theme = useMemo(() => resolveTheme(surface.theme), [surface.theme]);
  const [state, setState] = useState<State>(() => initialState(surface));
  const stateRef = useRef(state);
  const keyRef = useRef(stateKey(surface));
  const [preserved, setPreserved] = useState(false);
  const [locked, setLocked] = useState(false);
  const toast = useToast();
  const win = useWindowDimensions();
  const [menu, setMenu] = useState<{ anchor: Anchor; items: MenuItem[]; scope: Scope } | null>(null);
  const fade = useRef(new Animated.Value(1)).current;

  const versionRef = useRef(version);
  useEffect(() => {
    if (versionRef.current === version) return; // first render already used the initial state
    versionRef.current = version;
    const key = stateKey(surface);
    const next = key === keyRef.current ? (mergeState(initialState(surface), stateRef.current) as State) : initialState(surface);
    setPreserved(key === keyRef.current);
    if (surface.id !== keyRef.current.split('::')[0]) {
      // A different app arrived: bring it in with a short cross-fade.
      fade.setValue(0);
      Animated.timing(fade, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
      setMenu(null);
    }
    keyRef.current = key;
    stateRef.current = next;
    setState(next);
  }, [surface, version]);

  const reset = useCallback(() => {
    const next = initialState(surface);
    stateRef.current = next;
    setState(next);
    setPreserved(false);
  }, [surface]);

  useEffect(() => onReady({ reset, preserved }), [reset, preserved, onReady]);

  const run = useCallback((action: ActionSpec, scope: Scope) => {
    const res = runAction(action, stateRef.current, scope);
    stateRef.current = res.state;
    setState(res.state);
    res.toasts.forEach(toast.show);
    if (res.errors.length) console.warn('[surface] action errors', res.errors);
  }, [toast.show]);

  const openMenu = useCallback((anchor: Anchor, items: MenuItem[], s: Scope) => setMenu({ anchor, items, scope: s }), []);
  const ctx = useMemo(() => ({ theme, run, setScrollLocked: setLocked, openMenu }), [theme, run, openMenu]);
  const screen = {
    width: Math.round(win.width),
    height: Math.round(win.height),
    size: win.width >= REGULAR_WIDTH ? 'regular' : 'compact',
    orientation: win.width > win.height ? 'landscape' : 'portrait',
  };
  const scope: Scope = { state, vars: { screen: { value: screen } } };
  const kids = Array.isArray(surface.root.children) ? (surface.root.children as UINode[]) : [];
  const overlays = kids.filter((k) => OVERLAY_TYPES.has(k.type));
  const content = <NodeView node={surface.root} scope={scope} />;
  const overlayOpen = !!menu || overlays.some((o) => Boolean(resolvePath(String(o.open), scope)));
  useEffect(() => onOverlay?.(overlayOpen), [overlayOpen, onOverlay]);
  const fixed = surface.layout === 'fixed';
  const pad = fixed ? { paddingTop: insets.top, paddingBottom: insets.bottom } : { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 88 };

  return (
    <SurfaceContext.Provider value={ctx}>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: theme.background }}>
        <Boundary resetKey={version ?? ''}>
          <Animated.View style={{ flex: 1, opacity: fade, transform: [{ scale: fade.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }] }}>
            {fixed ? (
              <View style={[{ flex: 1 }, pad]}>{content}</View>
            ) : (
              <ScrollView scrollEnabled={!locked} keyboardShouldPersistTaps="handled" contentContainerStyle={pad}>
                {content}
              </ScrollView>
            )}
            {overlays.map((o, i) => (
              <Overlay key={o.id ?? `${o.type}${i}`} node={o} scope={scope} render={(n, sc) => <NodeView node={n} scope={sc} />} />
            ))}
            <MenuPopover menu={menu} onClose={() => setMenu(null)} />
          </Animated.View>
        </Boundary>
      </KeyboardAvoidingView>
      {toast.node}
    </SurfaceContext.Provider>
  );
}

function useToast() {
  const [message, setMessage] = useState<string | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const insets = useSafeAreaInsets();
  const show = useCallback((m: string) => {
    setMessage(m);
    opacity.stopAnimation();
    Animated.sequence([
      Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }),
      Animated.delay(1600),
      Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }),
    ]).start();
  }, [opacity]);
  const node = message ? (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', alignSelf: 'center', bottom: insets.bottom + 84, opacity, paddingVertical: 10, paddingHorizontal: 16, borderRadius: 999, backgroundColor: '#1C1B19' }}>
      <Text style={{ color: '#FFF', fontSize: 14, fontWeight: '600' }}>{message}</Text>
    </Animated.View>
  ) : null;
  return { show, node };
}

class Boundary extends Component<{ resetKey: string; children: ReactNode }, { error: string | null; key: string }> {
  state = { error: null as string | null, key: this.props.resetKey };
  static getDerivedStateFromError(e: Error) {
    return { error: e.message };
  }
  static getDerivedStateFromProps(p: { resetKey: string }, s: { key: string }) {
    return p.resetKey !== s.key ? { error: null, key: p.resetKey } : null;
  }
  render() {
    if (this.state.error) {
      return (
        <View style={{ padding: 20, paddingTop: 80 }}>
          <RenderError message={`Render failed: ${this.state.error}`} />
        </View>
      );
    }
    return this.props.children;
  }
}
