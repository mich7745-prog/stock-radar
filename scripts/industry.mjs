// 官方產業別，存成 ref/industry.json：{代號: 產業代碼或名稱}。抓不到時沿用舊檔
import fs from 'node:fs';
const F = 'ref/industry.json', old = fs.existsSync(F) ? JSON.parse(fs.readFileSync(F, 'utf8')) : {};
if (fs.existsSync(F) && Object.keys(old).length > 1500 && new Date().getUTCDay() !== 1) { console.log('產業分類沿用', Object.keys(old).length); process.exit(0); } // 每週一更新
const SRC = [
  ['TW', 'https://openapi.twse.com.tw/v1/opendata/t187ap03_L'],
  ['TWO', 'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O'],
  ['FM', 'https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockInfo'],
];
const out = { ...old };
for (const [m, u] of SRC) {
  if (m === 'FM' && Object.keys(out).length > 1500) break;
  try {
    const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/json' }, signal: AbortSignal.timeout(40000) });
    let j = JSON.parse(await r.text()); j = Array.isArray(j) ? j : j.data || []; let n = 0;
    if (j[0]) console.log(m, r.status, Object.keys(j[0]).slice(0, 12).join(','));
    for (const x of j) {
      const c = String(x['公司代號'] ?? x.SecuritiesCompanyCode ?? x.stock_id ?? '').trim(), g = String(x['產業別'] ?? x.SecuritiesIndustryCode ?? x.industry_category ?? '').trim();
      if (/^[1-9]\d{3}$/.test(c) && g && !(m === 'FM' && out[c])) { out[c] = g; n++; }
    }
    console.log(m, '取得', n);
  } catch (e) { console.warn(m, '產業分類抓取失敗', e.message); }
}
fs.mkdirSync('ref', { recursive: true }); if (Object.keys(out).length) fs.writeFileSync(F, JSON.stringify(out));
console.log('產業分類共', Object.keys(out).length);
