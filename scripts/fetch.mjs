// 抓上市(證交所)與上櫃(櫃買中心)每日收盤，一天一檔存在 hist/
import fs from 'node:fs'; import path from 'node:path';
const DIR = 'hist', KEEP = +(process.env.KEEP_DAYS || 500), MAX = +(process.env.MAX_PER_RUN || 500), GAP = 3500, BUDGET = +(process.env.MAX_MINUTES || 38) * 6e4, T0 = Date.now();
fs.mkdirSync(DIR, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const num = s => { const v = parseFloat(String(s ?? '').replace(/[,\s]/g, '')); return Number.isFinite(v) ? v : null; };
const strip = s => String(s ?? '').replace(/<[^>]*>/g, '').trim();
async function get(url, tries = 3, wait = 30000) {
  for (let k = 0; k < tries; k++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/json' }, signal: AbortSignal.timeout(wait) });
      if (r.ok) return JSON.parse(await r.text());
      console.warn(r.status, url);
    } catch (e) { console.warn(e.message, url); }
    if (k < tries - 1) await sleep(5000 * (k + 1));
  }
  return null;
}
// 依欄位名稱取值，不依賴欄位順序
export function parse(json, mkt) {
  if (!json) return null;
  for (const t of json.tables || []) {
    const f = (t.fields || []).map(x => strip(x).replace(/\s/g, ''));
    const at = (...n) => f.findIndex(x => n.some(y => x.startsWith(y)));
    const ix = { code: at('證券代號', '代號'), name: at('證券名稱', '名稱'), v: at('成交股數'), o: at('開盤'), h: at('最高'), l: at('最低'), c: at('收盤'), s: at('漲跌') };
    if (Object.values(ix).some(i => i < 0)) continue;
    const rows = [];
    for (const r of t.data || []) {
      const code = strip(r[ix.code]); if (!/^[1-9]\d{3}$/.test(code)) continue;
      const [o, h, l, c, v] = ['o', 'h', 'l', 'c', 'v'].map(k => num(r[ix[k]]));
      if (!o || !h || !l || !c || !v) continue;
      rows.push([mkt, code, strip(r[ix.name]).replace(/,/g, ''), o, h, l, c, v, /X|除/.test(strip(r[ix.s])) ? 1 : 0]);
    }
    return rows;
  }
  return [];
}
const now = new Date(Date.now() + 8 * 36e5); // 台北時間
const today = now.toISOString().slice(0, 10), done = now.getUTCHours() >= 15;
const SRC = {
  TW: d => `https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${d.replaceAll('-', '')}&type=ALLBUT0999&response=json`,
  TWO: d => `https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=${d.replaceAll('-', '/')}&id=&response=json`,
};
// 兩個市場各存一檔、同時進行；一邊慢或抓不到時不影響另一邊，缺的下次再補
async function main() {
  const file = (d, m) => path.join(DIR, `${d}.${m}.csv`), full = (d, m) => fs.existsSync(file(d, m)) && fs.statSync(file(d, m)).size > 0;
  const cand = [], known = new Map(); let twDone = false;
  for (let k = 0; k < KEEP * 1.7; k++) {
    const dt = new Date(now - k * 864e5), d = dt.toISOString().slice(0, 10), wd = dt.getUTCDay();
    if (wd && wd < 6 && !(d === today && !done)) cand.push([d, k]);
  }
  const late = () => Date.now() - T0 > BUDGET;
  async function worker(m, limit, tries, wait) {
    let fail = 0, used = 0, have = 0, miss = 0;
    for (const [d, k] of cand) {
      if (have >= KEEP || used >= MAX) break;
      if (late()) { console.log(m, '時間到，其餘下次再補'); break; }
      if (m === 'TWO') { // 以上市是否有資料判斷當天有沒有開盤
        while (!known.has(d) && !twDone && !late()) await sleep(300);
        if (!full(d, 'TW')) continue;
      }
      if (!fs.existsSync(file(d, m))) {
        used++;
        const rows = parse(await get(SRC[m](d), tries, wait), m);
        if (rows === null || (m === 'TWO' && !rows.length)) {
          miss++; console.error(`${d} ${m} 抓取失敗`);
          if (++fail >= limit) { console.error(`${m} 連續失敗 ${limit} 次，本次停止`); break; }
        } else {
          fail = 0;
          if (!rows.length && k < 5) console.log(d, '沒有資料(假日或尚未公布)'); // 近日的下次再確認
          else { fs.writeFileSync(file(d, m), rows.map(r => r.join(',')).join('\n')); console.log(d, m, rows.length); } // 假日存空檔
        }
        if (m === 'TW') known.set(d, 1);
        await sleep(GAP);
      }
      if (m === 'TW') known.set(d, 1);
      if (full(d, m)) have++;
    }
    if (m === 'TW') twDone = true;
    console.log(`${m} 共有 ${have} 天，本次失敗 ${miss} 天`);
  }
  await Promise.all([worker('TW', 4, 3, 30000), worker('TWO', 10, 2, 12000)]);
  const days = [...new Set(fs.readdirSync(DIR).map(f => f.slice(0, 10)))].sort();
  for (const d of days.slice(0, Math.max(0, days.length - Math.ceil(KEEP * 1.1)))) for (const m of ['TW', 'TWO']) fs.rmSync(file(d, m), { force: true });
}
if (process.argv[1]?.endsWith('fetch.mjs')) await main();
