import { api } from './api.ts';

const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const motionNames: Record<string, string> = { 'image/gif': 'animation.gif', 'video/mp4': 'video.mp4', 'video/webm': 'video.webm' };
const maxBytes = 19_000_000;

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

/** The opening picture of a video. */
async function firstFrame(file: File): Promise<ImageBitmap> {
  const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto', src: URL.createObjectURL(file) });
  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => { video.currentTime = Math.min(0.1, video.duration / 2 || 0); };
      video.onseeked = () => resolve();
      video.onerror = () => reject(new Error());
      setTimeout(() => reject(new Error()), 20_000);
    });
    return await createImageBitmap(video);
  } finally {
    URL.revokeObjectURL(video.src);
  }
}

/**
 * Makes web-sized copies in the browser. This also removes camera data such as the place a photo was taken.
 * A GIF or video gets the same still copies from its first frame, and is sent along unchanged.
 */
async function imageForm(file: File): Promise<FormData> {
  const isVideo = file.type.startsWith('video/');
  const bitmap = await (isVideo ? firstFrame(file) : createImageBitmap(file, { imageOrientation: 'from-image' }))
    .catch(() => { throw new Error(isVideo ? `${file.name}: this video could not be read. Use an MP4 (H.264) or WebM file.` : `${file.name}: this image could not be read. Use a JPEG, PNG, WebP or GIF file.`); });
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
  const motionName = motionNames[file.type];
  if (motionName) {
    form.append('file', new File([file], motionName, { type: file.type }));
    sizes.push({ name: motionName, width: bitmap.width, height: bitmap.height });
  }
  bitmap.close();
  form.append('sizes', JSON.stringify(sizes));
  return form;
}

export async function uploadFile(file: File, onProgress: (part: number) => void) {
  const isPdf = file.type === 'application/pdf';
  if (!isPdf && !imageTypes.includes(file.type) && !motionNames[file.type]) throw new Error(`${file.name}: use a JPEG, PNG, WebP, GIF, MP4, WebM or PDF file.`);
  if ((isPdf || motionNames[file.type]) && file.size > maxBytes) throw new Error(`${file.name}: PDFs, GIFs and videos can be up to 19 MB.`);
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
