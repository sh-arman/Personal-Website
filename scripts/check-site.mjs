// Checks the built site before it goes live: every internal link, image and in-page target must exist.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dist = resolve(process.argv[2] ?? 'dist');
const { homepage } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const base = new URL(process.env.SITE_URL || homepage).pathname.replace(/\/$/, '');
const pages = readdirSync(dist, { recursive: true }).map(String).filter((file) => file.endsWith('.html') && !file.startsWith('google'));
const html = new Map(pages.map((file) => [file, readFileSync(join(dist, file), 'utf8')]));
const problems = [];

for (const [file, text] of html) {
  const report = (problem) => problems.push(`${file}: ${problem}`);
  const ids = [...text.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
  const repeated = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (repeated.length) report(`repeated ids ${repeated}`);
  if (!/<title>[^<]+<\/title>/.test(text)) report('no title');
  if (!file.startsWith('admin') && (text.match(/<h1[\s>]/g) ?? []).length !== 1) report('needs exactly one main heading');
  for (const [, tag] of text.matchAll(/<img([^>]*)>/g)) if (!/\salt(=|\s|$)/.test(tag)) report('image without alt text');
  for (const [, json] of text.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) JSON.parse(json);
  for (const [, link] of text.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
    if (/^(https?:|mailto:|data:)/.test(link)) continue;
    const [path, hash] = link.replaceAll('&amp;', '&').split('#');
    let target = file;
    if (path) {
      if (!path.startsWith(`${base}/`)) { report(`link outside the site path: ${link}`); continue; }
      target = path.slice(base.length + 1);
      if (!target || target.endsWith('/')) target += 'index.html';
      if (!existsSync(join(dist, target)) || !statSync(join(dist, target)).isFile()) { report(`broken link: ${link}`); continue; }
    }
    if (hash && !html.get(target)?.includes(` id="${hash}"`)) report(`missing target: ${link}`);
  }
}
for (const file of ['index.html', '404.html', 'robots.txt', 'sitemap.xml']) if (!existsSync(join(dist, file))) problems.push(`missing ${file}`);

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`${pages.length} pages checked, no broken links.`);
