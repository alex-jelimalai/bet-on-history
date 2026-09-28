import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));

/* House style: no en or em dashes anywhere a user can read, so ranges read
   "1.00 to 1.50". Scanning whole source files is stricter than scanning only
   string literals, and keeps the rule simple. */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f: string) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|css|html)$/.test(f) ? [p] : [];
  });
}

describe('copy rules', () => {
  it('has no en or em dashes in the app source', () => {
    const root = join(HERE, '..');
    const offenders = files(root).filter((f) => !f.endsWith('copy.test.ts') && /[–—]/.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
  it('keeps the index page in Australian English', () => {
    expect(readFileSync(join(HERE, '..', '..', 'index.html'), 'utf8')).toMatch(/lang="en-AU"/);
  });
});
