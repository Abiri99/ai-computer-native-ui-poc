/// <reference types="node" />
/** Screenshot the running simulator/emulator: npm run shot:ios | npm run shot:android */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const platform = process.argv[2];
mkdirSync('screenshots', { recursive: true });
const file = `screenshots/${platform}-${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
if (platform === 'ios') {
  execFileSync('xcrun', ['simctl', 'io', 'booted', 'screenshot', file], { stdio: 'inherit' });
} else if (platform === 'android') {
  writeFileSync(file, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 }));
} else {
  console.log('Usage: tsx scripts/shot.ts ios|android');
  process.exit(1);
}
console.log(file);
