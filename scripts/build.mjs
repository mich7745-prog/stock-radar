// hist/*.csv → public/data.json
import fs from 'node:fs'; import { run } from './engine.mjs';
const m = new Map();
for (const f of fs.readdirSync('hist').filter(f => f.endsWith('.csv')).sort()) {
  const d = f.slice(0, 10);
  for (const ln of fs.readFileSync('hist/' + f, 'utf8').split('\n')) {
    if (!ln) continue; const [mkt, code, name, o, h, l, c, v, x] = ln.split(',');
    if (!m.has(code)) m.set(code, { code, bars: [] });
    const s = m.get(code); s.name = name; s.mkt = mkt; s.bars.push({ d, o: +o, h: +h, l: +l, c: +c, v: +v, x: +x });
  }
}
if (!m.size) { console.error('沒有任何歷史資料，保留原本的網站不更新'); process.exit(1); }
const out = run([...m.values()], fs.existsSync('ref/industry.json') ? JSON.parse(fs.readFileSync('ref/industry.json', 'utf8')) : {}); out.markets = [...new Set([...m.values()].map(s => s.mkt))]; out.upTo = {}; for (const s of m.values()) { const d = s.bars.at(-1).d; if (d > (out.upTo[s.mkt] || '')) out.upTo[s.mkt] = d; }
out.generatedAt = new Date().toISOString();
fs.writeFileSync('public/data.json', JSON.stringify(out));
console.log(out.lastDate, out.markets.join('+'), '股票', out.universe, '訊號', out.picks.length, Object.fromEntries(Object.entries(out.stats).map(([k, s]) => [k, s.n && { n: s.n, hit: s.hit.toFixed(3), avg: s.avg.toFixed(4) }])));
