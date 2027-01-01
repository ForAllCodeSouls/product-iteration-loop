#!/usr/bin/env node
/**
 * 版本新鲜度检查（零依赖，Node >= 21）
 *
 * 用法：
 *   node scripts/check-update.mjs [选项]
 * 选项：
 *   --repo <owner/name>  上游仓库，默认 ForAllCodeSouls/product-iteration-loop
 *   --force              忽略本地缓存，强制联网
 *   --timeout <ms>       单源超时，默认 4000
 *   --json               输出结构化 JSON（便于其它脚本消费）
 *   --quiet              只在「有新版本」时输出
 *   --strict             有新版时退出码 10，其余 0
 *
 * 设计约定：
 *   0. 判不出时用 git ls-remote 取远端 HEAD sha（不走 CDN、不占配额）做交叉印证。
 *   1. 先试 GitHub（api → raw 两个源），失败不重试、不刷屏、不阻塞，直接 UNKNOWN。
 *      api 实时可信；raw 有 CDN 缓存，只作兜底且必须带 cache-buster。
 *   2. 结果缓存 24h 到 `_state/update-check.json`，避免每轮迭代都联网。
 *   3. 退出码恒为 0（除 --strict 且有新版），网络问题绝不影响门禁。
 *
 * 状态值：NEWER（远端更新）/ UP_TO_DATE / LOCAL_AHEAD（本地超前，开发中）/ UNKNOWN（不可达）
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(HERE);
const SKILL = join(ROOT, 'SKILL.md');
const STATE_DIR = join(ROOT, '_state');
const CACHE = join(STATE_DIR, 'update-check.json');
const TTL_MS = 24 * 60 * 60 * 1000;

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const flag = (k) => argv.includes('--' + k);
const repo = opt('repo', 'ForAllCodeSouls/product-iteration-loop');
const timeout = Number(opt('timeout', 4000));
const asJson = flag('json');
const quiet = flag('quiet');

const VRE = /当前版本[：:]\s*(\d+\.\d+\.\d+)/;
const readVersion = (text) => { const m = text.match(VRE); return m ? m[1] : null; };
const cmp = (a, b) => {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  return 0;
};

if (!existsSync(SKILL)) {
  console.error('[CHECK] 找不到 SKILL.md，跳过版本检查');
  process.exit(0);
}
const local = readVersion(readFileSync(SKILL, 'utf8'));
if (!local) {
  console.error('[CHECK] SKILL.md 里没有「当前版本：x.y.z」，跳过');
  process.exit(0);
}

// ---------- 缓存 ----------
function loadCache() {
  try {
    const c = JSON.parse(readFileSync(CACHE, 'utf8'));
    // 缓存必须跟「当前本地版本」绑在一起：发版后本地变成 1.31.33，而缓存里仍是发版前那次的结果
    // （remote 1.31.20 + local 1.31.32），直接复用就会报「本地比远端新，有未发布改动」——
    // 明明刚推上去。版本一变就作废缓存，重新联网一次。
    if (c && c.local === local && c.latest && c.checkedAt && Date.now() - Date.parse(c.checkedAt) < TTL_MS) return c;
  } catch { /* 无缓存或损坏，忽略 */ }
  return null;
}
function saveCache(o) {
  try { mkdirSync(STATE_DIR, { recursive: true }); writeFileSync(CACHE, JSON.stringify(o, null, 2)); } catch { /* 只读目录不致命 */ }
}

async function fetchText(url) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeout);
  try {
    const res = await fetch(url, {
      signal: ac.signal,
      headers: { 'User-Agent': 'product-iteration-loop/check-update', Accept: 'text/plain, application/vnd.github+json' },
      redirect: 'follow',
    });
    if (!res.ok) return null;
    return await res.text();
  } catch { return null; } finally { clearTimeout(timer); }
}

// git ls-remote：拿远端真实 HEAD sha。不走 CDN、不需要 token、不占 api 配额，
// 用来在「raw 兜底读到旧版」时判断到底是缓存滞后还是真有未发布改动。
function remoteHeadSha() {
  try {
    const r = spawnSync('git', ['ls-remote', '--heads', `https://github.com/${repo}`, 'refs/heads/main'], { encoding: 'utf8', timeout });
    if (r.status !== 0 || !r.stdout) return null;
    const m = r.stdout.trim().match(/^([0-9a-f]{40})\s+refs\/heads\/main$/m);
    return m ? m[1] : null;
  } catch { return null; }
}
// 自测：验证 git ls-remote 这条路真的能拿到 40 位 sha（CI 里跑，防止改动只过 node --check 没跑过）
if (flag('selftest')) {
  const sha = remoteHeadSha();
  if (sha && /^[0-9a-f]{40}$/.test(sha)) {
    console.log(`[SELFTEST] git ls-remote OK: ${sha.slice(0, 7)}`);
    process.exit(0);
  }
  console.log('[SELFTEST] FAIL: git ls-remote 拿不到远端 HEAD（检查 git 是否可用、网络是否通）');
  process.exit(1);
}
async function fetchRemote() {
  // 源 1：api contents —— 实时、无 CDN 缓存，是唯一可信的「远端最新」来源。
  // 匿名限速 60 次/小时，配合 24h 本地缓存一天最多 1 次，远够用。
  const json = await fetchText(`https://api.github.com/repos/${repo}/contents/SKILL.md?ref=main`);
  if (json) {
    try {
      const j = JSON.parse(json);
      if (j && j.content) {
        const v = readVersion(Buffer.from(j.content, 'base64').toString('utf8'));
        if (v) return { version: v, source: 'api' };
      }
    } catch { /* 非 JSON 视为失败 */ }
  }
  // 源 2：raw 直出兜底（api 被限速/不可达时）。raw CDN 有分钟级缓存，
  // 必须带 cache-buster，否则刚发布完还会读到旧版，把「本地超前」误报出来。
  const raw = await fetchText(`https://raw.githubusercontent.com/${repo}/main/SKILL.md?cb=${Date.now()}`);
  if (raw) { const v = readVersion(raw); if (v) return { version: v, source: 'raw' }; }
  return null;
}

const cached = flag('force') ? null : loadCache();
let remote = null, fromCache = false;
if (cached) { remote = { version: cached.latest, source: cached.source || 'cache' }; fromCache = true; }
else remote = await fetchRemote();

let status, latest = null;
if (remote) {
  latest = remote.version;
  const d = cmp(latest, local);
  // 走 raw 兜底说明 api 已被限速/不可达；raw 有分钟级 CDN 缓存，读到旧版是常态，
  // 不能直接判成「本地超前」，否则刚发布完就会被误报有未发布改动。
  status = d > 0 ? 'NEWER' : d === 0 ? 'UP_TO_DATE' : (remote.source === 'raw' ? 'LOCAL_AHEAD_RAW' : 'LOCAL_AHEAD');
  if (!fromCache) saveCache({ checkedAt: new Date().toISOString(), latest, source: remote.source, local });
} else {
  status = 'UNKNOWN';
}

// 本机各副本的版本（离线、不联网）：只看「版本号是否一致」不够，还得看清是**哪一份**落后。
// 上一轮靠 healthcheck 第七步按内容比才发现副本落后，但只报「N 个文件不同」，
// 看不出「副本整份还停在哪个版本」。这里直接把四行版本摆出来，一眼就知道该装哪份。
function readVerAt(dir) {
  try {
    const p = join(dir, 'SKILL.md');
    if (!existsSync(p)) return null;
    return readVersion(readFileSync(p, 'utf8'));
  } catch { return null; }
}
function localCopies() {
  const out = [];
  const push = (label, dir) => {
    let real;
    try { real = existsSync(dir) ? realpathSync(dir) : null; } catch { real = null; }
    if (!real) return;
    if (out.some((o) => o.real === real)) return; // 软链指向同一目录，别报两份
    out.push({ label, path: dir, real, version: readVerAt(dir) });
  };
  const rel = join('.doubao', 'agent_mode', 'workspace', '.user_skills', 'product-iteration-loop');
  if (process.env.LOCALAPPDATA) push('LOCALAPPDATA', join(process.env.LOCALAPPDATA, 'Doubao', 'User Data', 'Default', rel));
  if (process.env.USERPROFILE) push('USERPROFILE', join(process.env.USERPROFILE, 'Doubao', 'User Data', 'Default', rel));
  if (process.env.HOME) push('HOME', join(process.env.HOME, rel));
  push('本仓库', ROOT);
  return out.map(({ label, version }) => ({ label, version }));
}

// 两侧版本对照（离线）：versions.json 里 local 记本机、vm 记云主机。以前 vm 那一半
// 只有审计会「另一侧没同步就 WARN」，平时没人看，两边差一个版本要等装错才发现。
function crossSide() {
  try {
    const j = JSON.parse(readFileSync(join(ROOT, 'versions.json'), 'utf8'));
    return { local: j.local || '', vm: j.vm || '' };
  } catch { return null; }
}

const copies = localCopies();
const sides = crossSide();
const result = { local, latest, status, source: remote ? remote.source : null, cached: fromCache, repo, copies, sides, at: new Date().toISOString() };

if (asJson) {
  console.log(JSON.stringify(result, null, 2));
} else if (!(quiet && status !== 'NEWER')) {
  const head = `[CHECK] local v${local} | remote ${latest ? 'v' + latest : 'n/a'}${fromCache ? '（缓存）' : ''} | ${status}`;
  console.log(head);
  if (copies.length > 1) {
    const w = Math.max(...copies.map((c) => c.label.length));
    const rows = copies.map((c) => `  ${c.label.padEnd(w)}  ${c.version ? 'v' + c.version : '（缺）'}`);
    console.log('[CHECK] 版本对照（本机各副本，离线读）：');
    for (const r of rows) console.log(r);
    const stale = copies.filter((c) => c.version && c.version !== local);
    if (stale.length) console.log('[NEXT]  落后于本仓库：' + stale.map((c) => `${c.label} v${c.version}`).join('、') + ' —— 用 install.ps1 装一次，或同步该副本');
  }
  // 两侧（本机 / 云主机）登记版本不一致时点出来，省掉装完才发现「一侧还是旧版」
  if (sides && sides.local && sides.vm && sides.local !== sides.vm) {
    console.log(`[SIDES] 两侧版本不一致：本机登记 v${sides.local}，云主机登记 v${sides.vm} —— 同步落后那一侧再发布`);
  }
  if (status === 'NEWER') {
    console.log(`[NEXT]  远端有 v${latest}，更新：powershell -ExecutionPolicy Bypass -File .\\update.ps1（仅安装用 install.ps1）`);
  } else if (status === 'UNKNOWN') {
    console.log('[NEXT]  GitHub 不可达，本次跳过；不影响任何门禁，下轮或 24h 后自动重试');
  } else if (status === 'LOCAL_AHEAD_RAW') {
    const sha = remoteHeadSha();
    console.log('[NEXT]  raw 兜底读到旧版（该节点 CDN 缓存滞后），不等于真有未发布改动');
    if (sha) console.log(`[NEXT]  远端 HEAD ${sha.slice(0, 7)}（git ls-remote，不走 CDN）：与你 push 后打印的 sha 比对，一致即已发布`);
    else console.log('[NEXT]  取不到远端 sha：等 1-2 分钟用 --force 再跑，仍是旧版才算「有未发布改动」');
  } else if (status === 'LOCAL_AHEAD') {
    console.log('[NEXT]  本地比远端新，说明有未发布改动，发布前先确认 CHANGELOG');
  }
}

process.exit(flag('strict') && status === 'NEWER' ? 10 : 0);
