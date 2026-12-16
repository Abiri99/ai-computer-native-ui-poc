/// <reference types="node" />
/** Copy an example into the live file: npm run use tasks */
import { copyFileSync, existsSync, readdirSync } from 'node:fs';

const name = process.argv[2];
const examples = readdirSync('examples').filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, ''));
if (!name || !examples.includes(name)) {
  console.log(`Usage: npm run use <name>\nExamples: ${examples.join(', ')}`);
  process.exit(1);
}
if (!existsSync('ui')) throw new Error('Run from the project root');
copyFileSync(`examples/${name}.json`, 'ui/surface.json');
console.log(`ui/surface.json ← examples/${name}.json`);
