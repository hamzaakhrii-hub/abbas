// Netlify Function: serves every /api/* request (and uploaded gallery photos under /media/*)
// using the same backend code as `npm start`. Data is kept in Netlify Blobs.
import { getStore } from '@netlify/blobs';
import { NetlifyRuntime } from '../../server/netlify.ts';

let runtime: NetlifyRuntime | undefined;

export default async (req: Request, context: { ip?: string }) => {
  runtime ??= new NetlifyRuntime(getStore({ name: 'abbas-school', consistency: 'strong' }) as any);
  try {
    return await runtime.handle(req, context?.ip);
  } catch (err) {
    console.error(err);
    return Response.json({ error: 'The server is starting up or busy. Please try again in a moment.' }, { status: 503 });
  }
};

export const config = { path: ['/api/*', '/media/*', '/robots.txt', '/sitemap.xml'] };
