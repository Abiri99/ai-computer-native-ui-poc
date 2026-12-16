import { FILTERS, isLiteral, parseExpr, TEMPLATE_RE } from './expr';

export interface Issue {
  path: string;
  message: string;
}
export interface ValidationResult {
  ok: boolean;
  errors: Issue[];
  warnings: Issue[];
  stats: { nodes: number; depth: number };
}

export const LIMITS = { nodes: 1500, depth: 32, bytes: 300_000 };

type Kind =
  | 'string' | 'number' | 'boolean' | 'color' | 'template' | 'numOrTemplate' | 'dim'
  | 'node' | 'nodes' | 'action' | 'condition' | 'path' | 'wpath' | 'options' | 'sort'
  | 'boolOrCondition' | 'boolOrNumber' | 'font' | 'screens' | 'menuItems' | 'dialogActions'
  | { enum: readonly string[] };

const e = (...values: string[]) => ({ enum: values }) as const;

const LAYOUT: Record<string, Kind> = {
  flex: 'number',
  alignSelf: e('start', 'center', 'end', 'stretch'),
  margin: 'number', marginX: 'number', marginY: 'number',
  marginTop: 'number', marginBottom: 'number', marginLeft: 'number', marginRight: 'number',
  width: 'dim', height: 'dim', minHeight: 'number', maxWidth: 'number', minWidth: 'number', maxHeight: 'number', opacity: 'number',
};

const COMMON: Record<string, Kind> = { type: 'string', id: 'string', visible: 'condition', ...LAYOUT };

const BOX: Record<string, Kind> = {
  direction: e('column', 'row'),
  gap: 'number',
  padding: 'number', paddingX: 'number', paddingY: 'number',
  paddingTop: 'number', paddingBottom: 'number', paddingLeft: 'number', paddingRight: 'number',
  background: 'color', radius: 'number', borderWidth: 'number', borderColor: 'color',
  align: e('start', 'center', 'end', 'stretch', 'baseline'),
  justify: e('start', 'center', 'end', 'between', 'around', 'evenly'),
  wrap: 'boolean',
  shadow: e('none', 'soft', 'lifted'),
};

const TEXT_STYLE: Record<string, Kind> = {
  variant: e('display', 'title', 'headline', 'body', 'callout', 'caption', 'label', 'mono'),
  color: 'color', size: 'number',
  weight: e('regular', 'medium', 'semibold', 'bold', 'heavy'),
  align: e('left', 'center', 'right'),
  lines: 'number', italic: 'boolean', font: 'font',
  strike: 'boolOrCondition',
  truncate: e('tail', 'head', 'middle', 'clip'),
  shrink: 'boolOrNumber',
};

export const BUILTIN_FONTS = ['system', 'serif', 'mono', 'rounded'];
/** Overlay nodes render above the whole screen, so they must be direct children of the root. */
export const OVERLAY_TYPES = new Set(['drawer', 'sheet', 'dialog']);
const BUTTON_VARIANTS = e('primary', 'secondary', 'ghost', 'danger');

export const NODE_TYPES: Record<string, { props: Record<string, Kind>; required?: string[] }> = {
  stack: { props: { ...BOX, children: 'nodes', action: 'action' } },
  scroll: { props: { ...BOX, children: 'nodes', horizontal: 'boolean' } },
  text: { props: { value: 'template', ...TEXT_STYLE }, required: ['value'] },
  image: {
    props: { src: 'template', aspectRatio: 'number', radius: 'number', fit: e('cover', 'contain'), background: 'color' },
    required: ['src'],
  },
  button: {
    props: {
      label: 'template', variant: e('primary', 'secondary', 'ghost', 'danger'), action: 'action',
      disabled: 'boolOrCondition', icon: 'string', size: e('sm', 'md', 'lg'), full: 'boolean', color: 'color',
    },
    required: ['label', 'action'],
  },
  toggle: { props: { bind: 'wpath', label: 'template', onChange: 'action' }, required: ['bind'] },
  checkbox: {
    props: { bind: 'wpath', label: 'template', strikeWhenChecked: 'boolean', onChange: 'action', color: 'color' },
    required: ['bind'],
  },
  input: {
    props: {
      bind: 'wpath', placeholder: 'template', label: 'template', multiline: 'boolean', submit: 'action',
      keyboard: e('default', 'number', 'email'), background: 'color',
    },
    required: ['bind'],
  },
  segmented: { props: { bind: 'wpath', options: 'options', onChange: 'action' }, required: ['bind', 'options'] },
  chips: { props: { bind: 'wpath', options: 'options', onChange: 'action' }, required: ['bind', 'options'] },
  list: {
    props: {
      ...BOX, items: 'path', as: 'string', where: 'condition', sortBy: 'sort', groupBy: 'string',
      header: 'node', template: 'node', empty: 'node', separator: 'boolean', limit: 'number', groupGap: 'number',
    },
    required: ['items', 'template'],
  },
  board: {
    props: {
      items: 'path', as: 'string', template: 'node', height: 'number', cardWidth: 'number', grid: 'number',
      gridLines: 'boolean', background: 'color', radius: 'number', onTap: 'action', onMove: 'action',
    },
    required: ['items', 'template'],
  },
  divider: { props: { color: 'color', thickness: 'number', inset: 'number' } },
  spacer: { props: { size: 'number' } },
  badge: {
    props: { label: 'template', tone: e('neutral', 'accent', 'success', 'warning', 'danger'), color: 'color', background: 'color' },
    required: ['label'],
  },
  progress: { props: { value: 'numOrTemplate', max: 'numOrTemplate', color: 'color', track: 'color', thickness: 'number' }, required: ['value'] },
  screens: { props: { bind: 'wpath', screens: 'screens', transition: e('slide', 'fade', 'none') }, required: ['bind', 'screens'] },
  section: { props: { ...BOX, title: 'template', caption: 'template', trailing: 'node', card: 'boolean', children: 'nodes' }, required: ['title'] },
  menu: {
    props: { label: 'template', icon: 'string', items: 'menuItems', variant: BUTTON_VARIANTS, size: e('sm', 'md', 'lg'), color: 'color' },
    required: ['items'],
  },
  drawer: { props: { ...BOX, open: 'wpath', side: e('left', 'right'), children: 'nodes' }, required: ['open', 'children'] },
  sheet: { props: { ...BOX, open: 'wpath', title: 'template', children: 'nodes' }, required: ['open', 'children'] },
  dialog: {
    props: { open: 'wpath', title: 'template', message: 'template', children: 'nodes', actions: 'dialogActions', dismissable: 'boolean' },
    required: ['open', 'title'],
  },
};

const THEME_KEYS: Record<string, Kind> = {
  scheme: e('light', 'dark'), background: 'color', surface: 'color', text: 'color', muted: 'color',
  accent: 'color', accentText: 'color', border: 'color', success: 'color', warning: 'color',
  danger: 'color', font: 'font', radius: 'number', fonts: 'string',
};
const TOP: Record<string, Kind | 'object'> = {
  $schema: 'string', version: 'number', id: 'string', title: 'string', stateVersion: 'string',
  layout: e('scroll', 'fixed'), theme: 'object', state: 'object', root: 'node',
};

const THEME_TOKENS = new Set(['background', 'surface', 'text', 'muted', 'accent', 'accentText', 'border', 'success', 'warning', 'danger']);
const COLOR_RE = /^(#[0-9a-fA-F]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|transparent|[a-zA-Z]+)$/;

const ACTIONS: Record<string, { required: string[]; props: string[] }> = {
  set: { required: ['path', 'value'], props: ['path', 'value'] },
  toggle: { required: ['path'], props: ['path'] },
  increment: { required: ['path'], props: ['path', 'by'] },
  append: { required: ['path', 'value'], props: ['path', 'value'] },
  remove: { required: ['path'], props: ['path', 'where'] },
  toast: { required: ['message'], props: ['message'] },
  sequence: { required: ['actions'], props: ['actions'] },
};
const COND_KEYS = new Set(['path', 'equals', 'notEquals', 'in', 'truthy', 'empty', 'gt', 'gte', 'lt', 'lte', 'contains', 'all', 'any', 'not']);

interface Ctx {
  errors: Issue[];
  warnings: Issue[];
  nodes: number;
  depth: number;
  fonts: Set<string>;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function closest(word: string, options: string[]): string | null {
  const lower = word.toLowerCase();
  return options.find((o) => o.toLowerCase() === lower || o.toLowerCase().startsWith(lower.slice(0, 3))) ?? null;
}

function checkPath(path: unknown, at: string, vars: Set<string>, ctx: Ctx, writable: boolean): void {
  if (typeof path !== 'string' || !path.trim()) {
    ctx.errors.push({ path: at, message: 'Expected a path string such as "state.tasks" or "item.done"' });
    return;
  }
  const head = path.trim().split('.')[0];
  if (head !== 'state' && !vars.has(head)) {
    const known = ['state', ...vars].join(', ');
    ctx.errors.push({ path: at, message: `Path "${path}" must start with one of: ${known}` });
    return;
  }
  if (writable && (head === 'index' || head === 'group' || head === 'screen')) {
    ctx.errors.push({ path: at, message: `"${head}" is read-only; write to state or an item instead` });
  }
}

function checkTemplate(value: string, at: string, vars: Set<string>, ctx: Ctx): void {
  for (const m of value.matchAll(TEMPLATE_RE)) {
    const { head, filters } = parseExpr(m[1]);
    if (!isLiteral(head)) checkPath(head, at, vars, ctx, false);
    for (const f of filters) {
      const name = f.split(':')[0].trim();
      if (!(FILTERS as readonly string[]).includes(name)) {
        ctx.errors.push({ path: at, message: `Unknown filter "${name}". Use: ${FILTERS.join(', ')}` });
      }
    }
  }
  const open = (value.match(/\{\{/g) ?? []).length;
  const close = (value.match(/\}\}/g) ?? []).length;
  if (open !== close) ctx.errors.push({ path: at, message: 'Unbalanced {{ }} in template' });
}

function checkValue(value: unknown, at: string, vars: Set<string>, ctx: Ctx): void {
  if (typeof value === 'string') return checkTemplate(value, at, vars, ctx);
  if (Array.isArray(value)) return value.forEach((v, i) => checkValue(v, `${at}[${i}]`, vars, ctx));
  if (isObj(value)) {
    const keys = Object.keys(value);
    if (keys.length === 1 && keys[0] === '$') return checkPath(value.$, `${at}.$`, vars, ctx, false);
    if (keys.length === 1 && keys[0] === '$fn') {
      if (value.$fn !== 'id' && value.$fn !== 'now') ctx.errors.push({ path: at, message: '$fn must be "id" or "now"' });
      return;
    }
    for (const k of keys) checkValue(value[k], `${at}.${k}`, vars, ctx);
  }
}

function checkCondition(c: unknown, at: string, vars: Set<string>, ctx: Ctx): void {
  if (!isObj(c)) {
    ctx.errors.push({ path: at, message: 'Expected a condition object, e.g. { "path": "item.done", "truthy": true }' });
    return;
  }
  for (const k of Object.keys(c)) {
    if (!COND_KEYS.has(k)) ctx.errors.push({ path: `${at}.${k}`, message: `Unknown condition key "${k}". Use: ${[...COND_KEYS].join(', ')}` });
  }
  if (c.path !== undefined) checkPath(c.path, `${at}.path`, vars, ctx, false);
  for (const k of ['equals', 'notEquals', 'gt', 'gte', 'lt', 'lte', 'contains', 'in']) {
    if (k in c) checkValue(c[k], `${at}.${k}`, vars, ctx);
  }
  if (c.in !== undefined && !Array.isArray(c.in)) ctx.errors.push({ path: `${at}.in`, message: 'Expected an array' });
  for (const k of ['all', 'any']) {
    if (c[k] === undefined) continue;
    if (!Array.isArray(c[k])) ctx.errors.push({ path: `${at}.${k}`, message: 'Expected an array of conditions' });
    else (c[k] as unknown[]).forEach((x, i) => checkCondition(x, `${at}.${k}[${i}]`, vars, ctx));
  }
  if (c.not !== undefined) checkCondition(c.not, `${at}.not`, vars, ctx);
  const tests = ['equals', 'notEquals', 'in', 'truthy', 'empty', 'gt', 'gte', 'lt', 'lte', 'contains'].some((k) => k in c);
  if (tests && c.path === undefined) ctx.errors.push({ path: at, message: 'A comparison needs a "path"' });
}

function checkAction(a: unknown, at: string, vars: Set<string>, ctx: Ctx): void {
  if (Array.isArray(a)) return a.forEach((x, i) => checkAction(x, `${at}[${i}]`, vars, ctx));
  if (!isObj(a)) {
    ctx.errors.push({ path: at, message: 'Expected an action object or array of actions' });
    return;
  }
  const spec = typeof a.type === 'string' ? ACTIONS[a.type] : undefined;
  if (!spec) {
    ctx.errors.push({ path: `${at}.type`, message: `Unknown action "${String(a.type)}". Use: ${Object.keys(ACTIONS).join(', ')}` });
    return;
  }
  for (const r of spec.required) if (!(r in a)) ctx.errors.push({ path: at, message: `${a.type} action needs "${r}"` });
  for (const k of Object.keys(a)) {
    if (k !== 'type' && k !== 'when' && !spec.props.includes(k)) ctx.warnings.push({ path: `${at}.${k}`, message: `Unknown key "${k}" on ${a.type} action (ignored)` });
  }
  if (a.when !== undefined) checkCondition(a.when, `${at}.when`, vars, ctx);
  if (a.type === 'remove' && a.where !== undefined) checkCondition(a.where, `${at}.where`, new Set([...vars, 'item']), ctx);
  if (typeof a.path === 'string' || 'path' in a) checkPath(a.path, `${at}.path`, vars, ctx, true);
  if ('value' in a) checkValue(a.value, `${at}.value`, vars, ctx);
  if (a.type === 'toast' && typeof a.message === 'string') checkTemplate(a.message, `${at}.message`, vars, ctx);
  if (a.type === 'increment' && a.by !== undefined && typeof a.by !== 'number') ctx.errors.push({ path: `${at}.by`, message: 'Expected a number' });
  if (a.type === 'sequence') {
    if (!Array.isArray(a.actions)) ctx.errors.push({ path: `${at}.actions`, message: 'Expected an array of actions' });
    else checkAction(a.actions, `${at}.actions`, vars, ctx);
  }
}

function checkKind(value: unknown, kind: Kind, at: string, vars: Set<string>, ctx: Ctx, depth: number): void {
  const err = (message: string): void => {
    ctx.errors.push({ path: at, message });
  };
  if (typeof kind === 'object') {
    if (typeof value !== 'string' || !kind.enum.includes(value)) err(`Expected one of: ${kind.enum.join(', ')}`);
    return;
  }
  switch (kind) {
    case 'string':
      if (typeof value !== 'string') err('Expected a string');
      return;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) err('Expected a number');
      return;
    case 'boolean':
      if (typeof value !== 'boolean') err('Expected true or false');
      return;
    case 'color':
      if (typeof value === 'string' && value.includes('{{')) return checkTemplate(value, at, vars, ctx);
      if (typeof value !== 'string' || !(THEME_TOKENS.has(value) || COLOR_RE.test(value))) err('Expected a color: a theme token (accent, muted, …), #hex / rgba(), or a template like "{{item.color}}"');
      return;
    case 'template':
      if (typeof value === 'number') return;
      if (typeof value !== 'string') return err('Expected text (templates like "{{item.title}}" are allowed)');
      return checkTemplate(value, at, vars, ctx);
    case 'numOrTemplate':
      if (typeof value === 'number') return;
      if (typeof value !== 'string') return err('Expected a number or template');
      return checkTemplate(value, at, vars, ctx);
    case 'dim':
      if (typeof value === 'number') return;
      if (typeof value !== 'string' || !/^\d+(\.\d+)?%$/.test(value)) err('Expected a number or a percentage string like "50%"');
      return;
    case 'boolOrNumber':
      if (typeof value !== 'boolean' && (typeof value !== 'number' || value <= 0 || value > 1)) err('Expected true or a minimum scale between 0 and 1, e.g. 0.6');
      return;
    case 'font':
      if (typeof value !== 'string' || !(BUILTIN_FONTS.includes(value) || ctx.fonts.has(value))) {
        err(`Unknown font. Use: ${[...BUILTIN_FONTS, ...ctx.fonts].join(', ')} (declare others in theme.fonts)`);
      }
      return;
    case 'screens':
      if (!Array.isArray(value) || value.length === 0) return err('Expected a non-empty array of { "id", "node" }');
      value.forEach((sc, i) => {
        if (!isObj(sc) || typeof sc.id !== 'string') return void ctx.errors.push({ path: `${at}[${i}]`, message: 'Expected { "id": string, "node": node }' });
        checkNode(sc.node, `${at}[${i}].node`, vars, ctx, depth + 1);
      });
      return;
    case 'menuItems':
    case 'dialogActions':
      if (!Array.isArray(value) || value.length === 0) return err('Expected a non-empty array of { "label", "action" }');
      value.forEach((it, i) => {
        const p = `${at}[${i}]`;
        if (!isObj(it) || typeof it.label !== 'string') return void ctx.errors.push({ path: p, message: 'Expected { "label": string, "action": action }' });
        for (const k of Object.keys(it)) {
          if (!['id', 'label', 'icon', 'action', 'tone', 'variant'].includes(k)) ctx.warnings.push({ path: `${p}.${k}`, message: `Unknown key "${k}" (ignored)` });
        }
        if (it.action !== undefined) checkAction(it.action, `${p}.action`, vars, ctx);
        else if (kind === 'menuItems') ctx.errors.push({ path: p, message: 'Menu items need an "action"' });
        if (it.tone !== undefined && it.tone !== 'danger' && it.tone !== 'default') ctx.errors.push({ path: `${p}.tone`, message: 'tone must be "default" or "danger"' });
        if (it.variant !== undefined) checkKind(it.variant, BUTTON_VARIANTS, `${p}.variant`, vars, ctx, depth);
      });
      return;
    case 'boolOrCondition':
      if (typeof value === 'boolean') return;
      return checkCondition(value, at, vars, ctx);
    case 'condition':
      return checkCondition(value, at, vars, ctx);
    case 'action':
      return checkAction(value, at, vars, ctx);
    case 'path':
      return checkPath(value, at, vars, ctx, false);
    case 'wpath':
      return checkPath(value, at, vars, ctx, true);
    case 'options':
      if (!Array.isArray(value) || value.length === 0) return err('Expected a non-empty array of { "label", "value" }');
      value.forEach((o, i) => {
        if (!isObj(o) || typeof o.label !== 'string' || !('value' in o)) ctx.errors.push({ path: `${at}[${i}]`, message: 'Expected { "label": string, "value": any }' });
      });
      return;
    case 'sort':
      if (!isObj(value) || typeof value.field !== 'string') return err('Expected { "field": "title", "dir": "asc" | "desc" }');
      if (value.dir !== undefined && value.dir !== 'asc' && value.dir !== 'desc') err('dir must be "asc" or "desc"');
      return;
    case 'node':
      return checkNode(value, at, vars, ctx, depth + 1);
    case 'nodes':
      if (!Array.isArray(value)) return err('Expected an array of nodes');
      value.forEach((n, i) => checkNode(n, `${at}[${i}]`, vars, ctx, depth + 1));
      return;
  }
}

function varsFor(type: string, key: string, node: Record<string, unknown>, vars: Set<string>): Set<string> {
  if (type !== 'list' && type !== 'board') return vars;
  const itemVar = typeof node.as === 'string' ? node.as : 'item';
  const out = new Set(vars);
  if (key === 'template' || key === 'where' || key === 'onTap' || key === 'onMove') {
    out.add(itemVar);
    out.add('index');
    if (node.groupBy) out.add('group');
  } else if (key === 'header') {
    out.add('group');
  }
  return out;
}

function checkNode(node: unknown, at: string, vars: Set<string>, ctx: Ctx, depth: number, rootChild = false): void {
  ctx.nodes += 1;
  ctx.depth = Math.max(ctx.depth, depth);
  if (depth > LIMITS.depth) {
    ctx.errors.push({ path: at, message: `Nesting deeper than ${LIMITS.depth} levels` });
    return;
  }
  if (!isObj(node)) {
    ctx.errors.push({ path: at, message: 'Expected a node object with a "type"' });
    return;
  }
  const type = node.type;
  const spec = typeof type === 'string' ? NODE_TYPES[type] : undefined;
  if (!spec) {
    const guess = typeof type === 'string' ? closest(type, Object.keys(NODE_TYPES)) : null;
    ctx.errors.push({
      path: `${at}.type`,
      message: `Unknown node type "${String(type)}".${guess ? ` Did you mean "${guess}"?` : ''} Use: ${Object.keys(NODE_TYPES).join(', ')}`,
    });
    return;
  }
  const at2 = node.id ? `${at}(#${String(node.id)})` : at;
  if (OVERLAY_TYPES.has(type as string) && !rootChild) {
    ctx.errors.push({ path: at2, message: `${String(type)} must be a direct child of the root node (it covers the whole screen)` });
  }
  if ((type === 'list' || type === 'board') && (node.as === 'state' || node.as === 'index' || node.as === 'group')) {
    ctx.errors.push({ path: `${at2}.as`, message: `"as" cannot be "${String(node.as)}"` });
  }
  for (const r of spec.required ?? []) {
    if (!(r in node)) ctx.errors.push({ path: at2, message: `${type} needs "${r}"` });
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === 'type') continue;
    const kind = spec.props[key] ?? COMMON[key];
    if (!kind) {
      const guess = closest(String(key), [...Object.keys(spec.props), ...Object.keys(COMMON)]);
      ctx.warnings.push({ path: `${at2}.${key}`, message: `Unknown prop "${key}" on ${type} (ignored)${guess ? `. Did you mean "${guess}"?` : ''}` });
      continue;
    }
    if (depth === 1 && key === 'children' && Array.isArray(value)) {
      value.forEach((n, i) => checkNode(n, `${at2}.children[${i}]`, vars, ctx, depth + 1, true));
      continue;
    }
    checkKind(value, kind, `${at2}.${key}`, varsFor(type as string, key, node, vars), ctx, depth);
  }
}

export function validateSurface(input: unknown): ValidationResult {
  const ctx: Ctx = { errors: [], warnings: [], nodes: 0, depth: 0, fonts: new Set() };
  const done = (): ValidationResult => {
    if (ctx.nodes > LIMITS.nodes) ctx.errors.push({ path: 'root', message: `Too many nodes (${ctx.nodes} > ${LIMITS.nodes})` });
    return { ok: ctx.errors.length === 0, errors: ctx.errors, warnings: ctx.warnings, stats: { nodes: ctx.nodes, depth: ctx.depth } };
  };
  if (!isObj(input)) {
    ctx.errors.push({ path: '(top)', message: 'The surface must be a JSON object' });
    return done();
  }
  if (input.version !== 1) ctx.errors.push({ path: 'version', message: 'Set "version": 1' });
  if (typeof input.id !== 'string' || !input.id) ctx.errors.push({ path: 'id', message: 'Set a string "id" for the surface' });
  for (const k of Object.keys(input)) {
    if (!(k in TOP)) ctx.warnings.push({ path: k, message: `Unknown top-level key "${k}" (ignored)` });
  }
  if (input.title !== undefined && typeof input.title !== 'string') ctx.errors.push({ path: 'title', message: 'Expected a string' });
  if (input.stateVersion !== undefined && typeof input.stateVersion !== 'string' && typeof input.stateVersion !== 'number') {
    ctx.errors.push({ path: 'stateVersion', message: 'Expected a string or number' });
  }
  if (input.layout !== undefined) checkKind(input.layout, TOP.layout as Kind, 'layout', new Set(), ctx, 0);
  if (input.state !== undefined && !isObj(input.state)) ctx.errors.push({ path: 'state', message: 'Expected an object' });
  if (isObj(input.theme) && isObj(input.theme.fonts)) for (const f of Object.keys(input.theme.fonts)) ctx.fonts.add(f);
  if (input.theme !== undefined) {
    if (!isObj(input.theme)) ctx.errors.push({ path: 'theme', message: 'Expected an object' });
    else
      for (const [k, v] of Object.entries(input.theme)) {
        if (k === 'fonts') {
          checkFonts(v, ctx);
          continue;
        }
        const kind = THEME_KEYS[k];
        if (!kind) ctx.warnings.push({ path: `theme.${k}`, message: `Unknown theme key "${k}" (ignored)` });
        else if (kind === 'color' && (typeof v !== 'string' || !COLOR_RE.test(v))) ctx.errors.push({ path: `theme.${k}`, message: 'Expected #hex or rgba() color' });
        else if (kind !== 'color') checkKind(v, kind, `theme.${k}`, new Set(), ctx, 0);
      }
  }
  if (input.root === undefined) ctx.errors.push({ path: 'root', message: 'Add a "root" node' });
  else checkNode(input.root, 'root', new Set(['screen']), ctx, 1);
  return done();
}

const URL_RE = /^https:\/\/\S+$/;
function checkFonts(v: unknown, ctx: Ctx): void {
  if (!isObj(v)) return void ctx.errors.push({ path: 'theme.fonts', message: 'Expected { "Family": "https://…ttf" } or { "Family": { "400": url, "700": url } }' });
  for (const [family, src] of Object.entries(v)) {
    const at = `theme.fonts.${family}`;
    if (BUILTIN_FONTS.includes(family)) ctx.errors.push({ path: at, message: `"${family}" is built in; pick another name` });
    if (typeof src === 'string') {
      if (!URL_RE.test(src)) ctx.errors.push({ path: at, message: 'Expected an https URL to a .ttf or .otf file' });
    } else if (isObj(src)) {
      for (const [w, url] of Object.entries(src)) {
        if (!/^[1-9]00$/.test(w)) ctx.errors.push({ path: `${at}.${w}`, message: 'Weights are 100…900' });
        if (typeof url !== 'string' || !URL_RE.test(url)) ctx.errors.push({ path: `${at}.${w}`, message: 'Expected an https URL to a .ttf or .otf file' });
      }
    } else ctx.errors.push({ path: at, message: 'Expected a URL or { weight: URL }' });
  }
}
