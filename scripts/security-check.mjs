#!/usr/bin/env node
// 网页安全体检（防批量扫描与信息枚举）— 零依赖，Node >= 21
// 用法：
//   node scripts/security-check.mjs http://127.0.0.1:8787
//   node scripts/security-check.mjs https://demo.example.com --allow-host demo.example.com
//   node scripts/security-check.mjs http://127.0.0.1:8787 --rate-test --out sec-report
// 参数：--out <dir> 产物目录（默认 sec-report）| --allow-host a.com,b.com 放行外部主机
//       --rate-test 额外做 20 并发限速探测 | --timeout <ms> 单请求超时（默认 6000）
//       --json-only 只写 json | --quiet 只输出结论行
// 退出码：0 无 FAIL；1 有 FAIL；2 参数/连接错误
// 只允许对自己开发或已获授权的站点执行。

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const PROBES = [
  // critical：命中即真实泄露
  { p: '/.git/config', level: 'critical', why: 'Git 仓库配置' },
  { p: '/.git/HEAD', level: 'critical', why: 'Git 仓库 HEAD' },
  { p: '/.svn/entries', level: 'critical', why: 'SVN 元数据' },
  { p: '/.env', level: 'critical', why: '环境变量文件' },
  { p: '/.env.bak', level: 'critical', why: '环境变量备份' },
  { p: '/.DS_Store', level: 'critical', why: 'macOS 目录索引' },
  { p: '/.htaccess', level: 'critical', why: 'Apache 配置' },
  { p: '/web.config', level: 'critical', why: 'IIS 配置' },
  { p: '/backup.zip', level: 'critical', why: '站点备份包' },
  { p: '/www.zip', level: 'critical', why: '站点源码包' },
  { p: '/backup.tar.gz', level: 'critical', why: '备份压缩包' },
  { p: '/db.sql', level: 'critical', why: '数据库导出' },
  { p: '/dump.sql', level: 'critical', why: '数据库导出' },
  { p: '/phpinfo.php', level: 'critical', why: 'PHP 信息页' },
  { p: '/server-status', level: 'critical', why: 'Apache 状态页' },
  { p: '/WEB-INF/web.xml', level: 'critical', why: 'Java 部署描述符' },
  { p: '/actuator/env', level: 'critical', why: 'Spring 环境变量' },
  { p: '/package.json', level: 'critical', why: 'Node 依赖清单' },
  { p: '/composer.json', level: 'critical', why: 'PHP 依赖清单' },
  { p: '/app.js.map', level: 'critical', why: '前端 source map' },
  { p: '/main.js.map', level: 'critical', why: '前端 source map' },
  { p: '/api/docs', level: 'critical', why: '接口文档' },
  { p: '/v2/api-docs', level: 'critical', why: 'Swagger 描述' },
  { p: '/swagger-ui.html', level: 'critical', why: 'Swagger UI' },
  { p: '/uploads/', level: 'critical', why: '上传目录' },
  { p: '/files/', level: 'critical', why: '文件目录' },
  { p: '/backup/', level: 'critical', why: '备份目录' },
  { p: '/logs/', level: 'critical', why: '日志目录' },
  { p: '/data/', level: 'critical', why: '数据目录' },
  { p: '/admin/', level: 'critical', why: '管理入口' },
  // info：存在也要判断是否应当公开
  { p: '/robots.txt', level: 'info', why: 'robots' },
  { p: '/sitemap.xml', level: 'info', why: 'sitemap' },
  { p: '/.well-known/security.txt', level: 'info', why: '安全联系' },
  { p: '/login', level: 'info', why: '登录页' },
  { p: '/actuator/health', level: 'info', why: '健康检查' },
];

const STACK_SIGNS = [
  'Traceback (most recent call last)',
  'goroutine 1 [running]',
  'Exception in thread',
  'SQLSTATE',
  'java.lang.',
  'node_modules/',
  'panic: runtime error',
  'Microsoft OLE DB Provider',
  'ENOENT: no such file',
  'ECONNREFUSED',
];

// 服务端绝对路径泄露（跨平台）：Windows 盘符路径，或 POSIX 系统目录下的深层路径
const ABS_PATH = /(?:[A-Za-z]:\\[^\s<"']{3,}|\/(?:home|var|www|usr|opt|srv|root|data)\/[^\s<"']{3,})/;

const args = process.argv.slice(2);
const target = args.find((a) => !a.startsWith('--') && /^https?:\/\//i.test(a));
const getFlag = (name, def = null) => {
  const i = args.indexOf(name);
  if (i === -1) return def;
  const v = args[i + 1];
  return v && !v.startsWith('--') ? v : true;
};
const OUT = typeof getFlag('--out') === 'string' ? getFlag('--out') : 'sec-report';
const TIMEOUT = Number(getFlag('--timeout', 6000)) || 6000;
const ALLOW = String(getFlag('--allow-host', '') || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const RATE = Boolean(getFlag('--rate-test', false));
const JSON_ONLY = Boolean(getFlag('--json-only', false));
const QUIET = Boolean(getFlag('--quiet', false));

if (!target) {
  console.error('用法: node security-check.mjs <http(s)://url> [--out dir] [--allow-host h] [--rate-test] [--timeout ms]');
  process.exit(2);
}

let base;
try {
  base = new URL(target);
} catch {
  console.error(`[ERR] 不是合法 URL：${target}`);
  process.exit(2);
}

// 主机白名单：默认只放行本机与内网，外部域名必须显式授权
const host = base.hostname.toLowerCase();
const isPrivate = (h) =>
  h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]' ||
  h.endsWith('.local') || h.endsWith('.localhost') ||
  /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h) ||
  /^172\.(1[6-9]|2\d|3[01])\./.test(h) || /^127\./.test(h);
if (!isPrivate(host) && !ALLOW.some((a) => host === a || host.endsWith(`.${a}`))) {
  console.error(`[ERR] 主机 ${host} 不在白名单。只对自己开发或已获授权的站点做检查；确认后加 --allow-host ${host}`);
  process.exit(2);
}

const results = [];
const add = (level, item, detail, fix) => results.push({ level, item, detail, fix });

const norm = (s) => s.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<!--[\s\S]*?-->/g, ' ').replace(/\s+/g, ' ').trim();

async function req(path, opts = {}) {
  const url = new URL(path, base).toString();
  const started = Date.now();
  try {
    const r = await fetch(url, {
      redirect: 'manual',
      headers: { 'Cache-Control': 'no-cache', 'User-Agent': 'ProductIterationLoop-SecCheck/1.0 (self-audit)', ...(opts.headers || {}) },
      method: opts.method || 'GET',
      signal: AbortSignal.timeout(opts.timeout || TIMEOUT),
    });
    const raw = opts.noBody ? '' : await r.text().catch(() => '');
    const headers = {};
    r.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
    return { status: r.status, headers, body: raw.slice(0, 300000), ms: Date.now() - started, ok: true };
  } catch (e) {
    return { status: 0, headers: {}, body: '', ms: Date.now() - started, ok: false, err: String(e.message || e) };
  }
}

const looksLikeHome = (body, home) => {
  if (!home) return false;
  const a = norm(body), b = norm(process.env.__HOME || home);
  if (!a || !b) return false;
  const sameHead = a.slice(0, 120) === b.slice(0, 120);
  const ratio = Math.min(a.length, b.length) / Math.max(a.length, b.length, 1);
  return (a === b) || (sameHead && ratio > 0.7);
};

const isRealLeak = (probe, r) => {
  const ct = (r.headers['content-type'] || '').toLowerCase();
  const b = r.body;
  const len = b.length;
  if (/\.git\//.test(probe.p) && (/\[core\]/i.test(b) || /^ref:\s+refs\//i.test(b))) return true;
  if (/\.env/.test(probe.p) && /^[A-Z][A-Z0-9_]{2,}=/m.test(b)) return true;
  if (/DS_Store/.test(probe.p) && (b.startsWith('Bud1') || b.includes('Bud1'))) return true;
  if (/\.map$/.test(probe.p) && /"sources"|"mappings"/.test(b)) return true;
  if (/(package|composer)\.json$/.test(probe.p) && /"(name|version|dependencies)"/.test(b)) return true;
  if (/(\.zip|\.tar\.gz|\.sql|\.htaccess|web\.config|web\.xml)$/.test(probe.p) && len > 200 && !ct.includes('text/html')) return true;
  if (/phpinfo|server-status|actuator|swagger|api-docs/i.test(probe.p) && len > 300 && !ct.includes('text/html')) return true;
  if (/phpinfo/i.test(probe.p) && /PHP Version|phpinfo\(\)/.test(b)) return true;
  if (/Index of \/|Directory listing for|<title>Directory /i.test(b)) return true;
  if (/\.(env|bak|zip|sql)$/.test(probe.p) && len > 100) return true;
  return false;
};

(async () => {
  const home = await req('/');
  if (!home.ok) {
    console.error(`[ERR] 无法连接 ${base.origin}：${home.err || 'unknown'}`);
    process.exit(2);
  }
  process.env.__HOME = home.body;

  // ---- 1. 响应头 ----
  const h = home.headers;
  const https = base.protocol === 'https:';
  const need = [
    ['content-security-policy', 'FAIL', '缺 CSP：无法收敛脚本来源', "default-src 'self'; script-src 'self'"],
    ['x-content-type-options', 'FAIL', '缺 nosniff，浏览器可能嗅探类型', 'X-Content-Type-Options: nosniff'],
  ];
  for (const [k, lv, why, fix] of need) {
    if (!h[k]) add(lv, `响应头 ${k}`, why, fix);
    else if (k === 'x-content-type-options' && !/nosniff/i.test(h[k])) add('FAIL', '响应头 x-content-type-options', '值不是 nosniff', fix);
  }
  const frameOk = !!h['x-frame-options'] || /frame-ancestors/i.test(h['content-security-policy'] || '');
  if (!frameOk) add('FAIL', '点击劫持防护', '既无 X-Frame-Options 也无 CSP frame-ancestors', "X-Frame-Options: DENY");
  if (!h['referrer-policy']) add('WARN', '响应头 referrer-policy', '缺 Referrer-Policy', 'strict-origin-when-cross-origin');
  if (!h['permissions-policy']) add('WARN', '响应头 permissions-policy', '缺 Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (https && !h['strict-transport-security']) add('FAIL', 'HSTS', 'HTTPS 站点缺 Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  if (!https) add('WARN', '传输加密', '当前为 HTTP，无 TLS', '生产环境强制 HTTPS 并跳转');
  if (h['server'] && /\d+\.\d+/.test(h['server'])) add('WARN', '版本指纹 server', `暴露版本：${h['server']}`, '关闭 server_tokens / 隐藏版本');
  for (const k of ['x-powered-by', 'x-aspnet-version', 'x-generator']) {
    if (h[k]) add('WARN', `版本指纹 ${k}`, `暴露：${h[k]}`, '移除该响应头');
  }
  if (h['access-control-allow-origin'] === '*' && (h['access-control-allow-credentials'] || '').toLowerCase() === 'true') {
    add('FAIL', 'CORS 配置', '通配 Origin 且允许携带凭证', '改为精确域名白名单');
  }
  const cookie = h['set-cookie'] || '';
  if (cookie) {
    if (!/httponly/i.test(cookie)) add('WARN', 'Cookie 属性', '缺 HttpOnly（JS 可读，XSS 可直接窃取会话）', '加 HttpOnly');
    if (!/samesite/i.test(cookie)) add('WARN', 'Cookie 属性', '缺 SameSite', '加 SameSite=Lax 或 Strict');
    if (https && !/secure/i.test(cookie)) add('WARN', 'Cookie 属性', 'HTTPS 下缺 Secure', '加 Secure');
  }
  // CORS 回显探测
  const corsProbe = await req('/', { headers: { Origin: 'https://pil-probe.invalid', noBody: true } });
  if (corsProbe.ok && (corsProbe.headers['access-control-allow-origin'] || '').includes('pil-probe.invalid')) {
    add('WARN', 'CORS Origin 回显', '服务端反射了任意 Origin', '只回显白名单内的 Origin');
  }
  // TRACE
  const trace = await req('/', { method: 'TRACE', noBody: true });
  if (trace.ok && trace.status >= 200 && trace.status < 300) add('WARN', 'TRACE 方法', '服务端响应 TRACE 请求（XST 风险）', '禁用 TRACE/TRACK');

  // ---- 2. 敏感路径探测（并发 6）----
  const queue = [...PROBES];
  let spaFallback = 0;
  const workers = Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const probe = queue.shift();
      const r = await req(probe.p);
      if (!r.ok) { add('WARN', `探测失败 ${probe.p}`, r.err || '连接失败', '检查服务是否稳定'); continue; }
      const s = r.status;
      if (s === 0) continue;
      if (s === 200 || s === 206) {
        if (looksLikeHome(r.body, home.body)) { spaFallback++; continue; } // SPA 兜底，不算泄露
        if (isRealLeak(probe, r)) {
          add('FAIL', `敏感路径可读 ${probe.p}`, `${probe.why} 可被直接下载（${r.body.length} 字节）`, '从 Web 根移除或加访问规则拒绝，返回 404');
          continue;
        }
        const empty = r.body.trim().length < 50;
        if (probe.level === 'critical') {
          add(empty ? 'WARN' : 'WARN', `路径存在 ${probe.p}`, empty ? `${probe.why} 返回空 200` : `${probe.why} 返回 200（${r.body.length} 字节），确认是否应公开`, '不需要就移除；需要则加鉴权与限速');
        } else if (probe.level === 'info' && r.body.length > 50) {
          add('INFO', `公开路径 ${probe.p}`, `${probe.why} 可访问，确认是否预期`, '/login 应有登录限速；robots 不应列内部路径');
        }
      } else if (s === 401 || s === 403) {
        add('WARN', `路径存在但被拦 ${probe.p}`, `返回 ${s}，暴露了路径存在性`, '统一用 404 兜底，或在网关层直接拒绝');
      } else if ([301, 302, 303, 307, 308].includes(s)) {
        const loc = r.headers['location'] || '';
        if (/login|signin|auth/i.test(loc)) continue;
        add('WARN', `重定向 ${probe.p}`, `${s} → ${loc || '(空)'}`, '确认跳转目标受控，不漏内部地址');
      } else if (s === 429) {
        add('INFO', `限速生效 ${probe.p}`, '返回 429', '-');
      }
      // 404 / 400 / 410 → OK
    }
  });
  await Promise.all(workers);
  if (spaFallback >= 8) {
    add('INFO', `SPA 兜底覆盖 ${spaFallback} 个探测路径`, '未知路径全部回落首页模板，扫描器会认为「处处存在」', 'catch-all 收敛到 /app/* 等已知前缀，/api/* 未知接口返回 404');
  }

  // ---- 3. 错误页信息泄露 ----
  const rand = Math.random().toString(36).slice(2, 10);
  const errPaths = [`/__pil_probe_${rand}`, `/api/__pil_probe_${rand}?id=1'&q=<script>`];
  for (const p of errPaths) {
    const r = await req(p);
    if (!r.ok || !r.body) continue;
    const hit = STACK_SIGNS.filter((s) => r.body.includes(s));
    const absHit = ABS_PATH.test(r.body);
    if (hit.length || absHit) {
      const why = [...hit, ...(absHit ? ['服务端绝对路径'] : [])].join(' / ');
      add('FAIL', `错误页泄露内部信息 ${p}`, `响应含：${why}`, '统一错误页；堆栈与路径只进服务端日志，对外只给归类人话 + 请求 ID');
    }
    if (/^\s*</.test(r.body) && !looksLikeHome(r.body, home.body) && r.status === 200) {
      add('WARN', `未知路径返回 200 ${p}`, 'catch-all 过宽，扫描器会认为处处存在', 'catch-all 收敛到已知前缀，其余返回 404');
    }
  }

  // ---- 4. robots 泄露 ----
  const robots = await req('/robots.txt');
  if (robots.ok && robots.status === 200 && robots.body) {
    const dis = [...robots.body.matchAll(/Disallow:\s*(\S+)/gi)].map((m) => m[1]).filter((x) => x && x !== '/');
    if (dis.length) add('WARN', 'robots.txt 列出内部路径', `包含 ${dis.length} 条 Disallow：${dis.slice(0, 5).join(', ')}`, '敏感路径靠鉴权与 404，不靠 robots 遮挡');
  }

  // ---- 5. 限速探测（可选）----
  if (RATE) {
    const burst = await Promise.all(Array.from({ length: 20 }, () => req(`/__pil_rate_${rand}`)));
    const codes = burst.reduce((m, x) => { m[x.status] = (m[x.status] || 0) + 1; return m; }, {});
    const limited = (codes[429] || 0) + (codes[503] || 0);
    if (limited > 0) add('INFO', '限速信号', `20 并发命中 ${limited} 次 429/503`, '-');
    else add('WARN', '未见限速信号', `20 并发全部为 ${Object.keys(codes).join('/')}，未触发限速`, '按 IP/会话/接口三层加令牌桶，敏感接口阈值更低');
  }

  // ---- 输出 ----
  const fails = results.filter((r) => r.level === 'FAIL');
  const warns = results.filter((r) => r.level === 'WARN');
  const infos = results.filter((r) => r.level === 'INFO');
  const verdict = fails.length ? 'FAIL' : warns.length ? 'WARN' : 'OK';
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

  await mkdir(OUT, { recursive: true });
  const payload = {
    target: base.toString(), verdict, checked_at: new Date().toISOString(),
    summary: { FAIL: fails.length, WARN: warns.length, INFO: infos.length },
    home: { status: home.status, ms: home.ms, server: h['server'] || null },
    results,
  };
  await writeFile(join(OUT, 'report.json'), JSON.stringify(payload, null, 2), 'utf8');

  const one = (s) => String(s).replace(/\s+/g, ' ').replace(/\|/g, '\\|').slice(0, 200);
  if (!JSON_ONLY) {
    const lines = [
      `# 安全体检报告 — ${base.origin}`,
      '',
      `- 结论：**${verdict}**（FAIL ${fails.length} / WARN ${warns.length} / INFO ${infos.length}）`,
      `- 时间：${payload.checked_at}`,
      `- 首页：${home.status} / ${home.ms}ms / server: ${h['server'] || '(隐藏)'}`,
      `- 主机白名单：${isPrivate(host) ? '本机或内网（默认放行）' : `显式放行 ${ALLOW.join(',')}`}`,
      '',
      '| 级别 | 项目 | 说明 | 建议 |',
      '|---|---|---|---|',
      ...results.map((r) => `| ${r.level} | ${one(r.item)} | ${one(r.detail)} | ${one(r.fix)} |`),
      '',
      '> 仅覆盖被动响应特征与常见敏感路径，不含爆破、越权、上传、CSRF、SSRF 等主动测试；这些需按 `references/security-checklist.md` 手工验证。',
    ];
    await writeFile(join(OUT, 'report.md'), lines.join('\n'), 'utf8');
  }

  if (!QUIET) {
    for (const r of fails) console.log(`[FAIL] ${r.item} — ${r.detail}`);
    for (const r of warns) console.log(`[WARN] ${r.item} — ${r.detail}`);
    if (!JSON_ONLY) console.log(`\n产物：${join(OUT, 'report.md')} / ${join(OUT, 'report.json')}`);
  }
  const tag = { FAIL: '[FAIL]', WARN: '[WARN]', OK: '[OK]' }[verdict];
  console.log(`${tag} ${base.origin} | FAIL ${fails.length} | WARN ${warns.length} | INFO ${infos.length}`);
  process.exit(fails.length ? 1 : 0);
})();
