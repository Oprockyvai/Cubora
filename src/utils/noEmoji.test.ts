import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Pictographs, dingbats, arrows and geometric shapes must be drawn as SVG icons, never typed as
// characters (they render differently on every device). Typographic marks such as the middle
// dot, multiplication sign, en/em dashes and the minus sign are fine.
const FORBIDDEN = /[\u{1F000}-\u{1FAFF}\u2190-\u21FF\u2300-\u23FF\u25A0-\u25FF\u2600-\u27BF\u2900-\u297F\u2B00-\u2BFF]|\uFE0F/u;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.ts$/.test(name)) out.push(p);
  }
  return out;
}

test('no emoji or symbol characters in UI source (use SVG icons)', () => {
  const files = [...walk('src'), 'index.html'];
  const hits: string[] = [];
  for (const f of files) {
    readFileSync(f, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        const m = line.match(FORBIDDEN);
        if (m) hits.push(`${f}:${i + 1} ${m[0]}  ${line.trim().slice(0, 70)}`);
      });
  }
  assert.deepEqual(hits, []);
});
