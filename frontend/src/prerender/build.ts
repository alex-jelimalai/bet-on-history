import { readFileSync, writeFileSync } from 'node:fs';
import { prerender } from './home';

/* Build step: `node dist-ssr/build.js dist/index.html`, run by npm run build
   after vite build, through an SSR bundle of this file. */
const file = process.argv[2];
if (!file) throw new Error('usage: build.js <path to dist/index.html>');
writeFileSync(file, prerender(readFileSync(file, 'utf8')));
console.log('prerendered ' + file);
