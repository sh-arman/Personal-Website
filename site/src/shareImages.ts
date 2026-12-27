import { join } from 'node:path';
import sharp from 'sharp';
import { venueLine, type PageInfo } from '../../shared/seo.ts';
import { content } from './content.ts';
import { figures } from './figures.ts';

const [width, height, margin] = [1200, 630, 80];
// The image library cannot read the compressed fonts that browsers use. These are the same IBM Plex files (OFL), unpacked.
const serif = 'site/fonts/ibm-plex-serif-500.ttf';
const sans = 'site/fonts/ibm-plex-sans-400.ttf';
const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

const text = (value: string, color: string, font: string, fontfile: string, box: { width: number; height?: number }) =>
  // The font has no subscript digits, as in RbGeI₃. NFKC turns them into plain ones.
  sharp({ text: { text: `<span foreground="${color}">${escape(value.normalize('NFKC'))}</span>`, font, fontfile, rgba: true, dpi: 72, ...box } })
    .png().toBuffer({ resolveWithObject: true });

export async function drawShareImage(page: PageInfo) {
  const figure = figures[page.source.id];
  const box = figure ? 560 : width - 2 * margin;
  const size = page.label.length > 110 ? 38 : page.label.length > 60 ? 44 : 60;
  const title = await text(page.label, '#1c1c1e', `IBM Plex Serif Medium, ${size}px`, serif, { width: box });
  const { fullName, academicStatus, department, university } = content.profile;
  const paper = content.publications.find((item) => item.id === page.source.id);
  const lines = paper
    ? [venueLine(paper), paper.authors.length > 1 ? `${fullName} and co-authors` : fullName]
    : [fullName, [academicStatus, department].filter(Boolean).join(', '), university];
  const by = await text(lines.join('\n'), '#55585e', 'IBM Plex Sans, 26px', sans, { width: box });
  const picture = figure && await sharp(join('site/public/images', figure.file)).resize({ width: 400, height: 470, fit: 'inside' }).png().toBuffer({ resolveWithObject: true });
  const top = Math.round((height - title.info.height - by.info.height - 70) / 2);
  return sharp({ create: { width, height, channels: 3, background: '#fff' } }).composite([
    { input: title.data, left: margin, top },
    { input: { create: { width: 64, height: 2, channels: 3, background: '#46607c' } }, left: margin, top: top + title.info.height + 34 },
    { input: by.data, left: margin, top: top + title.info.height + 70 },
    ...(picture ? [{ input: picture.data, left: width - margin - Math.round((400 + picture.info.width) / 2), top: Math.round((height - picture.info.height) / 2) }] : []),
  ]).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
}
