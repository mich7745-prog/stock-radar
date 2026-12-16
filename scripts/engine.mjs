// 選股與回測引擎。bar = {d,o,h,l,c,v(股),x(除權息旗標)}，依日期由舊到新
export const CFG = {
  minTurnover: 30e6, minPrice: 10, maxStop: 0.08,
  cost: 0.001425 * 2 + 0.003, slip: 0.002,
};
// 各型態的出場規則。D 不設停利；碰到停損或滿 hold 個交易日才出場
export const RULE = {
  A: { target: 0.20, hold: 20, chase: 0.03 }, B: { target: 0.20, hold: 20, chase: 0.03 }, C: { target: 0.20, hold: 20, chase: 0.03 },
  D: { target: null, hold: 40, chase: 0.05, surge: 0.07, wait: 5, maxStop: 0.15 },
  base: { target: 0.20, hold: 20, chase: 0.03 }, baseD: { target: null, hold: 40, chase: 0.05 },
};
export const FROZEN = '2026-12-17'; // 規則定案日：這天起的訊號另外統計，當作沒看過的新資料
const NAMES = { D: '暴漲守穩', A: '爆量突破', B: '洗盤回測', C: '假跌破收回' };
export { NAMES };

// 還原：除權息日或異常跳空(減資、分割)以「當日開盤/前日收盤」近似調整先前價格
export function adjust(bars) {
  const out = bars.map(b => ({ ...b }));
  let f = 1;
  for (let i = out.length - 1; i >= 0; i--) {
    const raw = bars[i], prev = bars[i - 1];
    out[i].o = raw.o * f; out[i].h = raw.h * f; out[i].l = raw.l * f; out[i].c = raw.c * f;
    if (prev) {
      const r = raw.o / prev.c;
      if (raw.x ? r < 1 : (r > 1.115 || r < 0.885)) f *= r;
    }
  }
  return out;
}

export function indicators(b) {
  const n = b.length, ma = (k, g) => { const a = Array(n).fill(null); let s = 0;
    for (let i = 0; i < n; i++) { s += g(b[i]); if (i >= k) s -= g(b[i - k]); if (i >= k - 1) a[i] = s / k; } return a; };
  const ext = (k, g, f) => b.map((_, i) => { if (i < k) return null; let m = g(b[i - k]);
    for (let j = i - k + 1; j < i; j++) m = f(m, g(b[j])); return m; });
  return { ma20: ma(20, x => x.c), ma60: ma(60, x => x.c), v20: ma(20, x => x.v), t20: ma(20, x => x.v * x.c),
    hh20: ext(20, x => x.h, Math.max), ll20: ext(20, x => x.l, Math.min) };
}

// 只使用第 i 根(含)以前的資料。回傳 {s,stop,vr,why}
export function signals(b, I, i) {
  if (i < 61) return [];
  const t = b[i], p = b[i - 1], v0 = I.v20[i - 1];
  if (!v0 || I.t20[i] < CFG.minTurnover || t.c < CFG.minPrice) return [];
  const vr = t.v / v0, ret = t.c / p.c - 1, rng = t.h - t.l, pos = rng > 0 ? (t.c - t.l) / rng : 1;
  const out = [], fl = x => Math.max(x, t.c * (1 - CFG.maxStop));
  const pct = x => (x * 100).toFixed(1) + '%';
  if (vr >= 2.5 && t.c > I.hh20[i] && t.c > t.o && pos >= 0.6 && ret >= 0.03 && t.c <= I.ma20[i] * 1.15 && I.ma20[i] >= I.ma20[i - 5])
    out.push({ s: 'A', stop: fl(t.l * 0.995), vr, why: [`成交量是 20 日均量的 ${vr.toFixed(1)} 倍`, `收盤站上前 20 日最高 ${I.hh20[i].toFixed(2)}`, `當日漲 ${pct(ret)}，收在當日高檔區`] });
  // B：3~15 日前有爆量長紅，之後量縮守住起漲低點與月線，今日轉強
  for (let k = 3; k <= 15; k++) {
    const j = i - k, s = b[j], sv = I.v20[j - 1];
    if (!sv || s.v / sv < 2 || s.c / b[j - 1].c < 1.04 || s.c <= s.o) continue;
    let hi = s.h, lo = Infinity, minC = Infinity, pv = 0;
    for (let q = j + 1; q < i; q++) { hi = Math.max(hi, b[q].h); lo = Math.min(lo, b[q].l); minC = Math.min(minC, b[q].c); pv += b[q].v; }
    pv /= (k - 1);
    const last2 = (b[i - 1].v + b[i - 2].v) / 2, dd = 1 - lo / hi;
    if (dd >= 0.05 && dd <= 0.18 && last2 <= s.v * 0.45 && pv < s.v * 0.7 && minC > s.l && t.c >= I.ma20[i] && I.ma20[i] > I.ma20[i - 5]
      && t.c > t.o && t.c > p.h && t.c < hi * 1.02) {
      out.push({ s: 'B', stop: fl(Math.min(t.l, p.l, b[i - 2].l) * 0.995), vr,
        why: [`${k} 個交易日前爆量 ${(s.v / sv).toFixed(1)} 倍、漲 ${pct(s.c / b[j - 1].c - 1)}`, `之後最多回檔 ${pct(dd)}，量縮到爆量日的 ${Math.round(last2 / s.v * 100)}%`, `守住爆量日低點 ${s.l.toFixed(2)}，今天收過昨高轉強`] });
      break;
    }
  }
  // D：5 個交易日前單日大漲，之後每天的低點都沒跌破大漲日低點
  {
    const R = RULE.D, j = i - R.wait, q = b[j], g = q.c / b[j - 1].c - 1;
    if (g >= R.surge && (q.c > q.o || q.h === q.l)) {
      let lo = Infinity; for (let u = j + 1; u <= i; u++) lo = Math.min(lo, b[u].l);
      if (lo >= q.l) {
        const now = t.c / q.c - 1, sv = q.v / I.v20[j - 1];
        out.push({ s: 'D', stop: Math.max(q.l, t.c * (1 - R.maxStop)), vr: sv, run: now,
          why: [`${R.wait} 個交易日前單日漲 ${pct(g)}，量是均量的 ${sv.toFixed(1)} 倍`, `之後最低 ${lo.toFixed(2)}，沒跌破大漲日低點 ${q.l.toFixed(2)}`, `守穩期間${now >= 0 ? '再漲' : '小回'} ${pct(Math.abs(now))}`] });
      }
    }
  }
  if (t.l < I.ll20[i] && t.c > I.ll20[i] && t.c > t.o && pos >= 0.6 && vr >= 1.5 && I.ma60[i] && I.ma60[i] >= I.ma60[i - 1] * 0.999)
    out.push({ s: 'C', stop: fl(t.l * 0.995), vr, why: [`盤中跌破前 20 日低點 ${I.ll20[i].toFixed(2)} 後收回`, `成交量是 20 日均量的 ${vr.toFixed(1)} 倍`, '季線持平或向上'] });
  return out;
}

// 訊號隔日開盤進場；同日碰到停損與目標時，保守算停損。hit = 停損前、20 個交易日內曾漲到 20%
export function simulate(b, i, stop, R = RULE.A) {
  const e = b[i + 1]; if (!e) return null;
  if (e.o > b[i].c * (1 + R.chase) || e.o <= stop) return { skip: true };
  const entry = e.o * (1 + CFG.slip), tgt = R.target ? entry * (1 + R.target) : Infinity, end = i + R.hold;
  let pend = false, hit = false;
  for (let k = i + 1; k < b.length; k++) {
    const q = b[k], lockDn = q.h === q.l && q.c <= b[k - 1].c * 0.905;
    let px = null, lim = false;
    if (lockDn) { pend = true; continue; }
    if (pend) px = q.o;
    else if (k > i + 1 && q.o <= stop) px = q.o;
    else if (q.l <= stop) px = stop;
    else {
      if (k - i <= 20 && q.h >= entry * 1.2) hit = true;
      if (q.h >= tgt) { px = Math.max(tgt, k > i + 1 ? q.o : tgt); lim = true; }
      else if (k >= end) px = q.c;
    }
    if (px != null) return { r: px * (lim ? 1 : 1 - CFG.slip) / entry - 1 - CFG.cost, hit, hold: k - i, exit: k, d: e.d, full: end < b.length };
  }
  return { open: true, r: b.at(-1).c / entry - 1 - CFG.cost, d: e.d, exit: Infinity }; // 尚未出場，以最新收盤估值
}

export function summarize(tr) {
  const n = tr.length; if (!n) return { n: 0 };
  const r = tr.map(x => x.r).sort((a, b) => a - b), sum = r.reduce((a, b) => a + b, 0);
  const w = r.filter(x => x > 0), l = r.filter(x => x <= 0), avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
  const m = {}; for (const t of tr) (m[t.d.slice(0, 7)] ??= []).push(t.r);
  return { n, hit: tr.filter(x => x.hit).length / n, win: w.length / n, avg: sum / n, med: r[n >> 1], avgWin: avg(w), avgLoss: avg(l), worst: r[0],
    hold: avg(tr.map(x => x.hold)), months: Object.keys(m).sort().map(k => [k, avg(m[k]), m[k].length]) };
}

export function run(stocks) {
  const K = ['D', 'A', 'B', 'C'], tr = { D: [], A: [], B: [], C: [], base: [], baseD: [] }, skipped = { D: 0, A: 0, B: 0, C: 0 };
  const fw = { D: [], A: [], B: [], C: [], base: [], baseD: [] }, picks = [], last = {};
  const add = (k, t, sd) => { if (!t.open && t.full) tr[k].push(t); if (sd >= FROZEN) fw[k].push(t); };
  const cal = new Set(); for (const s of stocks) for (const q of s.bars.slice(-80)) cal.add(q.d);
  const lastDate = [...cal].sort().at(-1) || '';
  let above = 0, tot = 0;
  for (const s of stocks) {
    const n = s.bars.length; if (!n) continue;
    const b = adjust(s.bars), I = indicators(b);
    last[s.code] = [s.name, s.bars.at(-1).c, s.bars.at(-1).d];
    if (I.ma20[n - 1] && b[n - 1].d === lastDate) { tot++; if (b[n - 1].c > I.ma20[n - 1]) above++; }
    const busy = { D: -1, A: -1, B: -1, C: -1 };
    for (let i = 61; i < n - 1; i++) {
      for (const g of signals(b, I, i)) {
        if (i < busy[g.s]) continue;
        const t = simulate(b, i, g.stop, RULE[g.s]); if (!t) continue;
        if (t.skip) { skipped[g.s]++; continue; }
        add(g.s, t, b[i].d); busy[g.s] = t.exit;
      }
      if (i % 7 === 0 && I.t20[i] >= CFG.minTurnover && b[i].c >= CFG.minPrice) for (const k of ['base', 'baseD']) {
        const t = simulate(b, i, b[i].c * (1 - CFG.maxStop), RULE[k]); if (t && !t.skip) add(k, t, b[i].d);
      }
    }
    if (b[n - 1].d !== lastDate) continue;
    const sg = signals(b, I, n - 1); if (!sg.length) continue;
    const c = b[n - 1].c, warn = [];
    if (c >= b[n - 2].c * 1.095) warn.push('今天接近漲停，明天容易開高，超過追價上限就放棄');
    if (c > I.ma20[n - 1] * 1.12) warn.push('離月線已遠，短線過熱');
    if (I.ma60[n - 1] && c < I.ma60[n - 1]) warn.push('還在季線下方，上檔有套牢賣壓');
    for (const g of sg) { const R = RULE[g.s]; picks.push({ code: s.code, name: s.name, mkt: s.mkt, s: g.s, close: c, chg: c / b[n - 2].c - 1, max: c * (1 + R.chase), stop: g.stop, target: R.target ? c * (1 + R.target) : null, hold: R.hold, run: g.run ?? null, vr: g.vr, to: I.t20[n - 1], why: g.why, warn,
      bars: b.slice(-70).map((q, j) => { const z = n - Math.min(70, n) + j; return [q.d, +q.o.toFixed(2), +q.h.toFixed(2), +q.l.toFixed(2), +q.c.toFixed(2), Math.round(q.v / 1000), I.ma20[z] ? +I.ma20[z].toFixed(2) : null]; }) }); }
  }
  picks.sort((x, y) => K.indexOf(x.s) - K.indexOf(y.s));
  const stats = {}, forward = {}, mean = a => a.length ? a.reduce((p, q) => p + q, 0) / a.length : null;
  for (const k of [...K, 'base', 'baseD']) {
    stats[k] = { ...summarize(tr[k]), skipped: skipped[k] || 0 };
    const c = fw[k].filter(t => !t.open), o = fw[k].filter(t => t.open);
    forward[k] = { closed: c.length, open: o.length, win: c.length ? c.filter(t => t.r > 0).length / c.length : null, avg: mean(c.map(t => t.r)), openAvg: mean(o.map(t => t.r)) };
  }
  const ds = stocks.flatMap(s => s.bars.length ? [s.bars[0].d] : []).sort();
  return { lastDate, firstDate: ds[0] || '', frozen: FROZEN, days: [...cal].sort().slice(-70), universe: stocks.length, breadth: tot ? above / tot : null, stats, forward, picks, last };
}
