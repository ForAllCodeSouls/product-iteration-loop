// 夹具用极简静态服务器
// 用法：node scripts/vp-fixtures/serve.mjs <dir> [port] [--safe]
//   默认「不安全模式」：开目录列表、不设安全头、暴露 X-Powered-By、错误页回显绝对路径
//   --safe：关目录列表、全量安全头、统一 404 页、不泄露内部路径
import { createServer } from 'node:http';
import { readFile, readdir, stat } from 'node:fs/promises';
import { join, normalize, extname } from 'node:path';

const argv = process.argv.slice(2);
const SAFE = argv.includes('--safe');
const SPA = argv.includes('--spa');   // 任意未知路径返回 index.html（模拟 SPA 兜底）
const rest = argv.filter((a) => !a.startsWith('--'));
const dir = rest[0] || 'scripts/vp-fixtures/insecure-site';
const port = Number(rest[1] || 8788);
const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.map': 'application/json', '.js': 'text/javascript', '.txt': 'text/plain; charset=utf-8' };

const SAFE_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; object-src 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

const SECRET_EXT = /\.(env|bak|sql|zip|tar\.gz|map|log)$/i;

createServer(async (req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  const rel = normalize(url).replace(/^(\.\.[/\\])+/, '');
  const full = join(dir, rel);
  if (SAFE) for (const [k, v] of Object.entries(SAFE_HEADERS)) res.setHeader(k, v);

  const notFound = () => {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(SAFE ? '<html><head><title>出错了</title></head><body><h1>页面不存在</h1></body></html>'
      : `<html><body><h1>Not Found</h1><pre>ENOENT: no such file ${join(process.cwd(), full)}</pre></body></html>`);
  };

  try {
    if (SAFE && (SECRET_EXT.test(rel) || rel.includes('/.'))) return notFound();
    const st = await stat(full);
    if (st.isDirectory()) {
      // 有 index.html 就先按首页返回（真实静态服务器行为）
      try {
        const idx = await readFile(join(full, 'index.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(idx);
        return;
      } catch { /* 没有首页再走目录逻辑 */ }
      if (SAFE) return notFound();                       // 关目录列表
      const items = await readdir(full);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<html><head><title>Index of ${url}</title></head><body><h1>Index of ${url}</h1><ul>${
        items.map((n) => `<li><a href="${url}${url.endsWith('/') ? '' : '/'}${n}">${n}</a></li>`).join('')
      }</ul></body></html>`);
      return;
    }
    const body = await readFile(full);
    res.writeHead(200, { 'Content-Type': TYPES[extname(full)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    if (SPA) {
      try {
        const idx = await readFile(join(dir, 'index.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(idx);
        return;
      } catch { /* fallthrough */ }
    }
    notFound();
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`[fixture] http://127.0.0.1:${port}  root=${dir}  mode=${SAFE ? 'safe' : 'insecure'}`);
});
