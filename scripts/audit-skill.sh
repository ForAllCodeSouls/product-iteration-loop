#!/usr/bin/env bash
# 产品迭代闭环技能自检（Linux / macOS / 云主机）
# 用法：bash scripts/audit-skill.sh [--quick|--quiet|--list-checks]
#   --quick  每次调用前的轻量自检：完整性 + 版本漂移（跨平台同一套判定）
# 退出码：0 全部通过；1 有不通过项
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

ARG1=${1:-}
QUIET=""
QUICK=""
# 必检脚本（唯一真相：--quick 与全量共用，与 .ps1 顶部的 needQ 保持一致）
# PIL-NUM: budget=40000 margin-warn=4000  （机器核对：与 gate-coverage.mjs / audit-skill.ps1 必须同值）
NEED_SCRIPTS='scripts/audit-skill.sh scripts/audit-skill.ps1 scripts/viewport-check.mjs scripts/security-check.mjs scripts/check-update.mjs scripts/bind-project.mjs scripts/suggest-track.mjs scripts/check-charter-refs.mjs scripts/contrast.mjs scripts/gate-selftest.mjs scripts/gate-coverage.mjs scripts/healthcheck.mjs scripts/check-drift.mjs scripts/parity-check.mjs scripts/check-registry.mjs scripts/plan-gates.mjs'
export PIL_NEED_SCRIPTS="$NEED_SCRIPTS"
CHECK_IDS="size-budget dangling-ref refs-registered lessons-count lessons-numbering lessons-range hub-no-entry hub-size todo-marker scripts-present versions-local versions-vm changelog-top changelog-version versions-date health-record doc-flags stray-root charter-landing rule-coverage"  # 校验清单（唯一真相：与 .ps1 的 $checkIds 必须一致，gate-coverage 会拦）
case "$ARG1" in
  --quick) QUICK=1; export PIL_QUICK=1 ;;
  --quiet) QUIET="--quiet" ;;
  --list-checks) for _id in $CHECK_IDS; do printf 'CHECK %s\n' "$_id"; done; exit 0 ;;
esac
fail=0
say() { [ "$QUIET" = "--quiet" ] || printf '%s\n' "$*"; }
bad() { printf '[FAIL] %s\n' "$*"; fail=1; }
ok()  { say "[ OK ] $*"; }

python3 - <<'PY'
import io, os, re, sys, glob
_re_doc = re
import json, datetime

root = os.getcwd()
skill_p = os.path.join(root, 'SKILL.md')
if not os.path.exists(skill_p):
    print('[FAIL] 找不到 SKILL.md'); sys.exit(2)
text = io.open(skill_p, encoding='utf-8').read()

if os.environ.get('PIL_QUICK'):
    m = re.search(r'当前版本：([\d.]+)', text)
    ver = m.group(1) if m else ''
    refs = sorted(set(re.findall(r'references/[A-Za-z0-9._-]+\.md', text)))
    missing = [r for r in refs if not os.path.exists(os.path.join(root, r))]
    need = os.environ.get('PIL_NEED_SCRIPTS', '').split()
    miss = [r for r in need if not os.path.exists(os.path.join(root, r))]
    lp = os.path.join(root, 'references', 'lessons-learned.md')
    entries = idx = 0
    shards = sorted(p for p in glob.glob(os.path.join(root, 'references', 'lessons-*.md'))
                    if os.path.basename(p) != 'lessons-learned.md')
    if os.path.exists(lp):
        lt = io.open(lp, encoding='utf-8').read()
        idx = len(re.findall(r'^\|.*\|\s*\d+\s*\|\s*$', lt, re.M))
        for sp in shards:
            entries += len(re.findall(r'(?m)^## \d+\.', io.open(sp, encoding='utf-8').read()))
    hub_extra = bool(os.path.exists(lp) and re.findall(r'(?m)^## \d+\.', io.open(lp, encoding='utf-8').read()))
    hub_long = bool(os.path.exists(lp) and len(io.open(lp, encoding='utf-8').read()) > 8000)
    n = len(text)
    allrefs = sorted(f for f in os.listdir(os.path.join(root, 'references')) if f.endswith('.md'))
    unlisted = [f for f in allrefs if 'references/' + f not in text]
    vjq = os.path.join(root, 'versions.json')
    ver_bad = False
    if os.path.exists(vjq):
        try:
            vvq = json.load(io.open(vjq, encoding='utf-8'))
            lo_q, vm_q = vvq.get('local'), vvq.get('vm')
            if lo_q and vm_q and lo_q != vm_q:
                print(f"[WARN] 两侧版本不一致：本机 {lo_q} / 云主机 {vm_q} —— 先同步再继续")
            if lo_q and ver and lo_q != ver:
                print(f'[FAIL] versions.json local {lo_q} vs 正文 当前版本 {ver}（改版本时三处一起改）'); ver_bad = True
            if vm_q and ver and vm_q != ver:
                print(f'[WARN] versions.json vm {vm_q} 与正文 {ver} 不一致 —— 另一侧还没同步，同步前别发布')
        except Exception:
            print('[FAIL] versions.json 解析失败'); ver_bad = True
    clq = os.path.join(root, 'CHANGELOG.md')
    if os.path.exists(clq):
        # changelog-top：顶段标题必须在（没有它段落切不开、也找不到「这一版改了什么」）
        mtq = re.search(r'^##\s*([\d.]+)\s*[—–-]', io.open(clq, encoding='utf-8').read(), re.M)
        if not mtq:
            print('[FAIL] CHANGELOG 没有顶段标题（格式 ## x.y.z — YYYY-MM-DD）'); ver_bad = True
        elif ver and mtq.group(1) != ver:
            print(f'[FAIL] CHANGELOG 顶段版本 {mtq.group(1)} 与正文版本 {ver} 不一致'); ver_bad = True
    # versions-date：versions.json 的 updated 必须等于 CHANGELOG 顶段那一版的日期
    if os.path.exists(vjq) and os.path.exists(clq):
        try:
            du = (json.load(io.open(vjq, encoding='utf-8')) or {}).get('updated') or ''
            mdu = re.search(r'^##\s*[\d.]+\s*[—–-]\s*(\d{4}-\d{2}-\d{2})', io.open(clq, encoding='utf-8').read(), re.M)
            if not du:
                print('[FAIL] versions.json 缺 updated 日期（格式 YYYY-MM-DD）'); ver_bad = True
            elif not mdu:
                print('[FAIL] CHANGELOG 顶段没写日期（格式 ## x.y.z — YYYY-MM-DD）'); ver_bad = True
            elif du != mdu.group(1):
                print(f'[FAIL] versions.json updated {du} 与 CHANGELOG 顶段日期 {mdu.group(1)} 不一致'); ver_bad = True
        except Exception:
            print('[FAIL] versions-date 检查时 versions.json 解析失败'); ver_bad = True
    # health-record：这台机器上次跑体检单是不是当前这一版（改完版本忘了重跑，以前只能靠记性）
    hjq = os.path.join(os.path.join(root, '_state'), 'health.json')
    if os.path.exists(hjq) and ver:
        try:
            hvq = str((json.load(io.open(hjq, encoding='utf-8')) or {}).get('version') or '')
            if hvq and hvq != ver:
                if os.environ.get('PIL_JUST_INSTALLED') == '1':
                    print(f'[WARN] 刚安装完 v{ver}，体检记录还是 v{hvq} —— 请跑一次 node scripts/healthcheck.mjs')
                else:
                    print(f'[FAIL] 体检记录停在 v{hvq}，当前正文 v{ver} —— 改完版本还没重跑 healthcheck'); ver_bad = True
        except Exception:
            pass
    # doc-flags：正文里写的命令行参数必须真的存在于对应脚本里
    flag_bad = []
    for dm in _re_doc.finditer(r'(scripts[\\/][\w.-]+\.(?:mjs|ps1|sh))([^\n]*)', text):
        dn = _re_doc.split(r'[\\/]', dm.group(1))[-1]
        dp = os.path.join(os.path.join(root, 'scripts'), dn)
        if not os.path.exists(dp):
            continue
        drest = dm.group(2).split('#', 1)[0]
        dsrc = io.open(dp, encoding='utf-8', errors='ignore').read()
        for fm in _re_doc.finditer(r'(?<![\w-])(--[a-z][a-z0-9-]+|-[A-Z][A-Za-z]+)', drest):
            fl = fm.group(1)
            if fl in dsrc or fl.lstrip('-') in dsrc:
                continue
            flag_bad.append(f'{dn} 没有参数 {fl}')
    flag_bad = sorted(set(flag_bad))
    if flag_bad:
        print('[FAIL] 正文写的参数脚本里没有：' + '；'.join(flag_bad)); ver_bad = True
    rc_q = []
    rc_qp = os.path.join(root, 'references', 'rule-coverage.md')
    try:
        _qsh = io.open(os.path.join(root, 'scripts', 'audit-skill.sh'), encoding='utf-8', errors='ignore').read()
    except Exception:
        _qsh = ''
    _qm = re.search(r'^CHECK_IDS="([^"]+)"', _qsh, re.M)
    _qids_all = _qm.group(1).split() if _qm else []
    if os.path.isfile(rc_qp):
        rc_qt = io.open(rc_qp, encoding='utf-8', errors='ignore').read()
        rc_qids = sorted(set(re.findall(r'`check:([a-z][a-z0-9-]+)`', rc_qt)))
        _qb = [i for i in rc_qids if i not in _qids_all]
        if _qb: rc_q.append('rule-coverage 引用了不存在的校验：' + ', '.join(_qb))
        _qm2 = [i for i in _qids_all if i not in rc_qids]
        if _qm2: rc_q.append('这些校验没有对应规矩：' + ', '.join(_qm2))
        _qe = sum(1 for _g in re.findall(r'^\|\s*[^|\r\n]+\|\s*`manual`\s*\|([^|\r\n]*)\|', rc_qt, re.M) if len(_g.strip()) < 4)
        if _qe: rc_q.append(f'有 {_qe} 条规矩只写 manual 没写原因')
    else:
        rc_q.append('缺 references/rule-coverage.md（纪律 vs 校验对照表）')
    allow_root_q = ('SKILL.md'
,'README.md','CHANGELOG.md','versions.json','install.ps1','update.ps1','.gitignore')
    stray = sorted(f for f in os.listdir(root)
                   if os.path.isfile(os.path.join(root, f)) and f not in allow_root_q
                   and re.search(r'\.(md|mjs|ps1|sh|json|css)$', f))
    bad_ = bool(rc_q or missing or miss or entries != idx or n > 40000 or not ver or unlisted or hub_extra or hub_long or ver_bad or stray)
    print(('[FAIL]' if bad_ else '[OK]') + f' v{ver or "?"} | {n} chars | refs {len(refs)-len(missing)}/{len(refs)} | lessons {entries}/{idx} | scripts {len(need)-len(miss)}/{len(need)}')
    sd = os.path.join(root, '_state'); sf = os.path.join(sd, 'last-call.json')
    prev = None
    if os.path.exists(sf):
        try: prev = json.load(io.open(sf, encoding='utf-8'))
        except Exception: prev = None
    if prev is None:
        print('[INFO] 首次登记基线，之后每次调用对比版本')
    elif prev.get('version') != ver:
        print(f"[NEW] 版本已从 {prev.get('version')} 变为 {ver} —— 先读 CHANGELOG.md 顶段，按新规则执行")
    if missing: print('[FAIL] 悬空引用：' + ', '.join(missing))
    if miss: print('[FAIL] 缺少脚本：' + ', '.join(miss))
    if entries != idx: print(f'[FAIL] 经验索引不一致：{entries} / {idx}')
    if hub_extra: print('[FAIL] hub 里出现了条目原文：条目只放分片，hub 只放索引')
    if hub_long: print('[FAIL] hub 过长（>8000 字符）：索引 hub 不该长过 8k')
    if not ver: print('[FAIL] 正文找不到版本行「当前版本：x.y.z」')
    if unlisted: print('[FAIL] references 未在分工表登记：' + ', '.join(unlisted))
    if stray: print('[FAIL] 根目录有未登记的文件：' + ', '.join(stray))
    if n > 36000: print(f'[WARN] 正文余量只剩 {40000 - n} 字符（阈值 4000，与 gate-coverage 一致），先收敛再加')

    os.makedirs(sd, exist_ok=True)
    io.open(sf, 'w', encoding='utf-8').write(json.dumps(
        {'version': ver, 'chars': n, 'checked_at': datetime.datetime.now().isoformat(timespec='seconds')}, ensure_ascii=False))
    sys.exit(1 if bad_ else 0)

fails = []
def check(cond, msg):
    if not cond: fails.append(msg)

# 1) 体积预算
n = len(text)
print(f'[INFO] SKILL.md 字符数 = {n}（预算 40000）')
check(n <= 40000, f'正文超预算：{n} > 40000，细节下沉到 references/')

# 2) 悬空引用
refs = sorted(set(re.findall(r'references/[A-Za-z0-9._-]+\.md', text)))
missing = [r for r in refs if not os.path.exists(os.path.join(root, r))]
print(f'[INFO] 引用 references 文件 {len(refs)} 个')
for m in missing: fails.append(f'悬空引用：{m}')

# 3) 章节清单（跳过 ``` 围栏内的 ## ）
sections, cur, buf = [], '(前言)', []
in_fence = False
for line in text.splitlines():
    if line.strip().startswith('```'):
        in_fence = not in_fence
    if not in_fence and line.startswith('## '):
        sections.append((cur, sum(len(x) for x in buf)))
        cur, buf = line[3:].strip(), []
    buf.append(line)
sections.append((cur, sum(len(x) for x in buf)))
top = sorted(sections, key=lambda x: -x[1])[:5]
print('[INFO] 章节体积 Top5：')
for name, size in top: print(f'       {size:>6}  {name}')

# 4) 经验条目数 vs 索引表行数（条目分散在 lessons-*.md 分片里，索引留在 lessons-learned.md）
lessons_p = os.path.join(root, 'references', 'lessons-learned.md')
shard_ps = sorted(p for p in glob.glob(os.path.join(root, 'references', 'lessons-*.md'))
                  if os.path.basename(p) != 'lessons-learned.md')
if os.path.exists(lessons_p):
    hub_t = io.open(lessons_p, encoding='utf-8').read()
    idx = len(re.findall(r'^\|.*\|\s*\d+\s*\|\s*$', hub_t, re.M))
    check(len(shard_ps) > 0 or len(re.findall(r'^## \d+\.', hub_t, re.M)) > 0,
          '经验库既没有分片也没有条目：检查 references/lessons-*.md 是否被回滚掉了')
    entries = 0; nums = []
    for sp in shard_ps:
        st = io.open(sp, encoding='utf-8').read()
        entries += len(re.findall(r'(?m)^## \d+\.', st))
        nums += [int(x) for x in re.findall(r'(?m)^## (\d+)\.', st)]
    check(len(re.findall(r'(?m)^## \d+\.', hub_t)) == 0, 'hub 里出现了条目原文：条目只放分片，hub 只放索引')
    check(len(hub_t) <= 8000, f'hub 过长（{len(hub_t)} 字符）：索引 hub 不该长过 8k')
    print(f'[INFO] 经验条目 {entries} 条（{len(shard_ps)} 个分片）/ 索引行 {idx} 行')
    check(entries == idx, f'索引与条目不一致：条目 {entries}，索引 {idx}（每条经验都要在索引表里出现）')
    dup = sorted({x for x in nums if nums.count(x) > 1})
    check(not dup, f'经验编号重复：{dup}（新增条目接最大号往后排）')
    check(sorted(nums) == list(range(1, len(nums) + 1)), f'经验编号不是 1..{len(nums)} 连续：{sorted(nums)}')
    for m in re.finditer(r'第 (\d+) 条', text):
        k = int(m.group(1))
        if k > entries: fails.append(f'正文引用了不存在的经验条目：第 {k} 条（现有 {entries} 条）')
# 5) 过期数字：正文写了「当前约 Xk 字符」但与实际不符
m = re.search(r'当前约\s*([\d.]+)k\s*字符', text)
if m:
    claimed = float(m.group(1)) * 1000
    check(abs(claimed - n) / max(n, 1) < 0.15,
          f'正文自述体积 {m.group(1)}k 字符，实测 {n}，偏差超过 15%')

# 6) 未决标记（先剔除代码块与行内代码，避免把说明性文字/示例当成残留）
detect = re.sub(r'```[\s\S]*?```', '', text)
detect = re.sub(r'`[^`\n]*`', '', detect)
for pat in ['TODO:', 'FIXME:', 'XXX:', '待补：']:
    c = detect.count(pat)
    if c: fails.append(f'正文残留未决标记 {pat} × {c}')

# 7) 强制词频（默认静默，PIL_VERBOSE=1 才输出）
if os.environ.get('PIL_VERBOSE'):
    for w in ['必须', '不要', '禁止']:
        print(f'[INFO] 强制词「{w}」出现 {text.count(w)} 次')

# 8) 预算余量告警 + references 登记完整性
if n > 36000: print(f'[WARN] 正文余量只剩 {40000 - n} 字符（阈值 4000，与 gate-coverage 一致），先收敛再加')
allrefs = sorted(f for f in os.listdir(os.path.join(root, 'references')) if f.endswith('.md'))
for u in allrefs:
    if 'references/' + u not in text: fails.append(f'references/{u} 未在「本技能的文件分工」登记')

# 9) 两侧版本登记 + CHANGELOG 顶段版本一致性
mvv = re.search(r'当前版本：([\d.]+)', text)
verX = mvv.group(1) if mvv else ''
vj = os.path.join(root, 'versions.json')
if os.path.exists(vj):
    try:
        vv = json.load(io.open(vj, encoding='utf-8'))
        lo, vm_ = vv.get('local'), vv.get('vm')
        print(f'[INFO] versions.json local={lo} vm={vm_}')
        if lo and vm_ and lo != vm_:
            print(f'[WARN] 两侧版本不一致：本机 {lo} / 云主机 {vm_} —— 先同步再继续')
        if lo and verX and lo != verX:
            fails.append(f'versions.json local {lo} vs 正文 当前版本 {verX}（改版本时三处一起改）')
        if vm_ and verX and vm_ != verX:
            print(f'[WARN] versions.json vm {vm_} 与正文 {verX} 不一致 —— 另一侧还没同步，同步前别发布')
    except Exception as e:
        fails.append(f'versions.json 解析失败：{e}')
else:
    print('[INFO] 无 versions.json，跳过两侧版本核对')
clp = os.path.join(root, 'CHANGELOG.md')
if os.path.exists(clp):
    # changelog-top 只管「顶段标题在不在」，版本是否等于正文归 changelog-version：
    # 一条校验只回答一件事，出红时才知道是「没写顶段」还是「版本没跟」。
    ct2 = io.open(clp, encoding='utf-8').read()
    mm2 = re.search(r'^##\s*([\d.]+)\s*[—–-]', ct2, re.M)
    if not mm2:
        fails.append('CHANGELOG 没有顶段标题（格式 ## x.y.z — YYYY-MM-DD）')
    elif verX and mm2.group(1) != verX:
        fails.append(f'CHANGELOG 顶段版本 {mm2.group(1)} 与正文版本 {verX} 不一致')


if os.path.exists(vj) and os.path.exists(clp):
    du = ''
    try:
        du = (json.load(io.open(vj, encoding='utf-8')) or {}).get('updated') or ''
    except Exception:
        du = ''
    mdu = re.search(r'^##\s*[\d.]+\s*[—–-]\s*(\d{4}-\d{2}-\d{2})', io.open(clp, encoding='utf-8').read(), re.M)
    if not du:
        fails.append('versions.json 缺 updated 日期（格式 YYYY-MM-DD）')
    elif not mdu:
        fails.append('CHANGELOG 顶段没写日期（格式 ## x.y.z — YYYY-MM-DD）')
    elif du != mdu.group(1):
        fails.append(f'versions.json updated {du} 与 CHANGELOG 顶段日期 {mdu.group(1)} 不一致')

# 9c) 体检记录必须是当前这一版
hjp = os.path.join(os.path.join(root, '_state'), 'health.json')
if os.path.exists(hjp) and verX:
    hvp = ''
    try:
        hvp = str((json.load(io.open(hjp, encoding='utf-8')) or {}).get('version') or '')
    except Exception:
        hvp = ''
    if hvp and hvp != verX:
        if os.environ.get('PIL_JUST_INSTALLED') == '1':
            print(f'[WARN] 刚安装完 v{verX}，体检记录还是 v{hvp} —— 请跑一次 node scripts/healthcheck.mjs')
        else:
            fails.append(f'体检记录停在 v{hvp}，当前正文 v{verX} —— 改完版本没重跑 healthcheck')
flag_bad2 = []
for dm in _re_doc.finditer(r'(scripts[\\/][\w.-]+\.(?:mjs|ps1|sh))([^\n]*)', text):
    dn = _re_doc.split(r'[\\/]', dm.group(1))[-1]
    dp = os.path.join(os.path.join(root, 'scripts'), dn)
    if not os.path.exists(dp):
        continue
    drest = dm.group(2).split('#', 1)[0]
    dsrc = io.open(dp, encoding='utf-8', errors='ignore').read()
    for fm in _re_doc.finditer(r'(?<![\w-])(--[a-z][a-z0-9-]+|-[A-Z][A-Za-z]+)', drest):
        fl = fm.group(1)
        if fl in dsrc or fl.lstrip('-') in dsrc:
            continue
        flag_bad2.append(f'{dn} 没有参数 {fl}')
flag_bad2 = sorted(set(flag_bad2))
if flag_bad2:
    fails.append('正文写的参数脚本里没有：' + '；'.join(flag_bad2))
# 9f) 必检脚本齐全：以前只有 --quick 查这一项，全量审计根本不看，少一个脚本全量照样通过
_needf = os.environ.get('PIL_NEED_SCRIPTS', '').split()
_missf = [r for r in _needf if not os.path.exists(os.path.join(root, r))]
if _missf:
    fails.append('缺少脚本：' + ', '.join(_missf))
# 9e) 纪律 vs 校验对照表：引用的 id 必须存在，每条校验都得有条规矩引用它
rc_fail = []
rc_p = os.path.join(root, 'references', 'rule-coverage.md')
try:
    _shsrc = io.open(os.path.join(root, 'scripts', 'audit-skill.sh'), encoding='utf-8', errors='ignore').read()
except Exception:
    _shsrc = ''
_idm = _re_doc.search(r'^CHECK_IDS="([^"]+)"', _shsrc, _re_doc.M)
all_ids = _idm.group(1).split() if _idm else []
if not os.path.isfile(rc_p):
    rc_fail.append('缺 references/rule-coverage.md（纪律 vs 校验对照表）')
else:
    rc_t = io.open(rc_p, encoding='utf-8', errors='ignore').read()
    rc_ids = sorted(set(_re_doc.findall(r'`check:([a-z][a-z0-9-]+)`', rc_t)))
    _bad = [i for i in rc_ids if i not in all_ids]
    if _bad:
        rc_fail.append('rule-coverage 引用了不存在的校验：' + ', '.join(_bad))
    _missm = [i for i in all_ids if i not in rc_ids]
    if _missm:
        rc_fail.append('这些校验没有对应规矩（加门就得在 rule-coverage 登记）：' + ', '.join(_missm))
    _empty = sum(1 for _g in _re_doc.findall(r'^\|\s*[^|\r\n]+\|\s*`manual`\s*\|([^|\r\n]*)\|', rc_t, _re_doc.M) if len(_g.strip()) < 4)
    if _empty:
        rc_fail.append(f'rule-coverage 里有 {_empty} 条规矩只写 manual 没写为什么机器拦不住')
fails.extend(rc_fail)
allow_root = ('SKILL.md'
,'README.md','CHANGELOG.md','versions.json','install.ps1','update.ps1','.gitignore')
stray = sorted(f for f in os.listdir(root)
               if os.path.isfile(os.path.join(root, f)) and f not in allow_root
               and re.search(r'\.(md|mjs|ps1|sh|json|css)$', f))
if stray: fails.append('根目录有未登记的文件：' + ', '.join(stray))

print()
if fails:
    for f in fails: print('[FAIL]', f)
    sys.exit(1)
print('[ OK ] 技能自检全部通过')
PY
rc=$?
[ $rc -ne 0 ] && fail=1
if command -v node >/dev/null 2>&1; then
  node scripts/check-charter-refs.mjs || fail=1
else
  echo '[WARN] node missing, skip charter ref check'
fi
# 全量审计也刷新基线，避免下次 --quick 误报 [NEW]（与 --quick 分支一致）
python3 - <<'PYEOF'
import json, os, re, io, datetime
_re_doc = re
try:
    root = os.getcwd()
    t = io.open(os.path.join(root, 'SKILL.md'), encoding='utf-8').read()
    m = re.search(r'当前版本：(\d+\.\d+\.\d+)', t)
    d = os.path.join(root, '_state')
    os.makedirs(d, exist_ok=True)
    io.open(os.path.join(d, 'last-call.json'), 'w', encoding='utf-8').write(json.dumps(
        {'version': m.group(1) if m else None, 'chars': len(t),
         'checked_at': datetime.datetime.now().isoformat(timespec='seconds')}, ensure_ascii=False))
except Exception:
    pass
PYEOF
if [ "$fail" -eq 0 ]; then
  _v=$(grep -m1 -oE '当前版本：[0-9]+\.[0-9]+\.[0-9]+' SKILL.md | sed 's/.*：//')
  printf '[OK] v%s | %s chars | 全量审计通过\n' "$_v" "$(wc -m < SKILL.md | tr -d ' ')"
fi
exit $fail
