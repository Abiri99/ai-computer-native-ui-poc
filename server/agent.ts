/// <reference types="node" />
/**
 * The in-app agent's backend. The app posts what the user typed (plus its screen size); the agent plans,
 * generates a surface, validates it with the same validator the app uses, and publishes it by writing the
 * live file, which the app picks up on its next poll.
 *
 * Generation is pluggable. This PoC ships a scripted generator: it replays surfaces that were authored by a
 * model (Claude) from docs/SURFACE_SPEC.md ahead of time, keyed by what the user asks for. A live model call
 * would replace `generate` and keep the rest of the pipeline (validate, publish, report) unchanged.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { validateSurface } from '../src/surface/validate';

export interface Screen { width: number; height: number; scale?: number; platform?: string }
export interface Message {
  id: number;
  role: 'user' | 'agent' | 'step';
  text: string;
  detail?: string;
  status?: 'running' | 'done' | 'failed';
  /** Set on the final message of a build: the app minimises the chat to show the new UI. */
  collapse?: boolean;
  at: number;
}
export interface TimelineEvent { t: number; type: string; [k: string]: unknown }

interface Recipe {
  match: RegExp;
  file: string;
  plan: string;
  components: string;
  reply: string;
}

const RECIPES: Recipe[] = [
  {
    match: /dark|dashboard|stats|modern/i,
    file: 'agent/recipes/library-dashboard.json',
    plan: 'Restyle the library: dark theme, Space Grotesk, stat cards that wrap with the screen width',
    components: 'theme · stat cards (text shrink) · wrap grid · same data and state',
    reply: 'Switched your library to a dark dashboard. Your books and progress are kept.',
  },
  {
    match: /read|book|library|shel/i,
    file: 'agent/recipes/library.json',
    plan: 'Reading-list app: shelves in a sidebar, book list, detail screen, add sheet, delete dialog',
    components: 'navigation · sidebar/drawer · menu · sheet · dialog · list · cards · progress · checkbox · text field',
    reply: 'Your reading list is ready. Open the sidebar for shelves, tap a book for details, or add one with +.',
  },
];

const HOME = 'agent/recipes/home.json';

export function createAgent(opts: { liveFile: string; root: string }) {
  let messages: Message[] = [];
  let timeline: TimelineEvent[] = [];
  let busy = false;
  let nextId = 1;
  let rev = 0;

  const log = (type: string, data: Record<string, unknown> = {}) => {
    timeline.push({ t: Date.now(), type, ...data });
  };
  const push = (m: Omit<Message, 'id' | 'at'>): Message => {
    const msg = { ...m, id: nextId++, at: Date.now() };
    messages.push(msg);
    rev++;
    return msg;
  };
  const update = (m: Message, patch: Partial<Message>) => {
    Object.assign(m, patch);
    rev++;
  };
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  async function step<T>(label: string, ms: number, work: () => Promise<T> | T, detail?: (r: T) => string): Promise<T> {
    const m = push({ role: 'step', text: label, status: 'running' });
    log('step.start', { label });
    const [r] = await Promise.all([work(), sleep(ms)]);
    const d = detail?.(r);
    update(m, { status: 'done', detail: d });
    log('step.done', { label, detail: d });
    return r;
  }

  async function handle(text: string, screen: Screen | undefined) {
    if (busy) return;
    busy = true;
    push({ role: 'user', text });
    log('user.message', { text, screen });
    try {
      const recipe = RECIPES.find((r) => r.match.test(text));
      if (!recipe) {
        await sleep(700);
        push({ role: 'agent', text: 'This demo build can make a reading list, then restyle it as a dark dashboard. Try asking for one of those.' });
        log('agent.reply', { text: 'unsupported request' });
        return;
      }
      const ctx = await step('Read request and device', 900, () => screen, (s) =>
        s ? `${s.platform ?? 'device'} ${s.width}×${s.height} pt · build one responsive layout` : 'no screen info');
      void ctx;
      await step('Plan the mini app', 1300, () => recipe.plan, (p) => p);
      log('ai.generate.start', { model: 'Claude (pre-generated for this demo)' });
      const surface = await step('Generate UI as JSON', 2200, async () => JSON.parse(await readFile(path.join(opts.root, recipe.file), 'utf8')), (s) =>
        `${recipe.components}`);
      const raw = JSON.stringify(surface, null, 2);
      log('ai.generate.done', { bytes: Buffer.byteLength(raw), id: surface.id });
      const result = await step('Validate against the spec', 800, () => validateSurface(surface), (r) =>
        r.ok ? `${r.stats.nodes} nodes · 0 errors · ${r.warnings.length} warnings` : `${r.errors.length} errors`);
      log('validate', { ok: result.ok, nodes: result.stats.nodes, errors: result.errors.length });
      if (!result.ok) {
        push({ role: 'agent', text: `The generated UI failed validation (${result.errors[0]?.message}). Nothing was published.` });
        return;
      }
      await step('Publish to the app', 500, () => writeFile(opts.liveFile, raw + '\n'), () => `${(Buffer.byteLength(raw) / 1024).toFixed(1)} KB · no app release`);
      log('publish', { id: surface.id, bytes: Buffer.byteLength(raw) });
      push({ role: 'agent', text: recipe.reply, collapse: true });
      log('agent.reply', { text: recipe.reply });
    } catch (e) {
      push({ role: 'agent', text: `Something went wrong: ${(e as Error).message}` });
      log('error', { message: (e as Error).message });
    } finally {
      busy = false;
      rev++;
    }
  }

  return {
    handle,
    log,
    conversation: () => ({ rev, busy, messages }),
    timeline: () => timeline,
    async reset() {
      messages = [];
      timeline = [];
      busy = false;
      rev++;
      const home = await readFile(path.join(opts.root, HOME), 'utf8');
      await writeFile(opts.liveFile, home);
      log('reset');
    },
  };
}
