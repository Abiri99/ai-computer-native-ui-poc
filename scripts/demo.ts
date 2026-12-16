/// <reference types="node" />
/**
 * Scripted demo: the user asks the in-app agent for a mini app, uses it, then asks for a redesign.
 * The app plays the taps and typing (with a touch indicator); the agent backend does the real work.
 *
 *   npm run demo                 # play on the running app
 *   npm run demo -- --record     # also record the iOS simulator to demo-out/phone.mov
 *
 * Writes demo-out/timeline.json (server + app events with timestamps), used by scripts/compose_video.py.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const BASE = process.env.DEMO_SERVER ?? 'http://localhost:8787';
const record = process.argv.includes('--record');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const post = (p: string, body: unknown = {}) =>
  fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());

const STEPS = [
  { wait: 1800 },
  { tap: 'agent.fab', note: 'Open the agent' },
  { type: 'agent.input', text: 'Build me a reading list with shelves in a sidebar. I want to add books and track my progress.', cps: 26 },
  { tap: 'agent.send', note: 'Send' },
  { waitFor: 'book.b2', timeout: 30000 },
  { wait: 2600 },
  { tap: 'book.b2', note: 'Open a book (navigation)' },
  { wait: 1200 },
  { tap: 'detail.pages', note: '+20 pages' },
  { tap: 'detail.pages' },
  { wait: 700 },
  { tap: 'detail.back', note: 'Back' },
  { wait: 900 },
  { tap: 'nav.menu', note: 'Open the sidebar' },
  { wait: 900 },
  { tap: 'shelf.wishlist', note: 'Switch shelf' },
  { wait: 1400 },
  { tap: 'nav.menu' },
  { wait: 700 },
  { tap: 'shelf.all' },
  { wait: 900 },
  { tap: 'more.b3', note: 'Open a menu' },
  { wait: 900 },
  { tap: 'remove.b3', note: 'Remove… opens a dialog' },
  { wait: 1400 },
  { tap: 'dialog.cancel' },
  { wait: 700 },
  { tap: 'book.add', note: 'Add a book (sheet)' },
  { wait: 800 },
  { type: 'add.title', text: 'Piranesi', cps: 14 },
  { type: 'add.author', text: 'Susanna Clarke', cps: 16 },
  { tap: 'add.save' },
  { wait: 2200 },
  { tap: 'agent.fab', note: 'Ask for a redesign' },
  { type: 'agent.input', text: 'Make it feel like a dark, modern dashboard with stats cards.', cps: 26 },
  { tap: 'agent.send' },
  { waitFor: 'stats.books', timeout: 30000 },
  { wait: 3200 },
  { tap: 'book.b1', note: 'Same data, new UI' },
  { wait: 1800 },
  { tap: 'detail.back' },
  { wait: 2500 },
];

async function main() {
  mkdirSync('demo-out', { recursive: true });
  await post('/agent/reset');
  console.log('Reset to the home screen; waiting for the app…');
  await sleep(3500);

  let rec: ReturnType<typeof spawn> | null = null;
  let recordStart = 0;
  if (record) {
    rec = spawn('xcrun', ['simctl', 'io', process.env.DEMO_DEVICE ?? 'booted', 'recordVideo', '--codec=h264', '--force', 'demo-out/phone.mov']);
    await new Promise<void>((resolve) => {
      const onData = (d: Buffer) => {
        if (d.toString().includes('Recording started')) {
          recordStart = Date.now();
          resolve();
        }
      };
      rec!.stdout?.on('data', onData);
      rec!.stderr?.on('data', onData);
      setTimeout(() => {
        recordStart ||= Date.now();
        resolve();
      }, 5000);
    });
    console.log('Recording…');
    await sleep(600);
  }

  const { runId } = (await post('/demo/run', { steps: STEPS })) as { runId: number };
  console.log(`Playing demo run ${runId} (${STEPS.length} steps)…`);
  const started = Date.now();
  for (;;) {
    await sleep(1000);
    const d = (await fetch(BASE + '/demo/script').then((r) => r.json())) as { runId: number; done: boolean };
    if (d.runId === runId && d.done) break;
    if (Date.now() - started > 5 * 60_000) throw new Error('Demo did not finish in 5 minutes');
  }
  await sleep(800);
  if (rec) {
    rec.kill('SIGINT');
    await new Promise((r) => rec!.on('exit', r));
  }
  const timeline = await fetch(BASE + '/timeline').then((r) => r.json());
  writeFileSync('demo-out/timeline.json', JSON.stringify({ recordStart, timeline }, null, 2));
  console.log(`Done in ${((Date.now() - started) / 1000).toFixed(1)} s. Wrote demo-out/timeline.json${record ? ' and demo-out/phone.mov' : ''}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
