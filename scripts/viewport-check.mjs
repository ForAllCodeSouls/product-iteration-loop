#!/usr/bin/env node
/**
 * 网页多视口自主检查（零依赖，Node ≥ 21 + 本机 Chrome/Chromium/Edge）
 *
 * 用法：
 *   node scripts/viewport-check.mjs <url 或 本地 html 路径> [选项]
 * 选项：
 *   --out <dir>        报告与截图目录，默认 ./vp-report
 *   --mobile-only      只跑手机/平板视口
 *   --light-only / --dark-only   只跑单一主题
 *   --timeout <ms>     单次导航超时，默认 15000
 *   --keep-open        截图后不退出浏览器（调试）
 *
 * 退出码：0 全部通过（可能有 WARN）；1 存在 FAIL；2 环境不满足（无浏览器/Node 版本低）
 *
 * 判定：FAIL = 横向溢出 / 页面脚本异常；WARN = 小触控目标、字号过小、文本截断、交互重叠、正文对比度不足、深色模式未生效、关键操作在首屏之外。
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import http from 'node:http';

const VIEWPORTS = [
  { name: 'android-320x568', w: 320, h: 568, mobile: true },
  { name: 'iphone-se-375x667', w: 375, h: 667, mobile: true },
  { name: 'iphone-390x844', w: 390, h: 844, mobile: true },
  { name: 'iphone-max-430x932', w: 430, h: 932, mobile: true },
  { name: 'phone-landscape-844x390', w: 844, h: 390, mobile: true },
  { name: 'ipad-768x1024', w: 768, h: 1024, mobile: true },
  { name: 'ipad-pro-1024x1366', w: 1024, h: 1366, mobile: false },
  { name: 'laptop-1280x800', w: 1280, h: 800, mobile: false },
  { name: 'desktop-1440x900', w: 1440, h: 900, mobile: false },
  { name: 'desktop-1920x1080', w: 1920, h: 1080, mobile: false },
];

const CANDIDATES = [
  process.env.CHROME_BIN,
  '/usr/local/bin/chromium',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/microsoft-edge',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

// ---------- 参数 ----------
const argv = process.argv.slice(2);
const target = argv.find((a) => !a.startsWith('--') && !isOptionValue(a));
function isOptionValue(s) {
  const i = argv.indexOf(s);
  return i > 0 && ['--out', '--timeout'].includes(argv[i - 1]);
}
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const flag = (k) => argv.includes('--' + k);

if (!target) {
  console.error('用法: node scripts/viewport-check.mjs <url|本地html> [--out dir] [--mobile-only] [--light-only|--dark-only]');
  process.exit(2);
}
if (!(typeof WebSocket === 'function')) { console.error('需要 Node ≥ 21（内置 WebSocket）'); process.exit(2); }
const bin = CANDIDATES.find((p) => existsSync(p));
if (!bin) { console.error('未找到 Chrome/Chromium/Edge，请设置 CHROME_BIN 环境变量指向浏览器可执行文件'); process.exit(2); }

const outDir = resolve(opt('out', 'vp-report'));
const timeout = Number(opt('timeout', 15000));
const url = /^(https?|file):/.test(target) ? target : 'file://' + resolve(target);
const themes = flag('light-only') ? ['light'] : flag('dark-only') ? ['dark'] : ['light', 'dark'];
const vps = flag('mobile-only') ? VIEWPORTS.filter((v) => v.mobile) : VIEWPORTS;

mkdirSync(outDir, { recursive: true });

// ---------- CDP 最小客户端 ----------
const port = 9400 + Math.floor(Math.random() * 400);
const userDir = join(tmpdir(), `vp-chrome-${process.pid}`);
const args = [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${userDir}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--no-sandbox',
  '--disable-dev-shm-usage', '--hide-scrollbars', '--allow-file-access-from-files',
  '--force-device-scale-factor=1', 'about:blank',
];
const proc = spawn(bin, args, { stdio: 'ignore', detached: false });
const cleanup = () => { try { proc.kill('SIGKILL'); } catch {} try { rmSync(userDir, { recursive: true, force: true }); } catch {} };
process.on('exit', cleanup);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getJSON(path) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port, path }, (r) => {
      let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

async function waitBrowser() {
  for (let i = 0; i < 100; i++) {
    try { return await getJSON('/json/version'); } catch { await sleep(200); }
  }
  throw new Error('浏览器 DevTools 端口未就绪');
}

class CDP {
  constructor(wsUrl) { this.ws = new WebSocket(wsUrl); this.id = 0; this.pending = new Map(); this.listeners = new Map(); }
  open() {
    return new Promise((res, rej) => {
      this.ws.addEventListener('open', () => res());
      this.ws.addEventListener('error', (e) => rej(e));
      this.ws.addEventListener('message', (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.id && this.pending.has(msg.id)) {
          const { res, rej } = this.pending.get(msg.id); this.pending.delete(msg.id);
          msg.error ? rej(new Error(msg.error.message)) : res(msg.result);
        } else if (msg.method) {
          (this.listeners.get(msg.method) || []).forEach((f) => f(msg.params));
        }
      });
    });
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    this.ws.send(JSON.stringify(payload));
    return new Promise((res, rej) => this.pending.set(id, { res, rej }));
  }
  on(method, fn, once = false) {
    const list = this.listeners.get(method) || [];
    const wrapped = (p) => { if (once) this.off(method, wrapped); fn(p); };
    this.listeners.set(method, [...list, wrapped]);
  }
  off(method, fn) { this.listeners.set(method, (this.listeners.get(method) || []).filter((f) => f !== fn)); }
}

// ---------- 页面内检测脚本 ----------
const INSPECT = `(() => {
  const vw = window.innerWidth, vh = window.innerHeight;
  const res = { vw, vh, scrollW: document.documentElement.scrollWidth, bodyBg: '', textColor: '', overflow: [], overlap: [], tinyTarget: [], smallFont: [], clipped: [], belowFold: [] };
  const sel = (el) => {
    if (!el || el === document.body) return 'body';
    const cls = (typeof el.className === 'string' && el.className.trim()) ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '';
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + cls;
  };
  const visible = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const minSize = vw < 768 ? 44 : 24;
  const all = Array.from(document.querySelectorAll('body *')).slice(0, 3000);
  const inter = [];
  for (const el of all) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if ((r.right > vw + 1 || r.left < -1) && res.overflow.length < 12) {
      res.overflow.push({ el: sel(el), left: Math.round(r.left), right: Math.round(r.right), over: Math.round(Math.max(r.right - vw, -r.left)) });
    }
    const tag = el.tagName.toLowerCase();
    const isInter = ['button', 'a', 'input', 'select', 'textarea'].includes(tag) || el.getAttribute('role') === 'button' || el.hasAttribute('onclick');
    if (isInter) {
      inter.push({ name: sel(el), r });
      if ((r.width < minSize || r.height < minSize) && res.tinyTarget.length < 12) {
        res.tinyTarget.push({ el: sel(el), w: Math.round(r.width), h: Math.round(r.height), min: minSize });
      }
      if (r.top > vh && res.belowFold.length < 8) res.belowFold.push({ el: sel(el), top: Math.round(r.top) });
    }
    const hasText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
    if (hasText) {
      const cs = getComputedStyle(el);
      const fs = parseFloat(cs.fontSize);
      if (fs && fs < 12 && res.smallFont.length < 12) res.smallFont.push({ el: sel(el), fontSize: fs });
      if (el.scrollWidth > el.clientWidth + 1 && (cs.overflowX === 'hidden' || cs.overflowX === 'clip') && !el.title && !el.getAttribute('aria-label') && res.clipped.length < 12) {
        res.clipped.push({ el: sel(el) });
      }
    }
  }
  for (let i = 0; i < inter.length && i < 120; i++) {
    for (let j = i + 1; j < inter.length && j < 120; j++) {
      const a = inter[i].r, b = inter[j].r;
      if (a.top > vh || b.top > vh || a.bottom < 0 || b.bottom < 0) continue;
      const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (ox > 4 && oy > 4) {
        const small = Math.min(a.width * a.height, b.width * b.height) || 1;
        if ((ox * oy) / small > 0.3 && res.overlap.length < 10) res.overlap.push({ a: inter[i].name, b: inter[j].name });
      }
    }
  }
  const bs = getComputedStyle(document.body);
  res.bodyBg = bs.backgroundColor; res.textColor = bs.color;
  const vm2 = document.querySelector('meta[name="viewport"]');
  res.viewportMeta = vm2 ? vm2.getAttribute('content') : null;
  res.clientW = document.documentElement.clientWidth;
  return res;
})()`;

// ---------- 颜色对比度 ----------
function parseColor(c) {
  const m = String(c).match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const p = m[1].split(',').map((x) => parseFloat(x));
  return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] };
}
function lum(c) {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}
function contrast(a, b) {
  const l1 = lum(a), l2 = lum(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

// ---------- 主流程 ----------
const results = [];
let hadFail = false;

async function run() {
  const version = await waitBrowser();
  const cdp = new CDP(version.webSocketDebuggerUrl);
  await cdp.open();
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = sessionId;

  await cdp.send('Page.enable', {}, S);
  await cdp.send('Runtime.enable', {}, S);
  await cdp.send('Log.enable', {}, S);

  let pageErrors = [];
  cdp.on('Runtime.exceptionThrown', (p) => {
    const d = p.exceptionDetails || {};
    pageErrors.push((d.exception && (d.exception.description || d.exception.value)) || d.text || 'unknown exception');
  }, true);

  for (const theme of themes) {
    for (const v of vps) {
      pageErrors = [];
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: v.w, height: v.h, deviceScaleFactor: 1, mobile: v.mobile,
      }, S);
      await cdp.send('Emulation.setEmulatedMedia', {
        media: 'screen',
        features: [{ name: 'prefers-color-scheme', value: theme }],
      }, S);
      await cdp.send('Page.navigate', { url }, S);
      // 等 readyState complete
      const t0 = Date.now();
      for (;;) {
        const r = await cdp.send('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true }, S).catch(() => ({ result: { value: '' } }));
        if (r.result && r.result.value === 'complete') break;
        if (Date.now() - t0 > timeout) break;
        await sleep(150);
      }
      await sleep(400); // 等字体/图片/首屏渲染稳定

      const shot = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, S).catch(() => null);
      const file = join(outDir, `${theme}-${v.name}.png`);
      if (shot && shot.data) writeFileSync(file, Buffer.from(shot.data, 'base64'));

      let data = null;
      try {
        const r = await cdp.send('Runtime.evaluate', { expression: INSPECT, returnByValue: true, awaitPromise: false }, S);
        data = r.result && r.result.value;
      } catch (e) { /* 页面可能已崩 */ }

      const row = { theme, vp: v.name, w: v.w, h: v.h, shot: shot ? file : null, fails: [], warns: [], data, pageErrors: [...pageErrors] };
      if (!data) {
        row.fails.push('页面无法执行检测脚本（可能崩溃或安全策略阻断）');
      } else {
        if (v.mobile && !data.viewportMeta) row.fails.push('缺少 <meta name="viewport">，手机上整页会被缩成 980px 布局视口（实际 innerWidth=' + data.vw + '）');
        if (v.mobile && data.viewportMeta && !/width\s*=\s*device-width/.test(data.viewportMeta)) row.warns.push('viewport meta 未写 width=device-width：' + data.viewportMeta);
        if (data.scrollW > v.w + 1) row.fails.push(`横向溢出：文档宽度 ${data.scrollW} > 视口 ${v.w}`);
        if (data.overflow.length) row.fails.push(`越界元素 ${data.overflow.length} 个：` + data.overflow.slice(0, 6).map((o) => `${o.el}(右缘+${o.over})`).join('、'));
        if (pageErrors.length) row.fails.push(`页面脚本异常 ${pageErrors.length} 个：` + pageErrors.slice(0, 2).join(' | ').replace(/\s+/g, ' ').slice(0, 200));

        if (data.tinyTarget.length) row.warns.push(`触控/点击目标过小 ${data.tinyTarget.length} 个（建议 ≥ ${v.w < 768 ? 44 : 24}px）：` + data.tinyTarget.slice(0, 5).map((t) => `${t.el} ${t.w}×${t.h}`).join('、'));
        if (data.overlap.length) row.warns.push(`交互元素重叠 ${data.overlap.length} 处：` + data.overlap.slice(0, 4).map((o) => `${o.a} × ${o.b}`).join('、'));
        if (data.smallFont.length) row.warns.push(`字号 < 12px ${data.smallFont.length} 处：` + data.smallFont.slice(0, 4).map((s) => `${s.el} ${s.fontSize}px`).join('、'));
        if (data.clipped.length) row.warns.push(`文本被截断且无 title/aria-label ${data.clipped.length} 处：` + data.clipped.slice(0, 4).map((c) => c.el).join('、'));
        if (data.belowFold.length && v.w < 768) row.warns.push(`首屏外操作 ${data.belowFold.length} 个（需滚动才可见，确认是否合理）：` + data.belowFold.slice(0, 4).map((b) => `${b.el} top=${b.top}`).join('、'));

        const bg = parseColor(data.bodyBg), fg = parseColor(data.textColor);
        if (bg && fg && bg.a > 0.5) {
          const cr = contrast(bg, fg);
          if (cr < 4.5) row.warns.push(`正文对比度 ${cr.toFixed(2)}:1 < 4.5:1（背景 ${data.bodyBg} / 文字 ${data.textColor}）`);
        }
        if (theme === 'dark' && bg && lum(bg) > 0.7) row.warns.push(`深色模式未生效：body 背景仍为 ${data.bodyBg}（检查 prefers-color-scheme 或主题开关是否依赖 localStorage）`);
      }
      if (row.fails.length) hadFail = true;
      results.push(row);
      const tag = row.fails.length ? 'FAIL' : row.warns.length ? 'WARN' : 'OK  ';
      console.log(`[${tag}] ${theme.padEnd(5)} ${v.name.padEnd(22)} fail=${row.fails.length} warn=${row.warns.length}`);
    }
  }

  if (!flag('keep-open')) { await cdp.send('Browser.close').catch(() => {}); }
}

// ---------- 报告 ----------
function renderReport() {
  const lines = [];
  lines.push('# 网页多视口自主检查报告', '');
  lines.push(`- 目标：${url}`);
  lines.push(`- 浏览器：${bin}`);
  lines.push(`- 视口：${vps.length} 个 × 主题 ${themes.join('/')} = ${results.length} 轮`);
  const fails = results.filter((r) => r.fails.length).length;
  const warns = results.filter((r) => !r.fails.length && r.warns.length).length;
  lines.push(`- 结论：FAIL ${fails} 轮 / WARN ${warns} 轮 / 通过 ${results.length - fails - warns} 轮`);
  lines.push('', '## 汇总', '', '| 主题 | 视口 | 尺寸 | 结果 | 说明 |', '|---|---|---|---|---|');
  for (const r of results) {
    const st = r.fails.length ? 'FAIL' : r.warns.length ? 'WARN' : 'OK';
    const msg = [...r.fails, ...r.warns].join('；').replace(/\|/g, '/').replace(/\s+/g, ' ').slice(0, 220);
    lines.push(`| ${r.theme} | ${r.vp} | ${r.w}×${r.h} | ${st} | ${msg || '—'} |`);
  }
  const detail = results.filter((r) => r.fails.length || r.warns.length);
  if (detail.length) {
    lines.push('', '## 明细', '');
    for (const r of detail) {
      lines.push(`### ${r.theme} / ${r.vp}（${r.w}×${r.h}）`, '');
      if (r.shot) lines.push(`- 截图：\`${r.shot}\``);
      r.fails.forEach((f) => lines.push(`- **FAIL** ${f}`));
      r.warns.forEach((w) => lines.push(`- WARN ${w}`));
      lines.push('');
    }
  }
  lines.push('', '## 判定口径', '',
    '- **FAIL**：横向溢出（文档宽 > 视口）、元素越界、页面脚本异常。必须修。',
    '- **WARN**：触控目标 < 44px（移动）/24px（桌面）、交互元素重叠 > 30%、字号 < 12px、文本截断无替代说明、正文对比度 < 4.5:1、深色模式未生效、首屏外关键操作。逐项判断是否可接受。',
    '- 截图仅覆盖当前视口（不截长图）；要长图用 `captureBeyondViewport`，本脚本刻意不用，避免超长图掩盖首屏问题。');
  return lines.join('\n');
}

try {
  await run();
  const md = renderReport();
  writeFileSync(join(outDir, 'report.md'), md);
  writeFileSync(join(outDir, 'report.json'), JSON.stringify(results.map(({ data, ...r }) => r), null, 2));
  console.log('\n' + md.split('\n').slice(0, 12).join('\n'));
  console.log(`\n报告：${join(outDir, 'report.md')}`);
  console.log(`截图目录：${outDir}`);
  process.exit(hadFail ? 1 : 0);
} catch (e) {
  console.error('检查失败：', e.message);
  process.exit(2);
}
