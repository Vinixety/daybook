// Renders the widget-picker preview images (res/drawable-nodpi/preview_*.png) from HTML mock-ups.
// Run from anywhere: node android/tools/previews.cjs
const { chromium } = require('playwright');
const path = require('path');
const out = path.join(__dirname, '..', 'app', 'src', 'main', 'res', 'drawable-nodpi');
const css = `
*{box-sizing:border-box;margin:0}body{font-family:Roboto,Inter,system-ui,sans-serif;background:transparent;padding:0}
.w{background:#fff;border-radius:20px;color:#37352f;box-shadow:0 1px 3px rgba(0,0,0,.12);overflow:hidden}
.h{display:flex;align-items:center;justify-content:space-between}.t{font-weight:700;font-size:15px}.s{font-size:12px;color:#787774}
.plus{width:34px;height:34px;border-radius:17px;background:#2383e2;color:#fff;font-size:22px;display:flex;align-items:center;justify-content:center}
.lbl{font-size:11px;color:#787774;font-weight:500;margin:10px 0 2px}.lbl i{color:#c4c3bf;font-style:normal;margin-left:6px}
.r{display:flex;align-items:center;gap:10px;padding:5px 0}.ck{width:21px;height:21px;border-radius:50%;border:1.8px solid #c4c3bf;flex:none}
.ck.on{background:#2383e2;border-color:#2383e2;position:relative}.ck.on:after{content:'';position:absolute;left:6px;top:3px;width:5px;height:9px;border:solid #fff;border-width:0 2.2px 2.2px 0;transform:rotate(45deg)}
.sq{border-radius:5px}.ti{font-size:14px}.ti.d{text-decoration:line-through;color:#787774}.m{font-size:12px;color:#787774}.m.red{color:#d44c47}
.amt{font-size:11px;font-weight:700;color:#1f6fc2;background:#e7f1fb;border-radius:11px;padding:3px 5px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}.tile{height:44px;border-radius:12px;background:#f4f4f2;display:flex;align-items:center;gap:7px;padding:0 8px}
.tile.on{background:#e7f1fb}.tn{font-size:13px;font-weight:500}.ts{font-size:11px;color:#787774}.fl{color:#d9730d;font-weight:500}
.big{font-size:32px;font-weight:700;color:#2383e2;line-height:1}.days{font-size:13px;color:#787774;margin-left:5px}
`;
const W = {
  today: `<div class="w" style="width:320px;height:250px;padding:12px 10px 4px 14px">
    <div class="h"><div><div class="t">Today</div><div class="s">Tuesday, Dec 15 · 2 due</div></div><div class="plus">+</div></div>
    <div class="lbl">TODAY'S GOALS<i>1/2</i></div>
    <div class="r"><span class="ck on"></span><span class="ti d">Finish bio worksheet</span></div>
    <div class="r"><span class="ck"></span><span class="ti">Clean room</span></div>
    <div class="lbl">DUE</div>
    <div class="r"><span class="ck"></span><div><div class="ti">Worksheet 5.2</div><div class="m">Homework · AP Biology · Tomorrow</div></div></div>
    <div class="r"><span class="ck sq"></span><div><div class="ti">Unit 4 test: cell respiration</div><div class="m">Test · AP Biology · Friday</div></div></div>
  </div>`,
  habits: `<div class="w" style="width:320px;height:150px;padding:12px">
    <div class="h" style="margin-bottom:8px"><div class="t">Habits</div><div class="s">1/3 today</div></div>
    <div class="grid">
      <div class="tile"><span class="amt">+5</span><div><div class="tn">Read</div><div class="ts">5/20 min</div></div></div>
      <div class="tile on"><span class="ck on"></span><div><div class="tn">Journal &amp; check in</div><div class="ts">Done · <span class="fl">🔥 4</span></div></div></div>
      <div class="tile"><span class="ck"></span><div><div class="tn">Study AP Biology</div><div class="ts">Today · <span class="fl">🔥 2</span></div></div></div>
    </div></div>`,
  test: `<div class="w" style="width:160px;height:160px;padding:14px">
    <div class="lbl" style="margin-top:0">NEXT TEST</div>
    <div style="display:flex;align-items:flex-end;margin-top:4px"><span class="big">3</span><span class="days">days</span></div>
    <div class="ti" style="font-weight:500;margin-top:4px">Unit 4 test: cell respiration</div>
    <div class="m">AP Biology · Fri, Dec 18</div></div>`,
};
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ deviceScaleFactor: 2 });
  for (const [k, html] of Object.entries(W)) {
    await p.setContent(`<style>${css}</style><div id="x" style="display:inline-block;padding:4px">${html}</div>`);
    await p.locator('#x').screenshot({ path: path.join(out, `preview_${k}.png`), omitBackground: true });
  }
  await b.close();
})();
