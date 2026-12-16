import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { display, interpolate, resolvePath, type Scope } from '../surface/expr';
import type { ActionSpec, Theme, UINode } from '../surface/types';
import { measure, useDemoTarget, type NativeView } from '../live/demo';
import { useSurface, type Anchor, type MenuItem } from './context';
import { boxStyle, color, fontFamily, layoutStyle, shadow, textStyle } from './style';

type Render = (node: UINode, scope: Scope) => ReactNode;
type Props = { node: UINode; scope: Scope };
const str = (v: unknown, scope: Scope) => display(interpolate(v, scope));

/** Keeps an overlay mounted while it animates out. progress goes 0 → 1 on open. */
function usePresence(open: boolean, duration = 260) {
  const [mounted, setMounted] = useState(open);
  const progress = useRef(new Animated.Value(open ? 1 : 0)).current;
  useEffect(() => {
    if (open) setMounted(true);
    Animated.timing(progress, {
      toValue: open ? 1 : 0,
      duration,
      easing: open ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => finished && !open && setMounted(false));
  }, [open]);
  return { mounted, progress };
}

function Backdrop({ progress, onPress }: { progress: Animated.Value; onPress?: () => void }) {
  return (
    <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(10,10,12,0.42)', opacity: progress }}>
      <Pressable accessibilityLabel="Close" style={{ flex: 1 }} onPress={onPress} />
    </Animated.View>
  );
}

const FILL = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;

/** Drawer, sheet and dialog nodes, drawn above the whole surface. `open` is a boolean in state. */
export function Overlay({ node, scope, render }: Props & { render: Render }) {
  const { theme, run } = useSurface();
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  const openPath = String(node.open);
  const open = Boolean(resolvePath(openPath, scope));
  const close = () => run({ type: 'set', path: openPath, value: false }, scope);
  const { mounted, progress } = usePresence(open, node.type === 'dialog' ? 200 : 280);
  if (!mounted) return null;
  const kids = Array.isArray(node.children) ? (node.children as UINode[]) : [];

  if (node.type === 'drawer') {
    const right = node.side === 'right';
    const width = typeof node.width === 'number' ? Math.min(node.width, win.width * 0.86) : Math.min(320, win.width * 0.84);
    const { width: _w, ...box } = boxStyle(node, theme);
    return (
      <View style={FILL} pointerEvents="box-none">
        <Backdrop progress={progress} onPress={close} />
        <Animated.View
          accessibilityViewIsModal
          style={[
            { position: 'absolute', top: 0, bottom: 0, width, backgroundColor: theme.surface, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 },
            right ? { right: 0 } : { left: 0 },
            shadow(2),
            box,
            { transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [right ? width : -width, 0] }) }] },
          ]}
        >
          {kids.map((k, i) => <View key={k.id ?? i}>{render(k, scope)}</View>)}
        </Animated.View>
      </View>
    );
  }

  if (node.type === 'sheet') {
    const title = node.title ? str(node.title, scope) : '';
    return (
      <View style={FILL} pointerEvents="box-none">
        <Backdrop progress={progress} onPress={close} />
        <Animated.View
          accessibilityViewIsModal
          style={[
            { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: win.height * 0.9, alignSelf: 'center' },
            { transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [win.height * 0.6, 0] }) }] },
          ]}
        >
          <View style={[{ alignSelf: 'center', width: '100%', maxWidth: 640, backgroundColor: theme.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 8, paddingHorizontal: 20, paddingBottom: insets.bottom + 16, gap: 14 }, shadow(2), boxStyle({ ...node, direction: undefined }, theme)]}>
            <View style={{ alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: theme.border }} />
            {title ? <Text style={textStyle({ type: 'text', variant: 'title' }, theme)}>{title}</Text> : null}
            {kids.map((k, i) => <View key={k.id ?? i}>{render(k, scope)}</View>)}
          </View>
        </Animated.View>
      </View>
    );
  }

  // dialog
  const actions = (Array.isArray(node.actions) ? node.actions : [{ label: 'OK' }]) as MenuItem[] & { variant?: string }[];
  return (
    <View style={[FILL, { alignItems: 'center', justifyContent: 'center', padding: 28 }]} pointerEvents="box-none">
      <Backdrop progress={progress} onPress={node.dismissable === false ? undefined : close} />
      <Animated.View
        accessibilityViewIsModal
        accessibilityRole="alert"
        style={[
          { width: '100%', maxWidth: 380, backgroundColor: theme.surface, borderRadius: Math.max(theme.radius, 16), padding: 22, gap: 12 },
          shadow(2),
          { opacity: progress, transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] },
        ]}
      >
        <Text style={textStyle({ type: 'text', variant: 'headline' }, theme)}>{str(node.title, scope)}</Text>
        {node.message ? <Text style={textStyle({ type: 'text', variant: 'callout', color: 'muted' }, theme)}>{str(node.message, scope)}</Text> : null}
        {kids.map((k, i) => <View key={k.id ?? i}>{render(k, scope)}</View>)}
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 10, marginTop: 6 }}>
          {actions.map((a, i) => (
            <DialogButton key={i} item={a as MenuItem & { variant?: string }} theme={theme} onPress={() => run([{ type: 'set', path: openPath, value: false }, ...(a.action ? (Array.isArray(a.action) ? a.action : [a.action]) : [])] as ActionSpec, scope)} />
          ))}
        </View>
      </Animated.View>
    </View>
  );
}

function DialogButton({ item, theme, onPress }: { item: MenuItem & { variant?: string }; theme: Theme; onPress: () => void }) {
  const ref = useDemoTarget(item.id, { press: onPress });
  const v = item.variant ?? (item.tone === 'danger' ? 'danger' : 'secondary');
  const bg = v === 'primary' ? theme.accent : v === 'danger' ? theme.danger : v === 'ghost' ? 'transparent' : theme.background;
  const fg = v === 'primary' || v === 'danger' ? theme.accentText : theme.text;
  return (
    <Pressable ref={ref} accessibilityRole="button" onPress={onPress} hitSlop={6} style={({ pressed }) => [{ minHeight: 44, paddingHorizontal: 18, borderRadius: Math.min(theme.radius, 22), backgroundColor: bg, justifyContent: 'center' }, pressed && { opacity: 0.75 }]}>
      <Text style={{ color: fg, fontSize: 16, ...fontFamily(theme.font, '600') }}>{item.label}</Text>
    </Pressable>
  );
}

/** Navigation: shows the screen whose id equals the bound value, sliding forward or back by list order. */
export function ScreensNode({ node, scope, render }: Props & { render: Render }) {
  const screens = (node.screens as { id: string; node: UINode }[]) ?? [];
  const current = display(resolvePath(String(node.bind), scope));
  const index = Math.max(0, screens.findIndex((s) => s.id === current));
  const prev = useRef(index);
  const anim = useRef(new Animated.Value(1)).current;
  const dir = useRef(1);
  const win = useWindowDimensions();
  useEffect(() => {
    if (prev.current === index) return;
    dir.current = index > prev.current ? 1 : -1;
    prev.current = index;
    anim.setValue(0);
    Animated.timing(anim, { toValue: 1, duration: node.transition === 'none' ? 0 : 300, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [index]);
  const screen = screens[index];
  if (!screen) return null;
  const slide = node.transition !== 'fade';
  return (
    <Animated.View
      key={screen.id}
      style={[
        { flex: 1 },
        layoutStyle(node),
        {
          opacity: anim.interpolate({ inputRange: [0, 1], outputRange: [slide ? 0.4 : 0, 1] }),
          transform: [{ translateX: slide ? anim.interpolate({ inputRange: [0, 1], outputRange: [dir.current * Math.min(win.width, 500) * 0.35, 0] }) : 0 }],
        },
      ]}
    >
      {render(screen.node, scope)}
    </Animated.View>
  );
}

/** A titled group: label header, optional trailing node, children in an optional card. */
export function Section({ node, scope, render }: Props & { render: Render }) {
  const { theme } = useSurface();
  const kids = Array.isArray(node.children) ? (node.children as UINode[]) : [];
  const card = node.card !== false;
  const { marginTop, marginBottom, margin, marginHorizontal, marginVertical, flex, ...inner } = boxStyle(node, theme);
  return (
    <View style={{ gap: 8, marginTop, marginBottom, margin, marginHorizontal, marginVertical, flex }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, paddingHorizontal: card ? 4 : 0 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text numberOfLines={1} style={textStyle({ type: 'text', variant: 'label' }, theme)}>{str(node.title, scope)}</Text>
          {node.caption ? <Text style={textStyle({ type: 'text', variant: 'caption' }, theme)}>{str(node.caption, scope)}</Text> : null}
        </View>
        {node.trailing ? render(node.trailing as UINode, scope) : null}
      </View>
      <View style={[card && { backgroundColor: theme.surface, borderRadius: theme.radius + 2, borderWidth: 1, borderColor: theme.border, padding: 14 }, { gap: 10 }, inner]}>
        {kids.map((k, i) => <View key={k.id ?? i}>{render(k, scope)}</View>)}
      </View>
    </View>
  );
}

/** A button that opens a popover menu. */
export function MenuTrigger({ node, scope }: Props) {
  const { theme, openMenu } = useSurface();
  const ref = useRef<NativeView | null>(null);
  const open = async () => {
    const r = await measure({ view: ref });
    if (r) openMenu(r, (node.items as MenuItem[]).map((it) => (it.id?.includes('{{') ? { ...it, id: str(it.id, scope) } : it)), scope);
  };
  const demo = useDemoTarget(node.id, { press: open });
  const label = node.label ? str(node.label, scope) : '';
  const variant = typeof node.variant === 'string' ? node.variant : 'ghost';
  const accent = color(node.color, theme, variant === 'ghost' ? theme.muted : theme.accent)!;
  return (
    <Pressable
      ref={(v) => {
        ref.current = v;
        demo.current = v;
      }}
      accessibilityRole="button"
      accessibilityLabel={label || 'More'}
      hitSlop={8}
      onPress={open}
      style={({ pressed }) => [
        { minWidth: 44, minHeight: 44, paddingHorizontal: label ? 14 : 0, borderRadius: Math.min(theme.radius, 22), flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
        variant === 'primary' && { backgroundColor: accent },
        variant === 'secondary' && { backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border },
        layoutStyle(node),
        pressed && { opacity: 0.6 },
      ]}
    >
      <Text style={{ color: variant === 'primary' ? theme.accentText : accent, fontSize: 20, fontWeight: '700' }}>{String(node.icon ?? '⋯')}</Text>
      {label ? <Text style={{ color: variant === 'primary' ? theme.accentText : theme.text, fontSize: 15, ...fontFamily(theme.font, '600') }}>{label}</Text> : null}
    </Pressable>
  );
}

/** Popover for the open menu, positioned below (or above) its trigger and kept on screen. */
export function MenuPopover({ menu, onClose }: { menu: { anchor: Anchor; items: MenuItem[]; scope: Scope } | null; onClose: () => void }) {
  const { theme, run } = useSurface();
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [last, setLast] = useState(menu);
  useEffect(() => {
    if (menu) setLast(menu);
  }, [menu]);
  const { mounted, progress } = usePresence(!!menu, 160);
  const m = menu ?? last;
  if (!mounted || !m) return null;
  const width = 230;
  const height = m.items.length * 48 + 12;
  const below = m.anchor.y + m.anchor.h + 6 + height < win.height - insets.bottom - 12;
  const top = below ? m.anchor.y + m.anchor.h + 6 : Math.max(insets.top + 8, m.anchor.y - height - 6);
  const left = Math.max(12, Math.min(win.width - width - 12, m.anchor.x + m.anchor.w - width));
  return (
    <View style={FILL} pointerEvents="box-none">
      <Pressable accessibilityLabel="Close menu" style={FILL} onPress={onClose} />
      <Animated.View
        style={[
          { position: 'absolute', top, left, width, paddingVertical: 6, borderRadius: 14, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border },
          shadow(2),
          { opacity: progress, transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }] },
        ]}
      >
        {m.items.map((it, i) => (
          <MenuRow
            key={i}
            item={it}
            theme={theme}
            onPress={() => {
              onClose();
              if (it.action) run(it.action, m.scope);
            }}
          />
        ))}
      </Animated.View>
    </View>
  );
}

function MenuRow({ item, theme, onPress }: { item: MenuItem; theme: Theme; onPress: () => void }) {
  const ref = useDemoTarget(item.id, { press: onPress });
  const fg = item.tone === 'danger' ? theme.danger : theme.text;
  return (
    <Pressable ref={ref} accessibilityRole="menuitem" onPress={onPress} style={({ pressed }) => [{ height: 48, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }, pressed && { backgroundColor: theme.background }]}>
      {item.icon ? <Text style={{ fontSize: 16, width: 22, textAlign: 'center', color: fg }}>{item.icon}</Text> : null}
      <Text numberOfLines={1} style={{ flex: 1, fontSize: 16, color: fg, ...fontFamily(theme.font, '500') }}>{item.label}</Text>
    </Pressable>
  );
}
