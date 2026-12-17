# 量能買點雷達

每個交易日收盤後自動抓上市、上櫃行情，找出續噴型、埋伏型、暴漲守穩、爆量突破、洗盤回測、假跌破收回的股票，並重算回測成績。

## 上線步驟

1. 在 GitHub 建一個 Public repository，把這個資料夾的所有檔案放上去（包含 `.github` 資料夾）。
2. Settings → Pages → Source 選 **GitHub Actions**。
3. Actions → daily → **Run workflow**。第一次抓約 250 個工作天，約需 40 分鐘；第二次再補到約 500 個交易日。
4. 用手機打開 Pages 網址。iPhone 用 Safari 的「分享 → 加入主畫面」，Android 用 Chrome 選單的「加到主畫面」。

之後週一到週五約 17:47 自動更新，21:17 再補抓一次。GitHub 排程有時會延遲。

## 資料

`hist/` 是每日行情，上市（TW）和上櫃（TWO）各一檔。一邊抓不到時，另一邊照常更新，缺的日期下次再補。

## 調整條件

門檻都在 `scripts/engine.mjs`。改了規則就要把 `FROZEN` 改成當天日期，否則「上線後的真實表現」會混入調整時看過的資料。改完執行 `node --test test/*.test.mjs`。
不要為了讓回測變漂亮而反覆調門檻，那樣通常只會貼合過去，未來失效。
