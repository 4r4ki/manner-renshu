// アイコン画像を作るスクリプト: node tools/make-icons.js
const { chromium } = require('playwright');
const path = require('path');
const html = `<html><body style="margin:0">
<div style="width:512px;height:512px;background:#fff8ef;display:grid;place-items:center">
 <div style="width:420px;height:420px;border-radius:50%;background:#e2574c;display:flex;flex-direction:column;align-items:center;justify-content:center;box-shadow:0 0 0 14px #fff inset">
  <div style="font-size:170px;line-height:1">🙇</div>
  <div style="font:800 50px 'WenQuanYi Zen Hei',sans-serif;color:#fff;margin-top:10px;letter-spacing:2px">1日1マナー</div>
 </div></div></body></html>`;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 512, height: 512 } });
  await p.setContent(html);
  for (const s of [512, 192, 180]) {
    await p.setViewportSize({ width: 512, height: 512 });
    await p.evaluate(z => { document.body.style.zoom = z; }, s / 512);
    await p.setViewportSize({ width: s, height: s });
    await p.screenshot({ path: path.join(__dirname, '..', 'icons', `icon-${s}.png`) });
  }
  await b.close();
})();
