/// <reference types="node" />
/**
 * Serves one surface JSON file to the app. Re-reads the file on every request, so any editor
 * (or Claude) can change it and the app picks it up on its next poll.
 *
 *   npm run ui                       # serves ui/surface.json
 *   npm run ui -- examples/board.json
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { LIMITS, validateSurface, type Issue } from '../src/surface/validate';
import { createAgent } from './agent';

const file = path.resolve(process.argv[2] ?? process.env.SURFACE_FILE ?? 'ui/surface.json');
const port = Number(process.env.PORT ?? 8787);
const rel = path.relative(process.cwd(), file);
const agent = createAgent({ liveFile: file, root: process.cwd() });
/** Scripted demo (npm run demo): the app polls for it and plays the taps and typing it lists. */
let demo: { runId: number; steps: unknown[]; done: boolean } = { runId: 0, steps: [], done: true };

function body(req: import('node:http').IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        resolve({});
      }
    });
  });
}
const json = (res: import('node:http').ServerResponse, v: unknown) => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(v));

interface Payload {
  version: string;
  file: string;
  surface: unknown;
  errors: Issue[];
  warnings: Issue[];
  nodes?: number;
}

async function load(): Promise<Payload> {
  let raw: string;
  try {
    raw = await readFile(file, 'utf8');
  } catch (e) {
    return { version: 'missing', file: rel, surface: null, errors: [{ path: '(file)', message: `Cannot read ${rel}: ${(e as Error).message}` }], warnings: [] };
  }
  const version = createHash('sha1').update(raw).digest('hex').slice(0, 12);
  if (Buffer.byteLength(raw) > LIMITS.bytes) {
    return { version, file: rel, surface: null, errors: [{ path: '(file)', message: `File is larger than ${LIMITS.bytes} bytes` }], warnings: [] };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    return { version, file: rel, surface: null, errors: [{ path: '(file)', message: `Invalid JSON: ${(e as Error).message}` }], warnings: [] };
  }
  const result = validateSurface(parsed);
  return { version, file: rel, surface: result.ok ? parsed : null, errors: result.errors, warnings: result.warnings, nodes: result.stats.nodes };
}

let lastVersion = '';
function report(p: Payload) {
  if (p.version === lastVersion) return;
  lastVersion = p.version;
  const time = new Date().toLocaleTimeString();
  if (p.errors.length) {
    console.log(`\x1b[31m✕ ${time}  ${rel} has ${p.errors.length} error(s); devices keep the last valid version\x1b[0m`);
    for (const e of p.errors.slice(0, 12)) console.log(`    ${e.path}: ${e.message}`);
  } else {
    const id = (p.surface as { id?: string }).id;
    console.log(`\x1b[32m✓ ${time}  ${rel} → "${id}" v${p.version} (${p.nodes} nodes)\x1b[0m`);
  }
  for (const w of p.warnings.slice(0, 12)) console.log(`\x1b[33m    ! ${w.path}: ${w.message}\x1b[0m`);
}

const server = createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'If-None-Match, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'ETag');
  res.setHeader('Cache-Control', 'no-store');
  const url = new URL(req.url ?? '/', 'http://local');
  if (req.method === 'OPTIONS') return void res.writeHead(204).end();
  if (url.pathname === '/health') return void res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok');
  if (url.pathname === '/agent/conversation') return void json(res, agent.conversation());
  if (url.pathname === '/agent/message' && req.method === 'POST') {
    const b = await body(req);
    if (typeof b.text === 'string' && b.text.trim()) void agent.handle(b.text.trim(), b.screen as never);
    return void json(res, { ok: true });
  }
  if (url.pathname === '/agent/reset' && req.method === 'POST') {
    await agent.reset();
    demo = { runId: demo.runId, steps: [], done: true };
    return void json(res, { ok: true });
  }
  if (url.pathname === '/timeline' && req.method === 'POST') {
    const b = await body(req);
    agent.log(String(b.type ?? 'app'), b);
    return void json(res, { ok: true });
  }
  if (url.pathname === '/timeline') return void json(res, agent.timeline());
  if (url.pathname === '/demo/run' && req.method === 'POST') {
    const b = await body(req);
    demo = { runId: demo.runId + 1, steps: Array.isArray(b.steps) ? b.steps : [], done: false };
    agent.log('demo.start', { runId: demo.runId, steps: demo.steps.length });
    return void json(res, { runId: demo.runId });
  }
  if (url.pathname === '/demo/done' && req.method === 'POST') {
    demo.done = true;
    agent.log('demo.done', { runId: demo.runId });
    return void json(res, { ok: true });
  }
  if (url.pathname === '/demo/script') return void json(res, demo);
  if (url.pathname !== '/surface' && url.pathname !== '/') return void res.writeHead(404).end();
  const payload = await load();
  report(payload);
  res.setHeader('ETag', payload.version);
  if (req.headers['if-none-match'] === payload.version) return void res.writeHead(304).end();
  res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(payload));
});

server.listen(port, '0.0.0.0', async () => {
  const lan = Object.values(networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i!.address);
  console.log(`\nServing ${rel}`);
  console.log(`  iOS simulator     http://localhost:${port}/surface`);
  console.log(`  Android emulator  http://10.0.2.2:${port}/surface`);
  for (const ip of lan) console.log(`  Phone on Wi-Fi    http://${ip}:${port}/surface`);
  console.log('\nEdit the file; connected apps update within a second.\n');
  report(await load());
});
