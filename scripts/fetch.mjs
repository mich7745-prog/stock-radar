// 抓上市(證交所)與上櫃(櫃買中心)每日收盤，一天一檔存在 hist/
import fs from 'node:fs'; import path from 'node:path';
const DIR = 'hist', KEEP = +(process.env.KEEP_DAYS || 500), MAX = +(process.env.MAX_PER_RUN || 250), GAP = 3500, BUDGET = +(process.env.MAX_MINUTES || 35) * 6e4, T0 = Date.now();
fs.mkdirSync(DIR, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const num = s => { const v = parseFloat(String(s ?? '').replace(/[,\s]/g, '')); return Number.isFinite(v) ? v : null; };
const strip = s => String(s ?? '').replace(/<[^>]*>/g, '').trim();
async function get(url) {
  for (let k = 0; k < 3; k++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
      if (r.ok) return JSON.parse(await r.text());
      console.warn(r.status, url);
    } catch (e) { console.warn(e.message, url); }
    await sleep(8000 * (k + 1));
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
// 兩個市場各存一檔，其中一邊抓不到時不影響另一邊，缺的下次再補
async function main() {
  const file = (d, m) => path.join(DIR, `${d}.${m}.csv`), fail = { TW: 0, TWO: 0 }, LIMIT = 4;
  let have = 0, used = 0;
  for (let k = 0; have < KEEP && used < MAX && k < KEEP * 1.7 && fail.TW < LIMIT; k++) {
    if (Date.now() - T0 > BUDGET) { console.log('時間到，已抓的先上線，其餘下次再補'); break; }
    const dt = new Date(now - k * 864e5), d = dt.toISOString().slice(0, 10), wd = dt.getUTCDay();
    if (wd === 0 || wd === 6 || (d === today && !done)) continue;
    let hit = false;
    for (const m of ['TW', 'TWO']) {
      if (fs.existsSync(file(d, m)) || fail[m] >= LIMIT) continue;
      if (m === 'TWO' && !(fs.existsSync(file(d, 'TW')) && fs.statSync(file(d, 'TW')).size)) continue; // 假日或上市未取得
      hit = true;
      const rows = parse(await get(SRC[m](d)), m);
      if (rows === null || (m === 'TWO' && !rows.length)) { console.error(`${d} ${m} 抓取失敗`); if (++fail[m] === LIMIT) console.error(`${m} 連續失敗 ${LIMIT} 次，本次停止抓這個市場`); continue; }
      fail[m] = 0;
      if (!rows.length && k < 5) { console.log(d, '沒有資料(假日或尚未公布)'); continue; } // 近日的下次再確認
      fs.writeFileSync(file(d, m), rows.map(r => r.join(',')).join('\n')); // 較早的假日存空檔，避免重抓
      console.log(d, m, rows.length);
    }
    if (hit) { used++; await sleep(GAP); } // 兩個市場是不同主機，每天只需間隔一次
    if (fs.existsSync(file(d, 'TW')) && fs.statSync(file(d, 'TW')).size) have++;
  }
  const days = [...new Set(fs.readdirSync(DIR).map(f => f.slice(0, 10)))].sort();
  for (const d of days.slice(0, Math.max(0, days.length - Math.ceil(KEEP * 1.1)))) for (const m of ['TW', 'TWO']) fs.rmSync(file(d, m), { force: true });
}
if (process.argv[1]?.endsWith('fetch.mjs')) await main();
