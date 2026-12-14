import { scanWallet } from '../lib/engine.js';

export default async function handler(req, res) {
  try {
    const address = req.query?.address ?? new URL(req.url, 'http://x').searchParams.get('address');
    const data = await scanWallet(String(address || '').trim());
    res.status(200).json(data);
  } catch (e) {
    res.status(e.status && e.status < 600 ? e.status : 500).json({ error: e.message || 'Something went wrong.' });
  }
}
