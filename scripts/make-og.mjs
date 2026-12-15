// Builds public/og.png, the 1200x630 preview shown when a Twinspot link is shared.
import sharp from 'sharp';
import { writeFile } from 'node:fs/promises';

const wif = Buffer.from(await (await fetch('https://coin-images.coingecko.com/coins/images/33566/large/dogwifhat.jpg')).arrayBuffer()).toString('base64');
const img = `data:image/jpeg;base64,${wif}`;
const font = "font-family=\"'Segoe UI', 'Helvetica Neue', Arial, sans-serif\"";

const card = (x, y, rot, edge, label, labelBg, rows) => `
<g transform="translate(${x} ${y}) rotate(${rot})">
  <rect x="8" y="8" width="300" height="250" rx="24" fill="${edge}"/>
  <rect width="300" height="250" rx="24" fill="#fff" stroke="${edge}" stroke-width="3"/>
  <clipPath id="c${x}"><circle cx="52" cy="52" r="28"/></clipPath>
  <image href="${img}" x="24" y="24" width="56" height="56" clip-path="url(#c${x})"/>
  <text x="94" y="50" ${font} font-size="24" font-weight="800" fill="#17181C">dogwifhat</text>
  <text x="94" y="74" ${font} font-size="17" fill="#66676F">${rows.sym}</text>
  <text x="24" y="122" ${font} font-size="18" fill="#66676F">In pools</text><text x="276" y="122" text-anchor="end" ${font} font-size="19" font-weight="700" fill="${rows.c}">${rows.pool}</text>
  <text x="24" y="156" ${font} font-size="18" fill="#66676F">Trading for</text><text x="276" y="156" text-anchor="end" ${font} font-size="19" font-weight="700" fill="${rows.c}">${rows.age}</text>
  <rect x="24" y="186" width="${label.length * 16 + 28}" height="40" rx="10" fill="${labelBg}" stroke="#17181C" stroke-width="2"/>
  <text x="${24 + (label.length * 16 + 28) / 2}" y="213" text-anchor="middle" ${font} font-size="18" font-weight="800" letter-spacing="2" fill="#fff">${label}</text>
</g>`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<defs><pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.4" fill="#E2D9C6"/></pattern></defs>
<rect width="1200" height="630" fill="#FBF8F1"/><rect width="1200" height="630" fill="url(#dots)"/>
<circle cx="900" cy="140" r="300" fill="#0E7C66" opacity=".10"/><circle cx="1040" cy="230" r="300" fill="#F2B134" opacity=".18"/>
<g transform="translate(70 70)">
  <rect width="64" height="64" rx="19" fill="#17181C"/><circle cx="21.6" cy="28.8" r="9.6" fill="#2BB39A"/>
  <circle cx="38.4" cy="28.8" r="13.6" fill="none" stroke="#F2B134" stroke-width="4.8"/><circle cx="38.4" cy="28.8" r="6.7" fill="#F2B134"/>
  <path d="M48 39.2l7.2 7.2" stroke="#F2B134" stroke-width="5.1" stroke-linecap="round"/>
  <text x="84" y="46" ${font} font-size="40" font-weight="800" fill="#17181C">twin<tspan fill="#0E7C66">spot</tspan></text>
</g>
<text x="70" y="270" ${font} font-size="86" font-weight="800" letter-spacing="-3" fill="#17181C">Spot the fake</text>
<text x="70" y="362" ${font} font-size="86" font-weight="800" letter-spacing="-3" fill="#17181C">before you buy.</text>
<text x="72" y="430" ${font} font-size="28" fill="#4A4B53">Is this Solana token the real one, or a copy?</text>
<g transform="translate(70 478)">
  <rect x="5" y="5" width="420" height="64" rx="16" fill="#17181C"/>
  <rect width="420" height="64" rx="16" fill="#0E7C66" stroke="#17181C" stroke-width="2.5"/>
  <text x="210" y="41" text-anchor="middle" ${font} font-size="24" font-weight="700" fill="#fff">usetwinspot.vercel.app</text>
</g>
<text x="72" y="590" ${font} font-size="18" fill="#66676F">Powered by Coingecko API · Free · Read-only</text>
${card(690, 92, -5, '#17704A', 'REAL', '#17704A', { sym: '$WIF', pool: '$2.2M', age: '3.1 years', c: '#17181C' })}
${card(860, 300, 4, '#D6393B', 'COPY', '#D6393B', { sym: 'WIF', pool: '$255', age: '19 days', c: '#B3261E' })}
</svg>`;

await writeFile(new URL('../public/og.png', import.meta.url), await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer());
console.log('wrote public/og.png');
