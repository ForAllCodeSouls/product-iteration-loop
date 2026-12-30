#!/usr/bin/env node
// 对比度计算器（WCAG 2.1 AA），零依赖、单文件。
// 用法：
//   node scripts/contrast.mjs --fg "#ffffff" --bg "#007aff" [--min 4.5]
//   node scripts/contrast.mjs --pairs pairs.txt        # 每行：名称|前景|背景|最小比
// 颜色支持 #rgb / #rgba / #rrggbb / #rrggbbaa / rgb() / rgba()，可用百分比与小数透明度。
// 退出码：全部达标 0，有不达标 10，用法或解析错误 2。

import fs from 'node:fs';

const DEFAULTS = { min: 4.5 };

function clamp255(v) { return Math.min(255, Math.max(0, v)); }

function parseColor(input, label = '颜色') {
  const s = String(input).trim().toLowerCase();
  let m;
  if ((m = /^#([0-9a-f]{3})$/.exec(s))) {
    const [r, g, b] = m[1].split('').map((h) => parseInt(h + h, 16));
    return { r, g, b, a: 1 };
  }
  if ((m = /^#([0-9a-f]{4})$/.exec(s))) {
    const [r, g, b, a] = m[1].split('').map((h) => parseInt(h + h, 16));
    return { r, g, b, a: a / 255 };
  }
  if ((m = /^#([0-9a-f]{6})$/.exec(s))) {
    const h = m[1];
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
  }
  if ((m = /^#([0-9a-f]{8})$/.exec(s))) {
    const h = m[1];
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: parseInt(h.slice(6, 8), 16) / 255,
    };
  }
  if ((m = /^rgba?\(([^)]+)\)$/.exec(s))) {
    const raw = m[1].split(/[,\s/]+/).filter(Boolean);
    if (raw.length < 3) throw new Error(`${label} 解析失败：${input}`);
    const ch = raw.slice(0, 3).map((p) => (p.endsWith('%') ? (parseFloat(p) / 100) * 255 : parseFloat(p)));
    const a = raw.length > 3 ? (raw[3].endsWith('%') ? parseFloat(raw[3]) / 100 : parseFloat(raw[3])) : 1;
    if (ch.some(Number.isNaN) || Number.isNaN(a)) throw new Error(`${label} 解析失败：${input}`);
    return { r: clamp255(ch[0]), g: clamp255(ch[1]), b: clamp255(ch[2]), a: Math.min(1, Math.max(0, a)) };
  }
  throw new Error(`${label} 解析失败：${input}（只认 #rgb / #rgba / #rrggbb / #rrggbbaa / rgb() / rgba()）`);
}

// 把半透明前景叠到不透明底色上：a*fg + (1-a)*bg
function composite(fg, bg) {
  if (fg.a >= 1) return fg;
  return {
    r: fg.a * fg.r + (1 - fg.a) * bg.r,
    g: fg.a * fg.g + (1 - fg.a) * bg.g,
    b: fg.a * fg.b + (1 - fg.a) * bg.b,
    a: 1,
  };
}

function linearize(v) {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(c) {
  return 0.2126 * linearize(c.r) + 0.7152 * linearize(c.g) + 0.0722 * linearize(c.b);
}

function ratio(fg, bg) {
  const f = composite(fg, bg);
  const l1 = luminance(f);
  const l2 = luminance(bg);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

function fmt(c) {
  const hex = (v) => Math.round(v).toString(16).padStart(2, '0');
  const base = `#${hex(c.r)}${hex(c.g)}${hex(c.b)}`;
  return c.a >= 1 ? base : `${base} @ ${Math.round(c.a * 100)}%`;
}

function judge(name, fgText, bgText, min) {
  const fg = parseColor(fgText, '前景色');
  const bg = parseColor(bgText, '背景色');
  if (bg.a < 1) {
    throw new Error(`背景 ${bgText} 带透明度：请先把它叠到最底的不透明色上再传进来`);
  }
  const r = ratio(fg, bg);
  const ok = r >= min;
  const tag = ok ? '[PASS]' : '[FAIL]';
  const head = name ? `${name}  ` : '';
  console.log(`${tag} ${r.toFixed(2)}:1  ${head}${fmt(fg)} on ${fmt(bg)}  (要求 ${min}:1)`);
  return ok;
}

function main(argv) {
  const args = { min: DEFAULTS.min };
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--fg') args.fg = argv[++i];
    else if (a === '--bg') args.bg = argv[++i];
    else if (a === '--min') args.min = parseFloat(argv[++i]);
    else if (a === '--pairs') args.pairs = argv[++i];
    else if (a === '-h' || a === '--help') args.help = true;
    else positional.push(a);
  }

  if (args.help || (!args.fg && !args.bg && !args.pairs && positional.length < 2)) {
    console.log('用法：');
    console.log('  node scripts/contrast.mjs --fg "#ffffff" --bg "#007aff" [--min 4.5]');
    console.log('  node scripts/contrast.mjs --pairs pairs.txt   # 每行：名称|前景|背景|最小比');
    console.log('  node scripts/contrast.mjs "#ffffff" "#007aff"');
    return 0;
  }

  let allOk = true;

  if (args.pairs) {
    const text = fs.readFileSync(args.pairs, 'utf8').replace(/^\uFEFF/, '');
    let n = 0;
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const parts = line.split('|').map((p) => p.trim());
      if (parts.length < 3) {
        console.log(`[SKIP] 格式不对（需要 名称|前景|背景[|最小比]）：${line}`);
        allOk = false;
        continue;
      }
      const [name, fg, bg, minText] = parts;
      const min = minText ? parseFloat(minText) : args.min;
      if (!judge(name, fg, bg, Number.isNaN(min) ? args.min : min)) allOk = false;
      n += 1;
    }
    if (n === 0) {
      throw new Error(`${args.pairs} 里没有可用的对比度行`);
    }
  } else {
    const fg = args.fg || positional[0];
    const bg = args.bg || positional[1];
    if (!judge('', fg, bg, Number.isNaN(args.min) ? DEFAULTS.min : args.min)) allOk = false;
  }

  return allOk ? 0 : 10;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (err) {
  console.error(`[ERROR] ${err.message}`);
  process.exitCode = 2;
}