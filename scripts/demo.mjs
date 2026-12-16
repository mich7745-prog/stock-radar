// 產生「模擬」示範資料(虛構股票)，只用來預覽介面
import fs from 'node:fs'; import { run } from './engine.mjs';
let z = 20261216; const R = () => { z |= 0; z = z + 0x6D2B79F5 | 0; let t = Math.imul(z ^ z >>> 15, 1 | z); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const N = () => Math.sqrt(-2 * Math.log(R() || 1e-9)) * Math.cos(6.2832 * R());
const days = []; for (let t = Date.UTC(2026, 11, 16); days.length < 420; t -= 864e5) { const w = new Date(t).getUTCDay(); if (w && w < 6) days.unshift(new Date(t).toISOString().slice(0, 10)); }
const mk = days.map(() => N() * 0.009 + 0.0002), stocks = [], cl = x => Math.max(-.099, Math.min(.099, x));
for (let k = 1; k <= 400; k++) {
  let p = 15 + R() * 180, base = 3e6 + R() * 2e7, vol = .012 + R() * .016, hot = 0; const bars = [];
  for (let i = 0; i < days.length; i++) {
    if (R() < .012) hot = 5; hot *= .72;
    const r = cl(mk[i] + N() * vol * (1 + hot * .45) + (hot > 4 * .72 - .01 && R() < .55 ? .03 : 0)), o = p * (1 + cl(N() * vol * .35)), c = p * (1 + r);
    const h = Math.max(o, c) * (1 + Math.abs(N()) * vol * .35), l = Math.min(o, c) * (1 - Math.abs(N()) * vol * .35);
    bars.push({ d: days[i], o, h: Math.min(h, p * 1.1), l: Math.max(l, p * .9), c, v: Math.round(base * Math.exp(N() * .3) * (1 + hot * .9) * (1 + Math.abs(r) * 12)) }); p = c;
  }
  stocks.push({ code: 'X' + String(k).padStart(3, '0'), name: '虛構股票 ' + k, mkt: 'DEMO', bars });
}
const out = run(stocks); out.demo = true; out.generatedAt = new Date().toISOString();
fs.writeFileSync('public/data.json', JSON.stringify(out));
console.log(out.lastDate, out.picks.map(p => p.s + p.code).join(' ')); for (const [k, s] of Object.entries(out.stats)) console.log(k, s.n, s.hit, s.win, s.avg, s.worst, s.skipped);
