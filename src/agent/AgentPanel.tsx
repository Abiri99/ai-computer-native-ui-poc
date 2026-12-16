import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDemoTarget, type NativeView } from '../live/demo';

interface Message {
  id: number;
  role: 'user' | 'agent' | 'step';
  text: string;
  detail?: string;
  status?: 'running' | 'done' | 'failed';
  collapse?: boolean;
}

const C = { bg: '#121316', card: '#1C1E23', line: '#2A2D34', text: '#F3F4F6', muted: '#9BA1AD', accent: '#8B7CFF', ok: '#4ADE80' };

/**
 * The app's own agent chat (not part of any surface). Messages go to the backend, which builds and publishes
 * a new surface; the live poller then swaps the UI. The chat minimises itself when a build is published.
 */
export function AgentPanel({ base, hideButton }: { base: string; hideButton?: boolean }) {
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const rev = useRef(-1);
  const lastCollapse = useRef(0);
  const anim = useRef(new Animated.Value(0)).current;
  const scroll = useRef<NativeView | null>(null);

  useEffect(() => {
    Animated.timing(anim, { toValue: open ? 1 : 0, duration: 300, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [open]);

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const r = await fetch(`${base}/agent/conversation`, { cache: 'no-store' });
        const c = (await r.json()) as { rev: number; busy: boolean; messages: Message[] };
        if (c.rev !== rev.current) {
          const first = rev.current === -1;
          rev.current = c.rev;
          setMessages(c.messages);
          setBusy(c.busy);
          const done = [...c.messages].reverse().find((m) => m.collapse);
          if (done && done.id > lastCollapse.current) {
            // A build was just published: step aside so the new UI is visible.
            if (!first) setTimeout(() => setOpen(false), 1500);
            lastCollapse.current = done.id;
          }
          if (c.messages.length === 0) lastCollapse.current = 0;
        }
      } catch {
        // offline: the dev pill already says so
      }
      if (!stop) setTimeout(tick, 400);
    };
    tick();
    return () => {
      stop = true;
    };
  }, [base]);

  useEffect(() => {
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
  }, [messages]);

  const send = () => {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft('');
    fetch(`${base}/agent/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, screen: { width: Math.round(win.width), height: Math.round(win.height), platform: Platform.OS } }),
    }).catch(() => {});
  };

  const fab = useDemoTarget('agent.fab', { press: () => setOpen(true) });
  const input = useDemoTarget('agent.input', { setText: setDraft, press: () => {} });
  const sendBtn = useDemoTarget('agent.send', { press: send });
  const closeBtn = useDemoTarget('agent.close', { press: () => setOpen(false) });

  const height = Math.min(win.height * 0.56, 520);
  const width = Math.min(win.width, 560);

  return (
    <>
      <Animated.View
        pointerEvents={open || hideButton ? 'none' : 'box-none'}
        style={{ position: 'absolute', right: 16, bottom: insets.bottom + 14, opacity: hideButton ? 0 : anim.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }}
      >
        <Pressable
          ref={fab}
          accessibilityRole="button"
          accessibilityLabel="Ask the agent"
          onPress={() => setOpen(true)}
          style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 50, paddingHorizontal: 18, borderRadius: 25, backgroundColor: C.bg, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } }, pressed && { opacity: 0.8 }]}
        >
          <Text style={{ color: C.accent, fontSize: 18 }}>✦</Text>
          <Text style={{ color: C.text, fontSize: 16, fontWeight: '600' }}>{busy ? 'Building…' : 'Ask AI'}</Text>
          {busy ? <ActivityIndicator color={C.accent} size="small" /> : null}
        </Pressable>
      </Animated.View>

      <KeyboardAvoidingView
        pointerEvents={open ? 'box-none' : 'none'}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' }}
      >
        <Animated.View
          style={{
            width,
            height: height + insets.bottom,
            backgroundColor: C.bg,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            paddingBottom: insets.bottom + 8,
            shadowColor: '#000',
            shadowOpacity: 0.35,
            shadowRadius: 24,
            transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [height + insets.bottom + 40, 0] }) }],
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingTop: 14, paddingBottom: 10, gap: 10 }}>
            <Text style={{ color: C.accent, fontSize: 18 }}>✦</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.text, fontSize: 17, fontWeight: '700' }}>Agent</Text>
              <Text style={{ color: C.muted, fontSize: 12 }}>Builds and changes this app's UI</Text>
            </View>
            <Pressable ref={closeBtn} accessibilityLabel="Minimise" hitSlop={10} onPress={() => setOpen(false)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: C.muted, fontSize: 22 }}>⌄</Text>
            </Pressable>
          </View>
          <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 10 }}>
            {messages.length === 0 ? <Text style={{ color: C.muted, fontSize: 15, lineHeight: 21 }}>Describe a screen or a mini app. The UI changes here, with no app update.</Text> : null}
            {messages.map((m) => <Bubble key={m.id} m={m} />)}
          </ScrollView>
          <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingTop: 8, alignItems: 'flex-end' }}>
            <View ref={input} style={{ flex: 1 }}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder="Ask for a change…"
                placeholderTextColor={C.muted}
                multiline
                style={{ minHeight: 46, maxHeight: 110, color: C.text, fontSize: 16, backgroundColor: C.card, borderRadius: 16, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12, borderWidth: 1, borderColor: C.line }}
              />
            </View>
            <Pressable
              ref={sendBtn}
              accessibilityRole="button"
              accessibilityLabel="Send"
              onPress={send}
              disabled={!draft.trim() || busy}
              style={({ pressed }) => [{ width: 46, height: 46, borderRadius: 23, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center', opacity: !draft.trim() || busy ? 0.4 : pressed ? 0.8 : 1 }]}
            >
              <Text style={{ color: '#FFF', fontSize: 20, fontWeight: '800' }}>↑</Text>
            </Pressable>
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
    </>
  );
}

function Bubble({ m }: { m: Message }) {
  if (m.role === 'user') {
    return (
      <View style={{ alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: C.accent, borderRadius: 18, borderBottomRightRadius: 6, paddingVertical: 10, paddingHorizontal: 14 }}>
        <Text style={{ color: '#FFF', fontSize: 15, lineHeight: 21 }}>{m.text}</Text>
      </View>
    );
  }
  if (m.role === 'step') {
    return (
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingLeft: 2 }}>
        <View style={{ width: 18, height: 20, alignItems: 'center', justifyContent: 'center' }}>
          {m.status === 'running' ? <ActivityIndicator size="small" color={C.accent} /> : <Text style={{ color: m.status === 'failed' ? '#F87171' : C.ok, fontSize: 14, fontWeight: '800' }}>{m.status === 'failed' ? '✕' : '✓'}</Text>}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: C.text, fontSize: 14, fontWeight: '600' }}>{m.text}</Text>
          {m.detail ? <Text style={{ color: C.muted, fontSize: 12, lineHeight: 17, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) }}>{m.detail}</Text> : null}
        </View>
      </View>
    );
  }
  return (
    <View style={{ alignSelf: 'flex-start', maxWidth: '90%', backgroundColor: C.card, borderRadius: 18, borderBottomLeftRadius: 6, paddingVertical: 10, paddingHorizontal: 14, borderWidth: 1, borderColor: C.line }}>
      <Text style={{ color: C.text, fontSize: 15, lineHeight: 21 }}>{m.text}</Text>
    </View>
  );
}
