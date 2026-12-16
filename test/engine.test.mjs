import test from 'node:test'; import assert from 'node:assert/strict';
import { adjust, simulate, signals, indicators, CFG } from '../scripts/engine.mjs';
const day = i => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
const flat = (n, c = 100) => Array.from({ length: n }, (_, i) => ({ d: day(i), o: c, h: c * 1.005, l: c * .995, c, v: 1e6 }));
test('到達目標價：扣成本後約 19%', () => { const b = flat(40); b[5] = { ...b[5], h: 130, c: 125 }; const t = simulate(b, 0, 92); assert.ok(t.hit); assert.ok(Math.abs(t.r - (.2 - CFG.cost)) < 1e-9); });
test('同日碰到停損與目標，算停損', () => { const b = flat(40); b[5] = { ...b[5], h: 130, l: 80 }; const t = simulate(b, 0, 92); assert.ok(!t.hit && t.r < -.08); });
test('跳空跌破停損，用開盤價出場', () => { const b = flat(40); b[5] = { ...b[5], o: 85, h: 86, l: 84, c: 85 }; assert.ok(simulate(b, 0, 92).r < -.15); });
test('隔日開太高不追', () => { const b = flat(40); b[1] = { ...b[1], o: 104, h: 105 }; assert.ok(simulate(b, 0, 92).skip); });
test('第 20 個交易日收盤出場；未走完不計', () => { assert.equal(simulate(flat(40), 0, 92).hold, 20); assert.equal(simulate(flat(15), 0, 92), null); });
test('除息還原，不產生假跌幅', () => { const b = flat(10); for (let i = 5; i < 10; i++) b[i] = { ...b[i], o: 95, h: 95.5, l: 94.5, c: 95 }; b[5].x = 1; const a = adjust(b); assert.ok(Math.abs(a[4].c - 95) < 1e-9); });
test('爆量突破會觸發，且不偷看未來', () => { const b = flat(80, 50); b[70] = { ...b[70], o: 50, h: 53.2, l: 50, c: 53, v: 4e6 }; const s = signals(b, indicators(b), 70); assert.equal(s[0]?.s, 'A');
  const c = b.slice(0, 71); assert.deepEqual(signals(c, indicators(c), 70), s); });
test('洗盤回測會觸發', () => { const b = flat(90, 50); let p = 50; for (let i = 60; i < 70; i++) { p *= 1.004; b[i] = { ...b[i], o: p, h: p * 1.004, l: p * .996, c: p }; }
  b[70] = { ...b[70], o: 52, h: 56, l: 51.9, c: 55.8, v: 4e6 }; [[55, .9], [54, .9], [53.2, .8], [53.1, .8]].forEach(([c], k) => b[71 + k] = { ...b[0], d: day(71 + k), o: c + .4, h: c + .5, l: c - .3, c, v: 9e5 });
  b[75] = { ...b[0], d: day(75), o: 53.2, h: 54.6, l: 53, c: 54.5, v: 1.5e6 }; assert.ok(signals(b, indicators(b), 75).some(x => x.s === 'B')); });
