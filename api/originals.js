import { originals } from '../lib/engine.js';

export default async function handler(req, res) {
  try {
    res.setHeader('cache-control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=120');
    res.status(200).json({ tokens: await originals() });
  } catch (e) {
    res.status(e.status && e.status < 600 ? e.status : 500).json({ error: e.message || 'Something went wrong.' });
  }
}
