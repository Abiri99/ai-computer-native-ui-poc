import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import type { LiveSnapshot } from './useLiveSurface';

const C = { ink: '#1C1B19', muted: '#77736B', paper: '#FFFFFFF2', line: '#E4E0D8', ok: '#2E7D4F', warn: '#B7791F', bad: '#B42318' };

function ago(t: number | null): string {
  if (!t) return '—';
  const s = Math.round((Date.now() - t) / 1000);
  return s < 2 ? 'just now' : s < 60 ? `${s}s ago` : `${Math.round(s / 60)}m ago`;
}

export function DevPanel(props: {
  live: LiveSnapshot;
  url: string;
  paused: boolean;
  preserved: boolean;
  onTogglePause: () => void;
  onReset: () => void;
  bottom: number;
}) {
  const { live, url, paused } = props;
  const [open, setOpen] = useState(false);
  const bad = live.errors.length > 0;
  const tone = paused ? C.muted : live.status === 'offline' ? C.bad : bad ? C.warn : live.status === 'live' ? C.ok : C.muted;
  const label = paused ? 'paused' : live.status === 'offline' ? 'offline' : bad ? `${live.errors.length} error${live.errors.length > 1 ? 's' : ''}` : live.status;

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', bottom: props.bottom + 22, left: 14, right: 14, alignItems: 'flex-start', flexDirection: 'column-reverse' }}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityLabel={`Live surface ${label}. Show details`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 999, backgroundColor: C.paper, borderWidth: 1, borderColor: C.line }}
      >
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: tone }} />
        <Text style={{ fontSize: 12, color: C.ink, fontWeight: '600' }}>{label}</Text>
        {live.version ? <Text style={{ fontSize: 11, color: C.muted, fontVariant: ['tabular-nums'] }}>{live.version.slice(0, 7)}</Text> : null}
      </Pressable>
      {open ? (
        <View style={{ marginBottom: 6, width: '100%', maxWidth: 420, maxHeight: 420, borderRadius: 14, backgroundColor: C.paper, borderWidth: 1, borderColor: C.line, padding: 14, gap: 10 }}>
          <Row k="Source" v={url} />
          <Row k="File" v={live.file ?? '—'} />
          <Row k="Surface" v={live.surface ? `${live.surface.id}${live.surface.title ? ` · ${live.surface.title}` : ''}` : '—'} />
          <Row k="Updated" v={ago(live.updatedAt)} />
          {live.lastError ? <Row k="Network" v={live.lastError} color={C.bad} /> : null}
          {props.preserved ? <Text style={{ fontSize: 12, color: C.muted }}>State is kept across edits. Reset to load the file's initial state.</Text> : null}
          {live.errors.length || live.warnings.length ? (
            <ScrollView style={{ maxHeight: 180 }}>
              {live.errors.map((e, i) => (
                <Text key={`e${i}`} style={{ fontSize: 12, color: C.bad, marginBottom: 4 }}>✕ {e.path}: {e.message}</Text>
              ))}
              {live.warnings.map((e, i) => (
                <Text key={`w${i}`} style={{ fontSize: 12, color: C.warn, marginBottom: 4 }}>! {e.path}: {e.message}</Text>
              ))}
            </ScrollView>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn label="Reset state" onPress={props.onReset} />
            <Btn label={paused ? 'Resume' : 'Pause'} onPress={props.onTogglePause} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

function Row({ k, v, color }: { k: string; v: string; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Text style={{ width: 62, fontSize: 12, color: C.muted }}>{k}</Text>
      <Text selectable style={{ flex: 1, fontSize: 12, color: color ?? C.ink }}>{v}</Text>
    </View>
  );
}

function Btn({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ paddingVertical: 7, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: C.line, opacity: pressed ? 0.6 : 1 })}>
      <Text style={{ fontSize: 13, color: C.ink, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

export function ErrorBanner({ live, bottom }: { live: LiveSnapshot; bottom: number }) {
  if (!live.errors.length || !live.surface) return null;
  const first = live.errors[0];
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 12, right: 12, bottom: bottom + 76, padding: 12, borderRadius: 12, backgroundColor: '#FDF1EF', borderWidth: 1, borderColor: '#E5A29B' }}>
      <Text style={{ fontSize: 13, fontWeight: '700', color: C.bad }}>Latest edit is invalid. Showing the last valid version.</Text>
      <Text numberOfLines={2} style={{ fontSize: 12, color: C.bad, marginTop: 3 }}>{first.path}: {first.message}</Text>
    </View>
  );
}
