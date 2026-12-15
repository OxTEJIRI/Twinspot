import { check } from '../lib/engine.js';

// Works as a Vercel serverless function and as a plain Node handler (see dev-server.js).
export default async function handler(req, res) {
  try {
    const q = req.query?.q ?? new URL(req.url, 'http://x').searchParams.get('q');
    const data = await check(q);
    res.setHeader('cache-control', 'public, max-age=30');
    res.status(200).json(data);
  } catch (e) {
    res.status(e.status && e.status < 600 ? e.status : 500).json({ error: e.message || 'Something went wrong.' });
  }
}
