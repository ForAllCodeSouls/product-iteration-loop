#!/usr/bin/env node
// 内容漂移核对：本机/云主机两份副本与 GitHub 权威源逐文件比字节。
// 起因：check-update.mjs 只比版本号。正文改了一侧、另一侧没同步，版本号照样一致，
// 于是「两份一模一样」只是假象——改完技能在云主机跑出旧结论，或是云主机手改过没回流。
// 做法：拉 main 的 tar.gz，在内存里解析，跟本地目录逐文件比 sha256（文本按 LF 归一，避免 CRLF 噪音）。
// 用法：node scripts/check-drift.mjs [--ref main] [--json]
// 退出码：0 一致（或联网失败跳过）；1 有漂移；2 路径不合预期
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import https from 'node:https';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const argv = process.argv.slice(2);
const ref = (argv.includes('--ref') ? argv[argv.indexOf('--ref') + 1] : '') || 'main';
const asJson = argv.includes('--json');
const OWNER = 'ForAllCodeSouls';
const REPO = 'product-iteration-loop';
const SKIP_DIR = new Set(['.git', '_state', '_archive', 'node_modules', 'sec-report']);
// sec-report 是云主机上本地生成的安全审计产物目录（不进仓库），同 _state/_archive 归「本机状态」
// versions.json 故意不参与比对：它是每台机器的本地状态（vm 字段各端不同），版本一致性归 check-update 管
const SKIP_FILE = new Set(['versions.json']);
const TEXT = /\.(md|mjs|ps1|sh|json|css|txt|yml)$/i;

if (path.basename(root) !== REPO) {
  console.error(`[FAIL] 目录名不是 ${REPO}，拒绝比较：${root}`);
  process.exit(2);
}

const norm = (buf, name) => (TEXT.test(name) ? Buffer.from(buf.toString('utf8').replace(/\r\n/g, '\n'), 'utf8') : buf);
const sha = (buf, name) => crypto.createHash('sha256').update(norm(buf, name)).digest('hex');

function localFiles() {
  const out = new Map();
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIR.has(e.name)) continue;
      const abs = path.join(dir, e.name);
      const rel = path.relative(root, abs).split(path.sep).join('/');
      if (e.isDirectory()) walk(abs);
      else if (e.isFile() && !SKIP_FILE.has(rel)) out.set(rel, sha(fs.readFileSync(abs), rel));
    }
  };
  walk(root);
  return out;
}

function get(url, depth = 0) {
  return new Promise((resolve, reject) => {
    if (depth > 5) return reject(new Error('重定向过多'));
    const req = https.get(url, { headers: { 'User-Agent': 'pil-drift' }, timeout: 20000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolve(get(res.headers.location, depth + 1));
      }
      if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode));
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('超时')));
    req.on('error', reject);
  });
}

// 极简 tar 解析：够用就行，不引第三方依赖
function untar(buf) {
  const out = new Map();
  let off = 0;
  while (off + 512 <= buf.length) {
    const header = buf.subarray(off, off + 512);
    if (header.every((b) => b === 0)) break;
    let name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    if (prefix) name = prefix + '/' + name;
    const size = parseInt(header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim(), 8) || 0;
    const type = header.subarray(156, 157).toString('ascii');
    const body = buf.subarray(off + 512, off + 512 + size);
    if (type === '0' || type === '') {
      // 去掉 "<repo>-<ref>/" 前缀
      const rel = name.split('/').slice(1).join('/');
      if (rel && !SKIP_DIR.has(rel.split('/')[0]) && !SKIP_FILE.has(rel)) out.set(rel, sha(body, rel));
    }
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

const local = localFiles();
let remote;
try {
  remote = untar(zlib.gunzipSync(await get(`https://codeload.github.com/${OWNER}/${REPO}/tar.gz/${ref}`)));
} catch (e) {
  if (asJson) console.log(JSON.stringify({ skipped: true, reason: String(e.message) }));
  else console.log(`[SKIP] 拉不到 GitHub 上的 ${ref}（${e.message}）——离线或限流，跳过内容核对，不影响其它门禁`);
  process.exit(0);
}

const onlyLocal = [...local.keys()].filter((k) => !remote.has(k));
const onlyRemote = [...remote.keys()].filter((k) => !local.has(k));
const differ = [...local.keys()].filter((k) => remote.has(k) && local.get(k) !== remote.get(k));

if (asJson) {
  console.log(JSON.stringify({ ref, differ, onlyLocal, onlyRemote, total: remote.size }, null, 2));
} else {
  console.log(`[CHECK] 与 GitHub ${ref} 逐文件比对：远端 ${remote.size} 个，本地 ${local.size} 个`);
  for (const k of differ) console.log(`  [DIFF] ${k}`);
  for (const k of onlyLocal) console.log(`  [LOCAL-ONLY] ${k}（远端没有，可能没推）`);
  for (const k of onlyRemote) console.log(`  [REMOTE-ONLY] ${k}（本地少了，可能没同步）`);
  if (!differ.length && !onlyLocal.length && !onlyRemote.length) console.log('[OK] 内容完全一致');
}
process.exit(differ.length || onlyLocal.length || onlyRemote.length ? 1 : 0);
