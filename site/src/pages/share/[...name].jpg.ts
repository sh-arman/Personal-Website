import type { APIRoute, GetStaticPaths } from 'astro';
import { isDrawn } from '../../../../shared/seo.ts';
import { content, indexedPages } from '../../content.ts';
import { drawShareImage } from '../../shareImages.ts';

export const getStaticPaths = (() => indexedPages.filter((page) => isDrawn(page, content.media))
  .map((page) => ({ params: { name: page.path.replace(/\/$/, '') }, props: { page } }))) satisfies GetStaticPaths;
export const GET: APIRoute = async ({ props }) => new Response(new Uint8Array(await drawShareImage(props.page)), { headers: { 'Content-Type': 'image/jpeg' } });
