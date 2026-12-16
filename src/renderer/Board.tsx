import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, View } from 'react-native';
import { absolutePath, resolvePath, type Scope } from '../surface/expr';
import type { ActionSpec, UINode } from '../surface/types';
import { useSurface } from './context';
import { color, shadow } from './style';

type Props = { node: UINode; scope: Scope; render: (node: UINode, scope: Scope) => ReactNode };

/** A free-form canvas: cards positioned by item.x / item.y, dragged with one finger. */
export function Board({ node, scope, render }: Props) {
  const { theme } = useSurface();
  const itemsPath = String(node.items);
  const items = resolvePath(itemsPath, scope);
  const base = absolutePath(itemsPath, scope);
  const as = typeof node.as === 'string' ? node.as : 'item';
  const height = typeof node.height === 'number' ? node.height : 420;
  const cardWidth = typeof node.cardWidth === 'number' ? node.cardWidth : 150;
  const grid = typeof node.grid === 'number' ? node.grid : 0;
  const width = useRef(0);

  const lines = useMemo(() => {
    if (!node.gridLines) return null;
    const step = grid > 0 ? grid * Math.max(1, Math.round(40 / grid)) : 40;
    const out: ReactNode[] = [];
    for (let y = step; y < height; y += step) out.push(<View key={`h${y}`} style={{ position: 'absolute', left: 0, right: 0, top: y, height: 1, backgroundColor: theme.border, opacity: 0.6 }} />);
    for (let x = step; x < 1200; x += step) out.push(<View key={`v${x}`} style={{ position: 'absolute', top: 0, bottom: 0, left: x, width: 1, backgroundColor: theme.border, opacity: 0.6 }} />);
    return out;
  }, [node.gridLines, grid, height, theme.border]);

  if (!Array.isArray(items)) return null;
  return (
    <View
      onLayout={(e) => (width.current = e.nativeEvent.layout.width)}
      style={{ height, borderRadius: typeof node.radius === 'number' ? node.radius : theme.radius, backgroundColor: color(node.background, theme, theme.surface), borderWidth: 1, borderColor: theme.border, overflow: 'hidden' }}
    >
      {lines}
      {items.map((value, i) => {
        const itemScope: Scope = { state: scope.state, vars: { ...scope.vars, [as]: { value, path: base ? `${base}.${i}` : undefined }, index: { value: i } } };
        const v = (value ?? {}) as { id?: unknown; x?: unknown; y?: unknown };
        return (
          <DraggableCard
            key={String(v.id ?? i)}
            x={Number(v.x) || 0}
            y={Number(v.y) || 0}
            cardWidth={cardWidth}
            boardHeight={height}
            boardWidth={() => width.current}
            grid={grid}
            node={node}
            scope={itemScope}
          >
            {render(node.template as UINode, itemScope)}
          </DraggableCard>
        );
      })}
    </View>
  );
}

function DraggableCard(props: {
  x: number;
  y: number;
  cardWidth: number;
  boardHeight: number;
  boardWidth: () => number;
  grid: number;
  node: UINode;
  scope: Scope;
  children: ReactNode;
}) {
  const { run, setScrollLocked } = useSurface();
  const pan = useRef(new Animated.ValueXY()).current;
  const lifted = useRef(new Animated.Value(0)).current;
  const size = useRef({ h: 80 });
  const [dragging, setDragging] = useState(false);
  const latest = useRef(props);
  latest.current = props;

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          setScrollLocked(true);
          setDragging(true);
          Animated.spring(lifted, { toValue: 1, useNativeDriver: false, speed: 30 }).start();
        },
        onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], { useNativeDriver: false }),
        onPanResponderRelease: (_e, g) => finish(g.dx, g.dy),
        onPanResponderTerminate: (_e, g) => finish(g.dx, g.dy),
      }),
    [],
  );

  function finish(dx: number, dy: number) {
    const p = latest.current;
    setScrollLocked(false);
    setDragging(false);
    Animated.spring(lifted, { toValue: 0, useNativeDriver: false, speed: 30 }).start();
    const moved = Math.abs(dx) + Math.abs(dy) > 6;
    if (!moved) {
      pan.setValue({ x: 0, y: 0 });
      if (p.node.onTap) run(p.node.onTap as ActionSpec, p.scope);
      return;
    }
    const snap = (v: number) => (p.grid > 0 ? Math.round(v / p.grid) * p.grid : Math.round(v));
    const maxX = Math.max(0, (p.boardWidth() || 9999) - p.cardWidth);
    const maxY = Math.max(0, p.boardHeight - size.current.h);
    const nx = Math.min(maxX, Math.max(0, snap(p.x + dx)));
    const ny = Math.min(maxY, Math.max(0, snap(p.y + dy)));
    const as = typeof p.node.as === 'string' ? p.node.as : 'item';
    const actions: ActionSpec = [
      { type: 'set', path: `${as}.x`, value: nx },
      { type: 'set', path: `${as}.y`, value: ny },
      ...(p.node.onMove ? (Array.isArray(p.node.onMove) ? p.node.onMove : [p.node.onMove]) : []),
    ] as ActionSpec;
    run(actions, p.scope);
    pan.setValue({ x: 0, y: 0 });
  }

  const scale = lifted.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] });
  return (
    <Animated.View
      {...responder.panHandlers}
      onLayout={(e) => (size.current.h = e.nativeEvent.layout.height)}
      accessibilityHint="Drag to move"
      style={[
        { position: 'absolute', left: props.x, top: props.y, width: props.cardWidth, zIndex: dragging ? 10 : 1, transform: [{ translateX: pan.x }, { translateY: pan.y }, { scale }] },
        shadow(dragging ? 2 : 1),
      ]}
    >
      {props.children}
    </Animated.View>
  );
}
