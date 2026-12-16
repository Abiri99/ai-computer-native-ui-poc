import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { POLL_MS, serverBase, surfaceUrl } from './src/live/config';
import { AgentPanel } from './src/agent/AgentPanel';
import { DemoRunner } from './src/live/DemoRunner';
import { loadFonts } from './src/renderer/fonts';
import type { Surface } from './src/surface/types';
import { DevPanel, ErrorBanner } from './src/live/DevPanel';
import { SurfaceHost, type SurfaceHostHandle } from './src/live/SurfaceHost';
import { useLiveSurface } from './src/live/useLiveSurface';

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

function Main() {
  const url = useMemo(surfaceUrl, []);
  const [paused, setPaused] = useState(false);
  const live = useLiveSurface(url, POLL_MS, paused);
  const base = useMemo(serverBase, []);
  const shown = usePreparedSurface(live.surface, live.version, base);
  const insets = useSafeAreaInsets();
  const host = useRef<SurfaceHostHandle | null>(null);
  const [preserved, setPreserved] = useState(false);
  const [overlay, setOverlay] = useState(false);
  const onReady = useCallback((h: SurfaceHostHandle & { preserved: boolean }) => {
    host.current = h;
    setPreserved(h.preserved);
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: '#F7F6F3' }}>
      {shown.surface ? (
        <SurfaceHost surface={shown.surface} version={shown.version} onReady={onReady} onOverlay={setOverlay} />
      ) : (
        <Waiting url={url} status={live.status} error={live.lastError} issues={live.errors.map((e) => `${e.path}: ${e.message}`)} />
      )}
      <ErrorBanner live={live} bottom={insets.bottom} />
      {overlay ? null : <DevPanel
        live={live}
        url={url}
        paused={paused}
        preserved={preserved}
        bottom={insets.bottom}
        onTogglePause={() => setPaused((p) => !p)}
        onReset={() => host.current?.reset()}
      />}
      <AgentPanel base={base} hideButton={overlay} />
      <DemoRunner base={base} />
    </View>
  );
}

/**
 * Keeps showing the previous surface until a new one's fonts are downloaded (at most 4 s), so the switch
 * happens once, fully styled. Reports each applied version to the server timeline.
 */
function usePreparedSurface(surface: Surface | null, version: string | null, base: string) {
  const [shown, setShown] = useState<{ surface: Surface | null; version: string | null }>({ surface: null, version: null });
  const latest = useRef<string | null>(null);
  useEffect(() => {
    if (!surface || version === latest.current) return;
    latest.current = version;
    const received = Date.now();
    const timeout = new Promise((r) => setTimeout(r, 4000));
    Promise.race([loadFonts(surface.theme?.fonts), timeout]).then(() => {
      if (latest.current !== version) return; // a newer version arrived meanwhile
      setShown({ surface, version });
      fetch(`${base}/timeline`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'app.applied', id: surface.id, version, prepareMs: Date.now() - received }),
      }).catch(() => {});
    });
  }, [surface, version, base]);
  return shown;
}

function Waiting({ url, status, error, issues }: { url: string; status: string; error: string | null; issues: string[] }) {
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 28, gap: 12 }}>
      <StatusBar style="dark" />
      {status === 'connecting' ? <ActivityIndicator /> : null}
      <Text style={{ fontSize: 24, fontWeight: '700', color: '#1C1B19' }}>{issues.length ? 'The surface file has errors' : 'Waiting for the surface server'}</Text>
      {issues.length ? (
        issues.slice(0, 8).map((m, i) => <Text key={i} style={{ fontSize: 13, color: '#B42318' }}>✕ {m}</Text>)
      ) : (
        <>
          <Text style={{ fontSize: 15, lineHeight: 22, color: '#55514A' }}>
            Run <Text style={{ fontFamily: 'Menlo', fontWeight: '600' }}>npm run ui</Text> in the project folder. The app checks for changes every second.
          </Text>
          <Text selectable style={{ fontSize: 13, color: '#77736B' }}>{url}</Text>
          {error ? <Text style={{ fontSize: 13, color: '#B42318' }}>{error}</Text> : null}
        </>
      )}
    </View>
  );
}
