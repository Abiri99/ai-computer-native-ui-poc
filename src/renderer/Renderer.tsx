import React, { Fragment, type ReactNode } from 'react';
import { Image, type ImageStyle, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { absolutePath, display, getIn, interpolate, resolvePath, test, tokens, type Scope, type Var } from '../surface/expr';
import type { ActionSpec, Condition, UINode } from '../surface/types';
import { Board } from './Board';
import { useDemoTarget } from '../live/demo';
import { MenuTrigger, ScreensNode, Section } from './Overlays';
import { useSurface } from './context';
import { boxStyle, color, fontFamily, layoutStyle, shadow, textStyle } from './style';

type Props = { node: UINode; scope: Scope };

const str = (v: unknown, scope: Scope) => display(interpolate(v, scope));
const flag = (v: unknown, scope: Scope) => (typeof v === 'boolean' ? v : v ? test(v as Condition, scope) : false);

const COLOR_PROPS = ['background', 'borderColor', 'color', 'track'] as const;

/** Color props may be templates ("{{item.tone}}"); resolve them before styling. */
function withColors(node: UINode, scope: Scope): UINode {
  let out: UINode | null = null;
  for (const k of COLOR_PROPS) {
    const v = node[k];
    if (typeof v === 'string' && v.includes('{{')) {
      out = out ?? { ...node };
      out[k] = str(v, scope);
    }
  }
  return out ?? node;
}

export function NodeView({ node, scope }: Props): ReactNode {
  if (node.visible && !test(node.visible, scope)) return null;
  const C = COMPONENTS[node.type];
  if (!C) return <RenderError message={`Unknown node type "${node.type}"`} />;
  // ids may be templates ("book.{{item.id}}") so list rows get distinct ids
  const n = typeof node.id === 'string' && node.id.includes('{{') ? { ...node, id: str(node.id, scope) } : node;
  return <C node={withColors(n, scope)} scope={scope} />;
}

function Children({ nodes, scope }: { nodes: unknown; scope: Scope }) {
  if (!Array.isArray(nodes)) return null;
  return (
    <>
      {nodes.map((child, i) => (
        <NodeView key={(child as UINode)?.id ?? i} node={child as UINode} scope={scope} />
      ))}
    </>
  );
}

export function RenderError({ message }: { message: string }) {
  return (
    <View style={{ padding: 10, borderRadius: 8, borderWidth: 1, borderColor: '#E5A29B', backgroundColor: '#FDF1EF' }}>
      <Text style={{ color: '#9B2C22', fontSize: 13 }}>{message}</Text>
    </View>
  );
}

function Stack({ node, scope }: Props) {
  const { theme, run } = useSurface();
  const style = boxStyle(node, theme);
  const ref = useDemoTarget(node.id, { press: node.action ? () => run(node.action as ActionSpec, scope) : undefined });
  if (node.action) {
    return (
      <Pressable
        ref={ref}
        accessibilityRole="button"
        onPress={() => run(node.action as ActionSpec, scope)}
        style={({ pressed }) => [style, pressed && { opacity: 0.7 }]}
      >
        <Children nodes={node.children} scope={scope} />
      </Pressable>
    );
  }
  return (
    <View ref={ref} style={style}>
      <Children nodes={node.children} scope={scope} />
    </View>
  );
}

function Scroll({ node, scope }: Props) {
  const { theme } = useSurface();
  const { flexDirection: _d, ...content } = boxStyle(node, theme);
  return (
    <ScrollView
      horizontal={!!node.horizontal}
      showsHorizontalScrollIndicator={false}
      style={layoutStyle(node)}
      contentContainerStyle={[content, { flexDirection: node.horizontal ? 'row' : 'column' }]}
    >
      <Children nodes={node.children} scope={scope} />
    </ScrollView>
  );
}

const ELLIPSIS = { tail: 'tail', head: 'head', middle: 'middle', clip: 'clip' } as const;

function TextNode({ node, scope }: Props) {
  const { theme } = useSurface();
  const shrink = node.shrink === true ? 0.5 : typeof node.shrink === 'number' ? node.shrink : undefined;
  const lines = typeof node.lines === 'number' ? node.lines : shrink ? 1 : node.truncate ? 1 : undefined;
  return (
    <Text
      style={textStyle(node, theme, flag(node.strike, scope))}
      numberOfLines={lines}
      ellipsizeMode={ELLIPSIS[node.truncate as keyof typeof ELLIPSIS] ?? 'tail'}
      adjustsFontSizeToFit={!!shrink}
      minimumFontScale={shrink}
    >
      {str(node.value, scope)}
    </Text>
  );
}

function ImageNode({ node, scope }: Props) {
  const { theme } = useSurface();
  const uri = str(node.src, scope);
  return (
    <Image
      source={{ uri }}
      accessibilityIgnoresInvertColors
      resizeMode={node.fit === 'contain' ? 'contain' : 'cover'}
      style={[
        { width: '100%', aspectRatio: typeof node.aspectRatio === 'number' ? node.aspectRatio : 16 / 9, backgroundColor: color(node.background, theme, theme.border) },
        typeof node.radius === 'number' && { borderRadius: node.radius },
        layoutStyle(node) as ImageStyle,
      ]}
    />
  );
}

function Button({ node, scope }: Props) {
  const { theme, run } = useSurface();
  const variant = typeof node.variant === 'string' ? node.variant : 'primary';
  const disabled = flag(node.disabled, scope);
  const accent = color(node.color, theme, theme.accent)!;
  const bg = variant === 'primary' ? accent : variant === 'danger' ? theme.danger : variant === 'secondary' ? theme.surface : 'transparent';
  const fg = variant === 'primary' || variant === 'danger' ? theme.accentText : variant === 'ghost' ? accent : theme.text;
  const pad = node.size === 'sm' ? { paddingVertical: 7, paddingHorizontal: 12 } : node.size === 'lg' ? { paddingVertical: 15, paddingHorizontal: 22 } : { paddingVertical: 11, paddingHorizontal: 16 };
  const label = str(node.label, scope);
  const ref = useDemoTarget(node.id, { press: () => !disabled && run(node.action as ActionSpec, scope) });
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={label || String(node.icon ?? '')}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={() => run(node.action as ActionSpec, scope)}
      style={({ pressed }) => [
        { backgroundColor: bg, borderRadius: Math.min(theme.radius, 999), flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, alignSelf: node.full ? 'stretch' : 'flex-start' },
        pad,
        variant === 'secondary' && { borderWidth: 1, borderColor: theme.border },
        layoutStyle(node),
        (pressed || disabled) && { opacity: disabled ? 0.4 : 0.75 },
      ]}
    >
      {node.icon ? <Text style={{ color: fg, fontSize: node.size === 'sm' ? 14 : 16 }}>{String(node.icon)}</Text> : null}
      {label ? <Text numberOfLines={1} style={{ color: fg, fontWeight: '600', fontSize: node.size === 'sm' ? 14 : 16, flexShrink: 1, ...fontFamily(theme.font, '600') }}>{label}</Text> : null}
    </Pressable>
  );
}

function bindValue(node: UINode, scope: Scope): unknown {
  return resolvePath(String(node.bind), scope);
}
function useBind(node: UINode, scope: Scope) {
  const { run } = useSurface();
  return (value: unknown) => {
    const set = { type: 'set' as const, path: String(node.bind), value: value as never };
    run(node.onChange ? [set, ...(Array.isArray(node.onChange) ? node.onChange : [node.onChange])] as ActionSpec : set, scope);
  };
}

function Toggle({ node, scope }: Props) {
  const { theme } = useSurface();
  const set = useBind(node, scope);
  const label = str(node.label, scope);
  const ref = useDemoTarget(node.id, { press: () => set(!bindValue(node, scope)) });
  return (
    <View ref={ref} style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 40 }, layoutStyle(node)]}>
      {label ? <Text style={[textStyle({ type: 'text' }, theme), { flex: 1 }]}>{label}</Text> : null}
      <Switch value={Boolean(bindValue(node, scope))} onValueChange={set} trackColor={{ true: theme.accent, false: theme.border }} accessibilityLabel={label} />
    </View>
  );
}

function Checkbox({ node, scope }: Props) {
  const { theme } = useSurface();
  const set = useBind(node, scope);
  const checked = Boolean(bindValue(node, scope));
  const label = str(node.label, scope);
  const accent = color(node.color, theme, theme.accent)!;
  const ref = useDemoTarget(node.id, { press: () => set(!checked) });
  return (
    <Pressable
      ref={ref}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      hitSlop={6}
      onPress={() => set(!checked)}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 32 }, layoutStyle(node)]}
    >
      <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: checked ? accent : theme.muted, backgroundColor: checked ? accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {checked ? <Text style={{ color: theme.accentText, fontSize: 14, fontWeight: '800', lineHeight: 16 }}>✓</Text> : null}
      </View>
      {label ? <Text numberOfLines={typeof node.lines === 'number' ? node.lines : undefined} style={[textStyle({ type: 'text' }, theme, checked && !!node.strikeWhenChecked), { flexShrink: 1 }]}>{label}</Text> : null}
    </Pressable>
  );
}

function Input({ node, scope }: Props) {
  const { theme, run } = useSurface();
  const set = useBind(node, scope);
  const value = bindValue(node, scope);
  const label = str(node.label, scope);
  const keyboard = node.keyboard === 'number' ? 'numeric' : node.keyboard === 'email' ? 'email-address' : 'default';
  const ref = useDemoTarget(node.id, { setText: (t) => set(t), press: () => {} });
  return (
    <View ref={ref} style={[{ gap: 6 }, layoutStyle(node)]}>
      {label ? <Text style={textStyle({ type: 'text', variant: 'label' }, theme)}>{label}</Text> : null}
      <TextInput
        value={value == null ? '' : String(value)}
        onChangeText={(t) => set(node.keyboard === 'number' && t !== '' && !isNaN(Number(t)) ? Number(t) : t)}
        placeholder={str(node.placeholder, scope)}
        placeholderTextColor={theme.muted}
        multiline={!!node.multiline}
        keyboardType={keyboard}
        returnKeyType={node.submit ? 'done' : 'default'}
        submitBehavior={node.multiline ? 'newline' : 'submit'}
        onSubmitEditing={() => node.submit && run(node.submit as ActionSpec, scope)}
        accessibilityLabel={label || str(node.placeholder, scope)}
        style={{
          minHeight: node.multiline ? 92 : 46,
          paddingHorizontal: 14,
          paddingVertical: 11,
          borderRadius: theme.radius,
          borderWidth: 1,
          borderColor: theme.border,
          backgroundColor: color(node.background, theme, theme.surface),
          color: theme.text,
          fontSize: 16,
          ...fontFamily(theme.font),
          textAlignVertical: node.multiline ? 'top' : 'center',
        }}
      />
    </View>
  );
}

type Option = { label: string; value: unknown };

function Segmented({ node, scope }: Props) {
  const { theme } = useSurface();
  const set = useBind(node, scope);
  const current = bindValue(node, scope);
  const options = (node.options as Option[]) ?? [];
  return (
    <View style={[{ flexDirection: 'row', padding: 3, borderRadius: theme.radius, backgroundColor: theme.border }, layoutStyle(node)]} accessibilityRole="tablist">
      {options.map((o, i) => {
        const on = o.value === current;
        return (
          <OptionTarget key={i} id={node.id ? `${node.id}.${String(o.value)}` : undefined} onPress={() => set(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[{ flex: 1, paddingVertical: 8, borderRadius: Math.max(theme.radius - 3, 4), alignItems: 'center' }, on && [{ backgroundColor: theme.surface }, shadow(1)]]}
          >
            <Text numberOfLines={1} style={{ color: on ? theme.text : theme.muted, fontSize: 14, ...fontFamily(theme.font, on ? '600' : '500') }}>{o.label}</Text>
          </OptionTarget>
        );
      })}
    </View>
  );
}

function Chips({ node, scope }: Props) {
  const { theme } = useSurface();
  const set = useBind(node, scope);
  const current = bindValue(node, scope);
  const options = (node.options as Option[]) ?? [];
  return (
    <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, layoutStyle(node)]}>
      {options.map((o, i) => {
        const on = o.value === current;
        return (
          <OptionTarget
            key={i}
            id={node.id ? `${node.id}.${String(o.value)}` : undefined}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => set(o.value)}
            style={{ paddingVertical: 7, paddingHorizontal: 13, borderRadius: 999, borderWidth: 1, borderColor: on ? theme.accent : theme.border, backgroundColor: on ? theme.accent : theme.surface }}
          >
            <Text style={{ color: on ? theme.accentText : theme.text, fontSize: 14, ...fontFamily(theme.font, '500') }}>{o.label}</Text>
          </OptionTarget>
        );
      })}
    </View>
  );
}

function OptionTarget({ id, onPress, ...rest }: { id?: string; onPress: () => void } & React.ComponentProps<typeof Pressable>) {
  const ref = useDemoTarget(id, { press: onPress });
  return <Pressable ref={ref} onPress={onPress} {...rest} />;
}

function compare(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return display(a).localeCompare(display(b), undefined, { numeric: true, sensitivity: 'base' });
}

function List({ node, scope }: Props) {
  const { theme } = useSurface();
  const itemsPath = String(node.items);
  const raw = resolvePath(itemsPath, scope);
  if (raw != null && !Array.isArray(raw)) return <RenderError message={`list items "${itemsPath}" is not an array`} />;
  const base = absolutePath(itemsPath, scope);
  const as = typeof node.as === 'string' ? node.as : 'item';
  const itemScope = (value: unknown, i: number, index: number, group?: Var): Scope => ({
    state: scope.state,
    vars: { ...scope.vars, [as]: { value, path: base ? `${base}.${i}` : undefined }, index: { value: index }, ...(group ? { group } : {}) },
  });

  let entries = (raw ?? []).map((value, i) => ({ value, i }));
  if (node.where) entries = entries.filter((e) => test(node.where as Condition, itemScope(e.value, e.i, 0)));
  const sort = node.sortBy as { field: string; dir?: 'asc' | 'desc' } | undefined;
  if (sort) {
    const keys = tokens(sort.field);
    entries = [...entries].sort((a, b) => compare(getIn(a.value, keys), getIn(b.value, keys)) * (sort.dir === 'desc' ? -1 : 1));
  }
  if (typeof node.limit === 'number') entries = entries.slice(0, node.limit);

  const style = boxStyle(node, theme);
  if (entries.length === 0) {
    return <View style={style}>{node.empty ? <NodeView node={node.empty as UINode} scope={scope} /> : null}</View>;
  }

  const renderItems = (list: typeof entries, group?: Var) =>
    list.map((e, idx) => {
      const key = (e.value as { id?: unknown })?.id ?? e.i;
      return (
        <Fragment key={String(key)}>
          {node.separator && idx > 0 ? <View style={{ height: 1, backgroundColor: theme.border }} /> : null}
          <NodeView node={node.template as UINode} scope={itemScope(e.value, e.i, idx, group)} />
        </Fragment>
      );
    });

  if (typeof node.groupBy === 'string') {
    const gk = tokens(node.groupBy);
    const groups = new Map<string, typeof entries>();
    for (const e of entries) {
      const k = display(getIn(e.value, gk)) || '—';
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(e);
    }
    return (
      <View style={[style, { gap: typeof node.groupGap === 'number' ? node.groupGap : (style.gap as number | undefined) ?? 16 }]}>
        {[...groups.entries()].map(([key, list]) => {
          const group: Var = { value: { key, count: list.length } };
          return (
            <View key={key} style={{ gap: (style.gap as number | undefined) ?? 8 }}>
              {node.header ? <NodeView node={node.header as UINode} scope={{ state: scope.state, vars: { ...scope.vars, group } }} /> : null}
              {renderItems(list, group)}
            </View>
          );
        })}
      </View>
    );
  }
  return <View style={style}>{renderItems(entries)}</View>;
}

function Divider({ node }: Props) {
  const { theme } = useSurface();
  return (
    <View
      style={[{ height: typeof node.thickness === 'number' ? node.thickness : 1, backgroundColor: color(node.color, theme, theme.border), marginHorizontal: typeof node.inset === 'number' ? node.inset : 0 }, layoutStyle(node)]}
    />
  );
}

function Spacer({ node }: Props) {
  return <View style={[typeof node.size === 'number' ? { height: node.size, width: node.size } : { flex: 1 }, layoutStyle(node)]} />;
}

function Badge({ node, scope }: Props) {
  const { theme } = useSurface();
  const tone = typeof node.tone === 'string' ? node.tone : 'neutral';
  const toneColor = tone === 'accent' ? theme.accent : tone === 'success' ? theme.success : tone === 'warning' ? theme.warning : tone === 'danger' ? theme.danger : theme.muted;
  const fg = color(node.color, theme, toneColor)!;
  return (
    <View style={[{ alignSelf: 'flex-start', paddingVertical: 3, paddingHorizontal: 9, borderRadius: 999, backgroundColor: color(node.background, theme) ?? fg + '1F' }, layoutStyle(node)]}>
      <Text style={{ color: fg, fontSize: 12, fontWeight: '600' }}>{str(node.label, scope)}</Text>
    </View>
  );
}

function Progress({ node, scope }: Props) {
  const { theme } = useSurface();
  const value = Number(interpolate(node.value, scope)) || 0;
  const max = node.max === undefined ? 100 : Number(interpolate(node.max, scope)) || 0;
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const h = typeof node.thickness === 'number' ? node.thickness : 6;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(ratio * 100) }}
      style={[{ height: h, borderRadius: h, backgroundColor: color(node.track, theme, theme.border), overflow: 'hidden' }, layoutStyle(node)]}
    >
      <View style={{ width: `${ratio * 100}%`, height: '100%', borderRadius: h, backgroundColor: color(node.color, theme, theme.accent) }} />
    </View>
  );
}

function BoardNode({ node, scope }: Props) {
  return <Board node={node} scope={scope} render={(n, s) => <NodeView node={n} scope={s} />} />;
}

const COMPONENTS: Record<string, (p: Props) => ReactNode> = {
  stack: Stack,
  scroll: Scroll,
  text: TextNode,
  image: ImageNode,
  button: Button,
  toggle: Toggle,
  checkbox: Checkbox,
  input: Input,
  segmented: Segmented,
  chips: Chips,
  list: List,
  board: BoardNode,
  divider: Divider,
  spacer: Spacer,
  badge: Badge,
  progress: Progress,
  screens: (p) => <ScreensNode {...p} render={(n, s) => <NodeView node={n} scope={s} />} />,
  section: (p) => <Section {...p} render={(n, s) => <NodeView node={n} scope={s} />} />,
  menu: (p) => <MenuTrigger {...p} />,
  // Overlays render at the top of the host (SurfaceHost); in place they take no space.
  drawer: () => null,
  sheet: () => null,
  dialog: () => null,
};
