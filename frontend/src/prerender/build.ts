import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { en } from '../i18n/en';
import { FINDINGS, findingPath } from '../findings/findings';
import { prerender, withPageMeta } from './home';

/* Build step: `node dist-ssr/build.js dist/index.html`, run by npm run build
   after vite build, through an SSR bundle of this file. It fills index.html
   with the front page, writes each findings page as its own copy of the
   template (dist/findings/index.html, dist/findings/<slug>/index.html) and
   lists them in the sitemap. SpaController serves those files on their
   addresses. */
const file = process.argv[2];
if (!file) throw new Error('usage: build.js <path to dist/index.html>');
const dist = dirname(file);
const template = readFileSync(file, 'utf8');
writeFileSync(file, prerender(template));
console.log('prerendered ' + file);

const pages = [
  { path: '/findings', title: en.findings.title, description: en.findings.intro },
  ...FINDINGS.map((f) => ({ path: findingPath(f.slug), title: f.title, description: f.summary }))
];
for (const page of pages) {
  const out = join(dist, page.path, 'index.html');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, prerender(withPageMeta(template, page), page.path));
}
console.log('prerendered ' + pages.length + ' findings pages');

const sitemap = join(dist, 'sitemap.xml');
const urls = pages.map((p) => '  <url>\n    <loc>https://pastpitch.com' + p.path + '</loc>\n  </url>\n').join('');
const xml = readFileSync(sitemap, 'utf8');
if (!xml.includes('</urlset>')) throw new Error('sitemap.xml has no </urlset>');
writeFileSync(sitemap, xml.replace('</urlset>', urls + '</urlset>'));
console.log('listed them in ' + sitemap);
