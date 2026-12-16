/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { validateSurface } from '../src/surface/validate';
import { runAction } from '../src/surface/actions';
import { interpolate, test as cond, type Scope } from '../src/surface/expr';
import { mergeState } from '../src/surface/state';

const load = (f: string) => JSON.parse(readFileSync(f, 'utf8'));

test('every example and the live file are valid', () => {
  for (const f of [...readdirSync('examples').map((x) => `examples/${x}`), 'ui/surface.json']) {
    const r = validateSurface(load(f));
    assert.deepEqual(r.errors, [], f);
    assert.deepEqual(r.warnings, [], f);
  }
});

test('invalid surfaces report useful errors', () => {
  const r = validateSurface({
    version: 1,
    id: 'x',
    root: {
      type: 'stack',
      children: [
        { type: 'txt', value: 'a' },
        { type: 'text', value: '{{ item.title }}' },
        { type: 'button', label: 'Go', action: { type: 'launch' } },
        { type: 'list', items: 'state.rows', template: { type: 'checkbox', bind: 'index' } },
        { type: 'text', value: '{{ state.n | money }}' },
      ],
    },
  });
  assert.equal(r.ok, false);
  const msgs = r.errors.map((e) => e.message).join('\n');
  assert.match(msgs, /Unknown node type "txt"/);
  assert.match(msgs, /must start with one of: state/);
  assert.match(msgs, /Unknown action "launch"/);
  assert.match(msgs, /"index" is read-only/);
  assert.match(msgs, /Unknown filter "money"/);
});

const state = { draft: 'Buy milk', filter: 'open', tasks: [{ id: 'a', title: 'One', done: false }, { id: 'b', title: 'Two', done: true }] };
const scope: Scope = { state, vars: {} };

test('templates and filters', () => {
  assert.equal(interpolate('{{state.tasks | countTrue:done}} of {{state.tasks | count}}', scope), '1 of 2');
  assert.equal(interpolate('{{state.tasks | count}}', scope), 2);
  assert.equal(interpolate('{{state.missing | default:none}}', scope), 'none');
});

test('item-scoped toggle writes through to state', () => {
  const s: Scope = { state, vars: { item: { value: state.tasks[0], path: 'state.tasks.0' } } };
  const r = runAction({ type: 'toggle', path: 'item.done' }, state, s);
  assert.equal((r.state.tasks as typeof state.tasks)[0].done, true);
  assert.equal(state.tasks[0].done, false, 'state is not mutated');
});

test('guarded append sequence', () => {
  const add = {
    type: 'sequence' as const,
    when: { path: 'state.draft', empty: false },
    actions: [
      { type: 'append' as const, path: 'state.tasks', value: { id: { $fn: 'id' }, title: { $: 'state.draft' }, done: false } },
      { type: 'set' as const, path: 'state.draft', value: '' },
      { type: 'toast' as const, message: 'Added {{state.tasks | count}}' },
    ],
  };
  const r = runAction(add, state, scope);
  const tasks = r.state.tasks as typeof state.tasks;
  assert.equal(tasks.length, 3);
  assert.equal(tasks[2].title, 'Buy milk');
  assert.equal(r.state.draft, '');
  assert.deepEqual(r.toasts, ['Added 3']);
  assert.equal(runAction(add, r.state, { ...scope, state: r.state }).state.tasks, r.state.tasks, 'empty draft does nothing');
});

test('remove an item', () => {
  const s: Scope = { state, vars: { item: { value: state.tasks[1], path: 'state.tasks.1' } } };
  const r = runAction({ type: 'remove', path: 'item' }, state, s);
  assert.deepEqual((r.state.tasks as typeof state.tasks).map((t) => t.id), ['a']);
});

test('conditions', () => {
  assert.equal(cond({ any: [{ path: 'state.filter', equals: 'all' }, { path: 'state.filter', equals: { $: 'state.filter' } }] }, scope), true);
  assert.equal(cond({ path: 'state.draft', contains: 'MILK' }, scope), true);
  assert.equal(cond({ not: { path: 'state.tasks', empty: true } }, scope), true);
});

test('state survives an edit of the same surface', () => {
  const next = mergeState({ filter: 'all', tasks: [], query: '' }, { filter: 'done', tasks: [1], gone: true });
  assert.deepEqual(next, { filter: 'done', tasks: [1], query: '' });
});

test('sequence steps see changes made by earlier steps through item', () => {
  const st = { books: [{ id: 'a', pages: 10, total: 30, done: false }] };
  const s: Scope = { state: st, vars: { item: { value: st.books[0], path: 'state.books.0' } } };
  const r = runAction({
    type: 'sequence',
    actions: [
      { type: 'increment', path: 'item.pages', by: 20 },
      { type: 'set', path: 'item.done', value: true, when: { path: 'item.pages', gte: { $: 'item.total' } } },
    ],
  } as never, st, s);
  const b = (r.state.books as typeof st.books)[0];
  assert.equal(b.pages, 30);
  assert.equal(b.done, true);
});

test('remove with where filters a list by item', () => {
  const st = { books: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], target: 'b' };
  const r = runAction({ type: 'remove', path: 'state.books', where: { path: 'item.id', equals: { $: 'state.target' } } } as never, st, { state: st, vars: {} });
  assert.deepEqual((r.state.books as { id: string }[]).map((b) => b.id), ['a', 'c']);
});

const wrap = (root: unknown, extra: Record<string, unknown> = {}) => validateSurface({ version: 1, id: 't', root, ...extra });

test('screen is a read-only variable', () => {
  assert.equal(wrap({ type: 'text', value: '{{screen.width}}', visible: { path: 'screen.size', equals: 'regular' } }).ok, true);
  const r = wrap({ type: 'input', bind: 'screen.width' });
  assert.equal(r.ok, false);
});

test('overlays must be direct children of the root', () => {
  const dialog = { type: 'dialog', open: 'state.open', title: 'Hi' };
  assert.equal(wrap({ type: 'stack', children: [{ type: 'text', value: 'x' }, dialog] }, { state: { open: false } }).ok, true);
  const r = wrap({ type: 'stack', children: [{ type: 'stack', children: [dialog] }] }, { state: { open: false } });
  assert.equal(r.ok, false);
});

test('theme fonts are checked and usable by name', () => {
  const root = { type: 'text', value: 'x', font: 'Inter' };
  const ok = wrap(root, { theme: { fonts: { Inter: { '400': 'https://example.com/i.ttf' } } } });
  assert.deepEqual(ok.errors, []);
  assert.equal(wrap(root).ok, false, 'unknown font');
  assert.equal(wrap(root, { theme: { fonts: { Inter: 'http://example.com/i.ttf' } } }).ok, false, 'https only');
});

test('agent recipes are valid', () => {
  for (const f of readdirSync('agent/recipes')) {
    const r = validateSurface(load(`agent/recipes/${f}`));
    assert.deepEqual(r.errors, [], f);
  }
});
