#!/usr/bin/env node
// 门禁自检：确认 audit-skill 真的会拦错，而不是「看起来在检查」。
// 做法是把本技能复制到临时目录，逐个造已知错误，断言审计非零退出；最后跑一次干净副本当对照。
// 每个用例都从干净副本重新开始，用例之间不会互相污染。
// 用法：node scripts/gate-selftest.mjs        （CI 与发布前跑一次，约 12 秒）
// 退出码：0 所有造错都被拦住；1 有门禁漏判；2 环境问题（找不到 bash/powershell）
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const isWin = process.platform === 'win32';
const TMP_NAME = 'pil-gate-selftest';
let tmp = path.join(os.tmpdir(), TMP_NAME);

if (path.basename(tmp) !== TMP_NAME || !path.resolve(tmp).startsWith(path.resolve(os.tmpdir()))) {
  console.error('[FAIL] 临时目录路径不合预期，拒绝继续：' + tmp);
  process.exit(2);
}

function dropTmp() {
  // Windows 上杀毒/索引器偶尔占用刚写完的文件，unlink 会 EBUSY/EPIPE，带重试再删。
  // 仍然删不掉就别跟它较劲：这一轮换一个新目录继续跑（旧目录留给系统清理），
  // 免得一个陈年锁死目录把整道门禁卡成永远跑不了。
  try {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  } catch (e) {
    if (!['EBUSY', 'EPERM', 'ENOTEMPTY'].includes(e.code)) throw e;
    console.log(`[WARN] 旧临时目录删不掉（${e.code}），换一个新目录继续：${tmp}`);
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), TMP_NAME + 'r-'));
  }
}

function copyTree() {
  const opts = {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(root, src).split(path.sep)[0];
      return rel !== '.git' && rel !== '_state' && rel !== 'node_modules';
    },
  };
  for (let i = 0; i < 3; i++) {
    try {
      dropTmp();
      fs.cpSync(root, tmp, opts);
      return;
    } catch (e) {
      if (i === 2 || !['EBUSY', 'EPIPE', 'EPERM', 'ENOTEMPTY'].includes(e.code)) throw e;
    }
  }
}

// 解释器不能假设在 PATH 上：受限沙箱里 `powershell` 名字解析不到，但 exe 就在 System32。
// 顺序：环境变量显式指定 → PATH 上的 powershell → System32 完整路径 → pwsh。
function psExe() {
  if (process.env.PIL_POWERSHELL) return process.env.PIL_POWERSHELL;
  if (process.platform !== 'win32') return 'pwsh';
  const full = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  try { if (spawnSync('powershell', ['-NoProfile', '-Command', 'exit 0']).status === 0) return 'powershell'; } catch {}
  try { if (spawnSync(full, ['-NoProfile', '-Command', 'exit 0']).status === 0) return full; } catch {}
  return 'pwsh';
}

function runAudit() {
  // PIL_AUDIT_IMPL 可强制指定用哪一侧审计：CI 里对 .sh 与 .ps1 各跑一整套用例，
  // 这样「同一份错两侧结论是否相同」不用另造一套夹具，20 条用例的覆盖面直接翻倍。
  const impl = process.env.PIL_AUDIT_IMPL || (isWin ? 'ps1' : 'sh');
  const r = impl === 'ps1'
    ? spawnSync(psExe(), ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(tmp, 'scripts', 'audit-skill.ps1'), '-Quick'], { cwd: tmp, encoding: 'utf8' })
    : spawnSync('bash', [path.join(tmp, 'scripts', 'audit-skill.sh'), '--quick'], { cwd: tmp, encoding: 'utf8' });
  if (r.error) return { code: 2, out: String(r.error.message) };
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

function runCoverage() {
  // 守护脚本是纯 node、不依赖平台，Windows 与 Linux 走同一条命令
  const r = spawnSync(process.execPath, [path.join(tmp, 'scripts', 'gate-coverage.mjs')], { cwd: tmp, encoding: 'utf8' });
  if (r.error) return { code: 2, out: String(r.error.message) };
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

function runHealthcheck() {
  // --no-selftest：体检单里自带一次门禁自检，这里再跑就递归了
  const r = spawnSync(process.execPath, [path.join(tmp, 'scripts', 'healthcheck.mjs'), '--quick', '--no-selftest'], { cwd: tmp, encoding: 'utf8' });
  if (r.error) return { code: 2, out: String(r.error.message) };
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

// 造错必须真的改到文件：锚点一旦失效（要替换的字符串不存在），mutate 会静默什么都不做，
// 审计当然通过，用例就被记成「漏判」——再往下有人会去改审计来「修好」它。这里用整棵树的哈希兜住。
function hashTree(dir) {
  const h = crypto.createHash('sha256');
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const abs = path.join(d, e.name);
      if (e.isDirectory()) walk(abs);
      else h.update(path.relative(dir, abs)).update(fs.readFileSync(abs));
    }
  };
  walk(dir);
  return h.digest('hex');
}

const cases = [];
function addCase(name, mutate, expectFail, target) {
  cases.push({ name, mutate, expectFail, target: target || 'audit' });
}

addCase('干净副本应当通过', () => {}, false);
addCase('versions.json 与正文版本不一致', () => {
  fs.writeFileSync(path.join(tmp, 'versions.json'), '{"local":"9.9.9","vm":"9.9.9","updated":"2000-01-01"}\n');
}, true);
addCase('CHANGELOG 顶段版本不对', () => {
  const p = path.join(tmp, 'CHANGELOG.md');
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/(^##\s*)([\d.]+)(\s*[—–-])/m, '$19.9.9$3'));
}, true);
// versions-date：updated 与 CHANGELOG 顶段那一天必须一致。改了版本忘了改日期时，两侧时间轴就错位，
// 而版本号三条校验全都还是绿的——这类「日期悄悄过期」只有单独一条校验拦得住。
addCase('versions.json 的 updated 日期与 CHANGELOG 顶段不一致', () => {
  const p = path.join(tmp, 'versions.json');
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/("updated"\s*:\s*)"[^"]*"/, '$1"2020-01-01"'));
}, true);
// health-record：体检记录停在旧版本。这一条背后是真事——改完版本号忘了重跑体检单，
// 以前只能靠记性；现在审计会直接点名「体检记录停在 vX」。
addCase('体检记录停在旧版本', () => {
  fs.mkdirSync(path.join(tmp, '_state'), { recursive: true });
  fs.writeFileSync(path.join(tmp, '_state', 'health.json'), '{"version":"0.0.1","passed":true}\n');
}, true);
// doc-flags：正文写了个脚本里根本没有的参数。照抄命令直接失败，而结构类校验一条都不会报。
addCase('正文里写了脚本没有的命令行参数', () => {
  const p = path.join(tmp, 'SKILL.md');
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/node scripts\/check-drift\.mjs(\s|$)/m, 'node scripts/check-drift.mjs --fake-flag '));
}, true);
addCase('hub 里直接写经验条目', () => {
  fs.appendFileSync(path.join(tmp, 'references', 'lessons-learned.md'), '\n## 99. 造错用的条目\n');
}, true);
addCase('hub 撑过 8000 字符', () => {
  fs.appendFileSync(path.join(tmp, 'references', 'lessons-learned.md'), '\n' + '填充'.repeat(3000) + '\n');
}, true);
addCase('references 未在分工表登记', () => {
  fs.writeFileSync(path.join(tmp, 'references', 'gate-selftest-tmp.md'), '# 造错用的未登记文件\n');
}, true);
// 比「多出一个文件」更常见的错是「正文里名字拼错一位」：悬空引用与未登记同时命中，两种都得拦
addCase('正文里 references 名字拼错（悬空引用）', () => {
  const p = path.join(tmp, 'SKILL.md');
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('references/gate-chain.md', 'references/gate-chainx.md'));
}, true);
// 纪律表引用了不存在的校验 id：加门忘了登记、删校验忘了删行，都要拦
addCase('纪律表引用了不存在的校验 id', () => {
  const p = path.join(tmp, 'references', 'rule-coverage.md');
  fs.appendFileSync(p, '\n| 造错用的规矩 | `check:no-such-id` | x |\n');
}, true);
addCase('必检脚本缺失', () => {
  fs.rmSync(path.join(tmp, 'scripts', 'contrast.mjs'), { force: true });
}, true);
addCase('根目录多出来路不明的文件', () => {
  fs.writeFileSync(path.join(tmp, 'stray-copy.md'), '# 复制时掉到根目录的副本\n');
}, true);
// —— 守护脚本自己的用例：以前整套自检只验审计，gate-coverage 被改坏、清单解析失效照样打印通过
addCase('只从 .sh 删一条校验（两份清单不一致）', () => {
  const p = path.join(tmp, 'scripts', 'audit-skill.sh');
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(' stray-root', ''));
}, true, 'coverage');
addCase('两份脚本都删一条校验，登记表没改', () => {
  const sh = path.join(tmp, 'scripts', 'audit-skill.sh');
  fs.writeFileSync(sh, fs.readFileSync(sh, 'utf8').replace(' stray-root', ''));
  const ps = path.join(tmp, 'scripts', 'audit-skill.ps1');
  fs.writeFileSync(ps, fs.readFileSync(ps, 'utf8').replace("'stray-root', ", ''), 'utf8');
}, true, 'coverage');
addCase('SKILL.md 涨过字符预算', () => {
  // 按当前长度算差值，不写死填充量：正文瘦身后固定填充会涨不到 40000，用例就假通过
  const p = path.join(tmp, 'SKILL.md');
  const cur = fs.readFileSync(p, 'utf8').length;
  const over = Math.max(200, 40001 - cur);
  fs.appendFileSync(p, '\n' + '超'.repeat(over) + '\n');
}, true);
// —— 体检单自己的用例：以前体检单即使把失败的审计当通过汇总，也没人发现
addCase('体检单遇审计失败须报失败', () => {
  fs.writeFileSync(path.join(tmp, 'versions.json'), '{"local":"9.9.9","vm":"9.9.9","updated":"2000-01-01"}\n');
}, true, 'healthcheck');
addCase('体检单遇守护失败须报失败', () => {
  const sh = path.join(tmp, 'scripts', 'audit-skill.sh');
  fs.writeFileSync(sh, fs.readFileSync(sh, 'utf8').replace(' stray-root', ''));
}, true, 'healthcheck');

// 编码守护自己的用例：含中文的 .ps1 丢了 BOM。这一条背后是真事故——helper 脚本没 BOM，
// PowerShell 5.1 按 GBK 读中文变乱码再写回，整份审计脚本语法崩；本机跑不出来，只能靠静态体检。
addCase('含中文的 .ps1 丢了 BOM', () => {
  const p = path.join(tmp, 'scripts', 'audit-skill.ps1');
  const buf = fs.readFileSync(p);
  if (!(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf)) throw new Error('原文件本来就没有 BOM，用例前提不成立');
  fs.writeFileSync(p, buf.subarray(3));
}, true, 'coverage');
// 注释吞命令：把 export 拼到 NEED_SCRIPTS 那一行的行尾注释后面，shell 会当注释丢掉，
// 脚本照常跑通、只是那句命令从没执行——本轮真踩到，Linux 上「缺脚本」校验因此静默失效。
addCase('sh 里命令被写进注释', () => {
  const p = path.join(tmp, 'scripts', 'audit-skill.sh');
  const src = fs.readFileSync(p, 'utf8');
  const glued = src.replace(/^(export PIL_NEED_SCRIPTS="\$NEED_SCRIPTS"\n)/m, '') + '';
  const withComment = glued.replace(/^(NEED_SCRIPTS='[^']*')$/m, "$1  # 清单 export PIL_NEED_SCRIPTS=\"$NEED_SCRIPTS\"");
  if (withComment === glued) throw new Error('造错锚点失效：没找到 NEED_SCRIPTS 行');
  fs.writeFileSync(p, withComment);
}, true, 'coverage');
// 登记反向核对：往 scripts/ 里塞一个文件却不改 file-map.md，守护必须报出来。
// 这条以前没人管——「加了文件没登记」是纯手工维护里最容易漏的一步。
addCase('多了一个没登记的脚本', () => {
  fs.writeFileSync(path.join(tmp, 'scripts', 'orphan-tool.mjs'), '// 故意多出来的文件\n');
}, true, 'coverage');
// 脚本进了 file-map 却没进必检清单：file-map 登记（第 1 条）+ 清单存在性都过，守护仍必须报——
// 因为漏掉必检清单的脚本，install 的 pre-flight 不要求它、审计也不核它在不在，缺文件要等调用时才发现。
addCase('脚本没进必检清单', () => {
  fs.writeFileSync(path.join(tmp, 'scripts', 'ghost-tool.mjs'), '// 登记了但没进必检清单\n');
  const p = path.join(tmp, 'references', 'file-map.md');
  const src = fs.readFileSync(p, 'utf8');
  fs.writeFileSync(p, src + '\n| `scripts/ghost-tool.mjs` | 造错用 | 造错用 |\n');
}, true, 'coverage');
// 触发评测集被删到只剩两条：description 的验收就没了依据，守护必须报。
addCase('触发评测集缩水', () => {
  const p = path.join(tmp, 'references', 'trigger-eval.md');
  const src = fs.readFileSync(p, 'utf8');
  const cut = src.indexOf('## 不触发类');
  if (cut < 0) throw new Error('造错锚点失效：trigger-eval 里没有「不触发类」段');
  fs.writeFileSync(p, src.slice(0, src.indexOf('3. ') > 0 ? src.indexOf('3. ') : cut) + '\n' + src.slice(cut));
}, true, 'coverage');
// 描述越写越长：它每个会话都常驻系统提示词，只增不减会变噪声，守护必须报。
addCase('description 超过长度上限', () => {
  const p = path.join(tmp, 'SKILL.md');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.replace(/^description: /m, 'description: ' + 'x'.repeat(220));
  if (after === src) throw new Error('造错锚点失效：SKILL.md 顶部没有 description 行');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// 词表留着已删的旧词：下一个维护者会以为它还在生效，守护必须报。
addCase('触发词表与 description 脱节', () => {
  const p = path.join(tmp, 'references', 'trigger-eval.md');
  const src = fs.readFileSync(p, 'utf8');
  const anchor = '| 10 | `视口` | 1.31.40 |';
  if (!src.includes(anchor)) throw new Error('造错锚点失效：词表里没有视口那一行');
  fs.writeFileSync(p, src.replace(anchor, anchor + '\n| 10 | `这个词描述里没有` | 1.31.40 |'));
}, true, 'coverage');
// 场景索引漏了一行：把某个 references 从 scene-index.md 里抹掉，守护必须报「永远没人会读到」。
addCase('场景索引漏了一个文件', () => {
  const p = path.join(tmp, 'references', 'scene-index.md');
  const src = fs.readFileSync(p, 'utf8');
  // 抹掉这个文件的**全部**出现（正文表 + 下沉附录都可能提到它），只抹一行会漏
  const after = src.split('\n').filter((l) => !l.includes('security-checklist.md')).join('\n');
  if (after === src) throw new Error('造错锚点失效：scene-index 里没找到 security-checklist.md');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// 悬空指路：把某个 references 文件改名，指着它的那条「细则见 xxx.md」就成了死链，必须报。
addCase('references 之间的指路指向不存在的文件', () => {
  const p = path.join(tmp, 'references', 'perf-security-playbook.md');
  const src = fs.readFileSync(p, 'utf8');
  const after = src + '\n\n> 细则见 `references/not-exist-playbook.md`。\n';
  fs.writeFileSync(p, after);
}, true, 'coverage');
// 经验条目缺状态：删掉某条末尾的「状态：」，机器看来与完整条目没区别，检索到就照着半句做。
addCase('经验条目缺状态字段', () => {
  const p = path.join(tmp, 'references', 'lessons-gates-ui.md');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').filter((l) => !l.startsWith('- 状态：')).join('\n') + '\n';
  if (after === src) throw new Error('造错锚点失效：lessons-gates-ui 里没有状态行');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// 数字规矩打架：把 .sh 里的 margin-warn 改成别的数，守护必须报「三处不一致」。
addCase('同一数字规矩在不同脚本里不一致', () => {
  const p = path.join(tmp, 'scripts', 'audit-skill.sh');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.replace('margin-warn=4000', 'margin-warn=3000');
  if (after === src) throw new Error('造错锚点失效：sh 里没有 margin-warn=4000 标记');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// README 写死版本号：对外文档钉死 vX.Y.Z 后必然被忘改，守护必须报出来。
addCase('README 里写死了版本号', () => {
  const p = path.join(tmp, 'README.md');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.replace(/^(# product-iteration-loop\n)/m, '$1\n> v1.0.0 旧版本\n');
  if (after === src) throw new Error('造错锚点失效：README 标题行没匹配');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// 安装脚本安全网被拆：把 install.ps1 的回滚段删掉，守护必须报「半装比装失败更坑」。
addCase('install.ps1 的回滚安全网被删', () => {
  const p = path.join(tmp, 'install.ps1');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').filter((l) => !/rollback snapshot|CreateFromDirectory|ExtractToDirectory/.test(l)).join('\n');
  if (after === src) throw new Error('造错锚点失效：install.ps1 里没有回滚相关行');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// update.ps1 的 CI 守门被拆：删掉「失败中止安装」那行，守护必须报出来。
addCase('update.ps1 不再等 CI 就安装', () => {
  const p = path.join(tmp, 'update.ps1');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').filter((l) => !l.includes('install aborted (local skill left untouched)')).join('\n');
  if (after === src) throw new Error('造错锚点失效：update.ps1 里没找到中止安装那行');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// update.ps1 的「推送必须落地」被拆：删掉核对那行，守护必须报出来。
// 这一条对应 1.31.32 的真事故：github 不可达、push 失败，脚本照样等 CI 到超时。
addCase('update.ps1 不再核对推送是否落地', () => {
  const p = path.join(tmp, 'update.ps1');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').filter((l) => !l.includes('push did not land')).join('\n');
  if (after === src) throw new Error('造错锚点失效：update.ps1 里没找到「push did not land」');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// install.ps1 的 _archive 清理被拆：删掉调用，守护必须报出来（否则快照只增不减，迟早吃满磁盘）。
addCase('install.ps1 不再清理 _archive', () => {
  const p = path.join(tmp, 'install.ps1');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').filter((l) => !l.includes('Invoke-Prune $arch')).join('\n');
  if (after === src) throw new Error('造错锚点失效：install.ps1 里没找到打快照前的清理调用');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// update.ps1 把「网络不可达」与「推送未落地」合成一句报错（自相矛盾的 sha 对照）必须被拦。
addCase('update.ps1 把网络故障与未落地混为一谈', () => {
  const p = path.join(tmp, 'update.ps1');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').filter((l) => !l.includes('cannot reach the remote')).join('\n');
  if (after === src) throw new Error('造错锚点失效：update.ps1 里没找到网络不可达那条分支');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// update.ps1 的推送失败提示被删（又变成只说失败、让人以为远端没收到）必须被拦。
addCase('update.ps1 推送失败不再提示可能已落地', () => {
  const p = path.join(tmp, 'update.ps1');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').filter((l) => !l.includes('MAY already have it')).join('\n');
  if (after === src) throw new Error('造错锚点失效：update.ps1 里没找到已落地提示');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// CHANGELOG 的版本标题被压进上一段同一行（打补丁漏换行）必须被拦：肉眼还看得见分级，脚本却再也不能按行首切段。
addCase('CHANGELOG 版本标题和正文粘成一行', () => {
  const p = path.join(tmp, 'CHANGELOG.md');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.replace(/\n\n## (\d+\.\d+\.\d+)/, '## $1');
  if (after === src) throw new Error('造错锚点失效：CHANGELOG 里没有「空行 + 版本标题」可压');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// update.ps1 推送前不再探远端（断网时又会闷头重试一整轮）必须被拦。
addCase('update.ps1 推送前不再探远端可达', () => {
  const p = path.join(tmp, 'update.ps1');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').filter((l) => !l.includes('ls-remote origin')).join('\n');
  if (after === src) throw new Error('造错锚点失效：update.ps1 里没找到 ls-remote 预检');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// 发布脚本被混进 CRLF（每次 diff 整文件重写、看不出真改动）必须被拦。
addCase('update.ps1 混进 CRLF 行尾', () => {
  const p = path.join(tmp, 'update.ps1');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.replace(/\n/g, '\r\n');
  if (after === src) throw new Error('造错锚点失效：update.ps1 没有可替换的换行');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// .gitattributes 被删（行尾规则没锁进仓库，换机器检出就会把发布脚本改成 CRLF）必须被拦。
addCase('.gitattributes 被删导致行尾不再锁定', () => {
  const p = path.join(tmp, '.gitattributes');
  if (!fs.existsSync(p)) throw new Error('造错锚点失效：干净副本里没有 .gitattributes');
  fs.unlinkSync(p);
}, true, 'coverage');
// .gitattributes 只锁行尾、没把二进制后缀标 binary（图片和压缩包会被当文本转换而损坏）必须被拦。
addCase('.gitattributes 没标二进制后缀', () => {
  const p = path.join(tmp, '.gitattributes');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').filter((l) => !/binary/i.test(l)).join('\n');
  if (after === src) throw new Error('造错锚点失效：.gitattributes 里没有 binary 规则');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// push 不带网络预算（断网时和原来的闷头等待一样）必须被拦。
addCase('update.ps1 的 push 没带网络预算', () => {
  const p = path.join(tmp, 'update.ps1');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').map((l) => (/ push origin /.test(l) ? l.replace('@netBudget ', '') : l)).join('\n');
  if (after === src) throw new Error('造错锚点失效：update.ps1 里没有带预算的 push 行');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// 仓库里新加了二进制文件却没人补 .gitattributes（会被当文本做行尾转换而损坏）必须被拦。
addCase('新增二进制后缀没进 .gitattributes', () => {
  fs.writeFileSync(path.join(tmp, 'references', 'probe.wasm'), Buffer.from([0, 97, 115, 109]));
}, true, 'coverage');
// 分级器把没见过的路径判成轻量档（等于替人决定「这轮不用测」）必须被拦。
addCase('plan-gates 把未知路径降级成轻量档', () => {
  const p = path.join(tmp, 'scripts', 'plan-gates.mjs');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.replace("return ['A', '没见过的路径，按全量算'];", "return ['C', '看着像文档'];");
  if (after === src) throw new Error('造错锚点失效：plan-gates 里没有未知路径兜底行');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// 分级器丢掉 CI 自证步骤（它被改松就再没人验）必须被拦。
addCase('CI 不再跑 plan-gates 自证', () => {
  const p = path.join(tmp, '.github', 'workflows', 'ci.yml');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.replace(/\s+- name: plan-gates 自证\n\s+run: node scripts\/plan-gates\.mjs --check\n/, '\n');
  if (after === src) throw new Error('造错锚点失效：ci.yml 里没找到 plan-gates 自证步骤');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// --check 又退回「先要改动清单」（装在没有 .git 的副本里一跑就报错退出）必须被拦。
addCase('plan-gates 自证依赖 git 清单', () => {
  const p = path.join(tmp, 'scripts', 'plan-gates.mjs');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.replace('  if (check) files = [];\n  else {', '  {');
  if (after === src) throw new Error('造错锚点失效：plan-gates 里没有自证兜底分支');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// 剪枝退回「只看修改时间」（手拷进来的旧快照会被当最新，真最新反而被剪）必须被拦。
addCase('install.ps1 剪枝只看修改时间', () => {
  const p = path.join(tmp, 'install.ps1');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').filter((l) => !l.includes('Get-SnapshotStamp')).join('\n');
  if (after === src) throw new Error('造错锚点失效：install.ps1 里没有按名字时间戳排序的调用');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// 归档上限退回固定值（剩 1GB 和剩 200GB 的盘拿同一个预算）必须被拦。
addCase('install.ps1 归档上限改回固定值', () => {
  const p = path.join(tmp, 'install.ps1');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').filter((l) => !l.includes('Get-ArchiveCapMB')).join('\n');
  if (after === src) throw new Error('造错锚点失效：install.ps1 里没有自适应上限的调用');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// 装前不看磁盘剩余（快满的盘上装到一半失败、留下半份技能）必须被拦。
addCase('install.ps1 装前不查磁盘剩余', () => {
  const p = path.join(tmp, 'install.ps1');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').filter((l) => !l.includes('not enough disk space: ')).join('\n');
  if (after === src) throw new Error('造错锚点失效：install.ps1 里没有装前磁盘检查');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// 两侧版本不再对照（本机与云主机差一个版本，要等装错才发现）必须被拦。
addCase('check-update 不再对照两侧版本', () => {
  const p = path.join(tmp, 'scripts', 'check-update.mjs');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').filter((l) => !l.includes('[SIDES]')).join('\n');
  if (after === src) throw new Error('造错锚点失效：check-update 里没有两侧对照那句');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// CI 去掉超时上限（卡住白占 6 小时）必须被拦。
addCase('CI 没有超时上限', () => {
  const p = path.join(tmp, '.github', 'workflows', 'ci.yml');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').filter((l) => !/timeout-minutes:/.test(l)).join('\n');
  if (after === src) throw new Error('造错锚点失效：ci.yml 里没有 timeout-minutes');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// 分级器夹具不再跟着目录扩充（新加文件没人写夹具，被降级也没人发现）必须被拦。
addCase('plan-gates 夹具不再跟着目录扩充', () => {
  const p = path.join(tmp, 'scripts', 'plan-gates.mjs');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').filter((l) => !l.includes('AUTO_DIRS')).join('\n');
  if (after === src) throw new Error('造错锚点失效：plan-gates 里没有 AUTO_DIRS');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// 审计把「顶段标题缺失」并回版本校验（出红时分不清是缺标题还是版本没跟）必须被拦。
addCase('审计不再单独判定顶段标题缺失', () => {
  const p = path.join(tmp, 'scripts', 'audit-skill.ps1');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').filter((l) => !l.includes('没有顶段标题')).join('\n');
  if (after === src) throw new Error('造错锚点失效：audit-skill.ps1 里没有顶段标题判定');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// CI 轮询没有次数预算（卡住时把未登录的 60 次/小时额度吃光，后面全 403）必须被拦。
addCase('update.ps1 轮询没有次数预算', () => {
  const p = path.join(tmp, 'update.ps1');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').filter((l) => !l.includes('poll budget spent')).join('\n');
  if (after === src) throw new Error('造错锚点失效：update.ps1 里没有轮询预算');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// 脚本里混进 CRLF（提交时 git 静默归一化，本机与检出后不是同一份）必须被拦。
addCase('脚本目录混进 CRLF', () => {
  const p = path.join(tmp, 'scripts', 'check-registry.mjs');
  const src = fs.readFileSync(p, 'utf8');
  if (src.includes('\r')) throw new Error('造错前提失效：本就含 CR');
  fs.writeFileSync(p, src.replace(/\n/g, '\r\n'));
}, true, 'coverage');
// 分级器耗时退回写死（实测值与建议脱节，报价就不准）必须被拦。
addCase('plan-gates 不再用实测耗时', () => {
  const p = path.join(tmp, 'scripts', 'plan-gates.mjs');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').filter((l) => !l.includes('gate-timing.json')).join('\n');
  if (after === src) throw new Error('造错锚点失效：plan-gates 里没有实测耗时文件');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// references 里的 check: 引用不再核对（改 id 忘改文档，规则就成了假承诺）必须被拦。
addCase('check-registry 不再核对 check: 引用', () => {
  const p = path.join(tmp, 'scripts', 'check-registry.mjs');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').filter((l) => !l.includes('引用了不存在的校验 id')).join('\n');
  if (after === src) throw new Error('造错锚点失效：check-registry 里没有 check: 反向核对');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// 装完不打印副本版本对照（「装了但那份还是旧版」要等跑错才发现）必须被拦。
addCase('install.ps1 装完不打版本对照', () => {
  const p = path.join(tmp, 'install.ps1');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').filter((l) => !l.includes('versions: ')).join('\n');
  if (after === src) throw new Error('造错锚点失效：install.ps1 里没有版本对照行');
  fs.writeFileSync(p, after);
}, true, 'coverage');
// 「人为行为全遍历」判据被删（又回到只看截图）必须被拦。
addCase('SKILL 丢了人为行为全遍历判据', () => {
  const p = path.join(tmp, 'SKILL.md');
  const src = fs.readFileSync(p, 'utf8');
  const after = src.split('\n').filter((l) => !l.includes('人为行为全遍历')).join('\n');
  if (after === src) throw new Error('造错锚点失效：SKILL.md 里没有人为行为全遍历判据');
  fs.writeFileSync(p, after);
}, true, 'coverage');
const LABEL = { audit: '审计', coverage: '守护', healthcheck: '体检单' };

let bad = 0;
for (const c of cases) {
  copyTree();
  const before = hashTree(tmp);
  let mutateError = '';
  try {
    c.mutate();
  } catch (e) {
    mutateError = String(e && e.message);
  }
  // 必须在跑审计**之前**取哈希：审计自己会往 _state 写基线文件，跑完再比就永远「有变化」
  const touched = hashTree(tmp) !== before;
  const res = c.target === 'coverage' ? runCoverage() : c.target === 'healthcheck' ? runHealthcheck() : runAudit();
  // 只有真的缺依赖才算跳过：审计脚本语法被改坏、直接崩掉这类硬故障必须算失败，
  // 否则写坏的脚本会被当成「环境缺依赖」悄悄放行（本轮真踩到：sh 里混进 CR 导致语法错，9 条用例全绿）。
  if (res.code === 2 && /command not found|No such file or directory|not recognized as an internal or external command|Permission denied/i.test(res.out)) {
    console.log(`[SKIP] ${c.name}：环境缺少运行审计的依赖（${res.out.trim().split('\n')[0]}）`);
    continue;
  }
  const caught = res.code !== 0;
  const stall = c.expectFail && !touched && !mutateError;
  const ok = mutateError || stall ? false : caught === c.expectFail;
  if (!ok) bad++;
  const verdict = stall ? '造错没落地（锚点失效）' : c.expectFail ? (caught ? '拦住' : '漏判') : (caught ? '误报' : '通过');
  console.log(`[${ok ? 'OK' : 'FAIL'}] ${c.name} → ${verdict}（${LABEL[c.target] || '审计'}退出码 ${res.code}）`);
  if (!ok || (c.expectFail && !caught && !stall)) console.log(res.out.trim().split('\n').slice(0, 6).map((l) => '       ' + l).join('\n'));
}

dropTmp();
if (bad) {
  console.log(`\n[FAIL] ${bad} 条门禁用例没拦住：审计脚本被改坏了，先修审计再继续其它改动。`);
  process.exit(1);
}
console.log(`\n[ OK ] 门禁自检通过：${cases.length} 条用例，该拦的都拦住了，干净副本也放行。`);
