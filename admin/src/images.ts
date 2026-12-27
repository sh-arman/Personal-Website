import { api } from './api.ts';

const widths = [480, 960, 1920];
const shareWidth = 1200;

const draw = (bitmap: ImageBitmap, width: number, height: number, type: string, quality: number, background?: string) => {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const context = canvas.getContext('2d')!;
  if (background) {
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
  }
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, width, height);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('This image could not be read.'))), type, quality));
};

/** Makes web-sized copies in the browser. This also removes camera data such as the place a photo was taken. */
async function imageForm(file: File): Promise<FormData> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error('This image could not be read. Use a JPEG, PNG or WebP file.'); });
  const largest = Math.min(bitmap.width, widths.at(-1)!);
  const form = new FormData();
  const sizes: { name: string; width: number; height: number }[] = [];
  const add = async (width: number, type: string, quality: number, name?: string, background?: string) => {
    const height = Math.max(1, Math.round((bitmap.height * width) / bitmap.width));
    const blob = await draw(bitmap, width, height, type, quality, background);
    // Safari cannot write WebP and returns PNG instead, so the name follows what was really made.
    const extension = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg' }[blob.type] ?? 'png';
    const fileName = name ?? `${width}.${extension}`;
    form.append('file', new File([blob], fileName, { type: blob.type }));
    sizes.push({ name: fileName, width, height });
  };
  for (const width of [...widths.filter((size) => size < largest), largest]) await add(width, 'image/webp', 0.84);
  await add(Math.min(bitmap.width, shareWidth), 'image/jpeg', 0.86, 'share.jpg', '#fff');
  bitmap.close();
  form.append('sizes', JSON.stringify(sizes));
  return form;
}

export async function uploadFile(file: File, onProgress: (part: number) => void) {
  const isPdf = file.type === 'application/pdf';
  if (!isPdf && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error(`${file.name}: use a JPEG, PNG, WebP or PDF file.`);
  if (isPdf && file.size > 19_000_000) throw new Error(`${file.name}: PDFs can be up to 19 MB.`);
  let form: FormData;
  if (isPdf) {
    form = new FormData();
    form.append('file', file, 'file.pdf');
  } else {
    form = await imageForm(file);
  }
  form.append('filename', file.name);
  return api.uploadMedia(form, onProgress);
}
