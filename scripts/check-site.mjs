// Checks the built site before it goes live: every internal link, image and in-page target must exist, and search engines
// must find one address, title and description for each page.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dist = resolve(process.argv[2] ?? 'dist');
const { homepage } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const home = new URL(`${(process.env.SITE_URL || homepage).replace(/\/$/, '')}/`);
const base = home.pathname.replace(/\/$/, '');
// Pages under these folders only forward the old addresses.
const pages = readdirSync(dist, { recursive: true }).map(String).filter((file) => file.endsWith('.html') && !/^(google|(website|Personal-Website|home)\/)/.test(file));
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

const sitemap = new Set([...readFileSync(join(dist, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, address]) => address));
const seen = new Map();
for (const [file, text] of html) {
  const report = (problem) => problems.push(`${file}: ${problem}`);
  const meta = (name) => new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`).exec(text)?.[1];
  const address = home.href + file.replace(/index\.html$/, '');
  if (text.includes('content="noindex"')) {
    if (sitemap.has(address)) report('hidden from search engines, but in the sitemap');
    continue;
  }
  const canonical = /<link rel="canonical" href="([^"]+)"/.exec(text)?.[1];
  if (!canonical) report('no canonical address');
  if ((canonical === address) !== sitemap.delete(address)) report('the sitemap and the canonical address do not agree');
  for (const [name, value] of [['title', /<title>([^<]*)/.exec(text)?.[1]], ['description', meta('description')]]) {
    if (!value) report(`no ${name}`);
    else if (seen.has(name + value)) report(`same ${name} as ${seen.get(name + value)}`);
    seen.set(name + value, file);
  }
  const image = meta('og:image');
  if (!image || (image.startsWith(home.href) && !existsSync(join(dist, image.slice(home.href.length))))) report(`sharing image is missing: ${image}`);
}
for (const address of sitemap) problems.push(`sitemap.xml: no page at ${address}`);

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`${pages.length} pages checked, no broken links.`);
