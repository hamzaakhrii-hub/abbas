// Netlify Scheduled Function: runs the school automation jobs every hour
// (fee reminders, homework deadlines, attendance alerts, timetable checks, housekeeping).
import { getStore } from '@netlify/blobs';
import { NetlifyRuntime } from '../../server/netlify.ts';

export default async () => {
  const runtime = new NetlifyRuntime(getStore({ name: 'abbas-school', consistency: 'strong' }) as any, { tmpRoot: '/tmp/abbas-school-jobs' });
  const out = await runtime.runJobs();
  console.log('automation', JSON.stringify(out));
  return new Response('ok');
};

export const config = { schedule: '@hourly' };
