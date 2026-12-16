/// <reference types="node" />
/** Validate surface files: npm run validate [file ...]  (default ui/surface.json) */
import { readFileSync } from 'node:fs';
import { validateSurface } from '../src/surface/validate';

const files = process.argv.slice(2);
let failed = false;
for (const file of files.length ? files : ['ui/surface.json']) {
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    console.log(`✕ ${file}: ${(e as Error).message}`);
    failed = true;
    continue;
  }
  const r = validateSurface(data);
  console.log(`${r.ok ? '✓' : '✕'} ${file} (${r.stats.nodes} nodes, depth ${r.stats.depth})`);
  for (const e of r.errors) console.log(`    ✕ ${e.path}: ${e.message}`);
  for (const w of r.warnings) console.log(`    ! ${w.path}: ${w.message}`);
  if (!r.ok) failed = true;
}
process.exit(failed ? 1 : 0);
