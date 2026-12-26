# 网页安全加固清单（防批量扫描与信息枚举优先）

用途：给自研网页、管理后台、API 服务做安全基线加固与自主体检。每条都写清「做什么」和「怎么验」，验收优先用命令或脚本，不靠肉眼判断。

先跑自动体检，再按本节补漏：

```bash
node scripts/security-check.mjs http://127.0.0.1:8787              # 本机/内网站点，默认允许
node scripts/security-check.mjs https://demo.example.com --allow-host demo.example.com
node scripts/security-check.mjs http://127.0.0.1:8787 --rate-test   # 额外测限速（会打 20 个请求）
```

**脚本只许打自己开发或已获授权的站点。** 默认只放行 localhost、`127.0.0.1`、`::1`、私网段和 `*.local`；其他域名必须显式 `--allow-host`，这是硬性限制，不要为了省事改成默认全部放行。

---

## 1. 传输与响应头（最便宜的加固，一次配置全局生效）

| 项 | 做什么 | 怎么验 |
|---|---|---|
| HTTPS | 全站强制 TLS，HTTP 301 跳 HTTPS；不要只在登录页加密 | `curl -I http://站点` 应返回 301 到 `https://` |
| HSTS | `Strict-Transport-Security: max-age=31536000; includeSubDomains` | `curl -sI https://站点 \| grep -i strict-transport` |
| CSP | 至少 `default-src 'self'`，禁止 `unsafe-inline`/`unsafe-eval`；把必须的内联样式换成 nonce 或外链 | 响应头含 `content-security-policy`；浏览器控制台无 CSP 报错 |
| 禁嗅探 | `X-Content-Type-Options: nosniff` | `curl -sI` 查该头 |
| 防点击劫持 | `X-Frame-Options: DENY` 或 CSP `frame-ancestors 'none'` | 用 `<iframe src=站点>` 自测，应被拒 |
| Referrer | `Referrer-Policy: strict-origin-when-cross-origin` 或 `no-referrer` | 查头；外链跳转时看 Referer 不带路径参数 |
| 权限收敛 | `Permissions-Policy: camera=(), microphone=(), geolocation=()` 只开真需要的 | 查头 |
| 跨域隔离 | 需要时加 `Cross-Origin-Opener-Policy: same-origin`、`Cross-Origin-Resource-Policy: same-origin` | 查头 |
| CORS | 不要 `Access-Control-Allow-Origin: *` 配 `Allow-Credentials: true`；白名单精确到域名，且校验 Origin 而非反射 | `curl -sI -H "Origin: https://evil.test" 接口` 不应回显该 Origin |
| Cookie | `HttpOnly`（JS 不可读）、`SameSite=Lax/Strict`、`Secure`（HTTPS 下）、`Path=/`、前缀 `__Host-` | DevTools → Application → Cookies 逐项看 |

## 2. 防批量扫描与信息枚举（核心）

黑客的批量扫描本质上是在找**差异信号**：哪些路径存在、什么版本、错误长什么样、有没有目录列表。把它们抹平，扫描成本就上去了。

| 项 | 做什么 | 怎么验 |
|---|---|---|
| 统一错误页 | 404 / 403 / 401 / 500 全部返回**同一个页面模板**、同一套文案、同样的响应时间量级；不区分「用户不存在」和「密码错误」 | 访问随机路径、错误密码各 10 次，比对页面与耗时是否几乎一致 |
| 状态码语义收紧 | 未登录访问受保护资源返回 401/302 到登录，不要为了 SPA 方便一律 200 | `curl -o /dev/null -w '%{http_code}' 受保护路径` |
| SPA 兜底要可控 | 前端路由的 catch-all 只匹配已知前缀（如 `/app/*`），不要 `*` 全兜底，否则扫描器对任意路径都拿到 200 页面，看起来"处处存在" | 访问 `/random-abc-123` 应 404，不应返回首页 |
| 关目录列表 | Nginx `autoindex off`、Apache `Options -Indexes`、自带服务器必须显式拒绝目录请求 | 访问 `/static/`、`/uploads/`，不得出现 `Index of /` |
| 移除默认页与示例 | 删 `index.html` 默认页、`phpinfo.php`、`server-status`、`/actuator`、`/swagger`（未做鉴权时）、`/api/docs`、`/debug`、`/metrics`（未鉴权）、示例账号与测试数据 | 用第 4 节的敏感路径清单批量请求 |
| 敏感文件不出网 | `.git/`、`.svn/`、`.env`、`.DS_Store`、`*.bak`、`*.sql`、`*.zip`、`*.tar.gz`、`*.log`、`.idea/`、`.vscode/`、`node_modules/`、`*.map`、备份目录、数据库文件必须在 Web 根的**外面**或用规则拒绝 | `curl -s -o /dev/null -w '%{http_code}' /.git/config` 应 404 |
| 版本指纹 | 关 `Server` 版本号（Nginx `server_tokens off`）、删 `X-Powered-By`、`X-AspNet-Version`；前端构建产物不要再带 `/*! xxx v1.2.3 */` 注释 | `curl -sI 站点` 不应出现框架版本 |
| 错误的颗粒度 | 对外只给归类人话 + 请求 ID；堆栈、SQL、绝对路径、内部主机名、库版本只进服务端日志 | 故意触发 500，页面不应出现 `Traceback`、`at /`、`goroutine`、`SQLSTATE`、`C:\` |
| 隐藏管理入口 | 后台不用 `/admin`、`/manage`、`/login` 这类高频猜测词；用独立域名、随机路径前缀或前置鉴权（VPN/零信任），并给它单独的限速策略 | 扫描器常见字典跑不出后台入口 |
| robots 别当目录树 | `robots.txt` 的 `Disallow` 等于给扫描器发地图；敏感路径用 404 + 鉴权，不靠 robots 遮 | `curl 站点/robots.txt` 不应列出内部路径 |
| 蜜罐路径 | 放几个不该被访问的诱饵路径（如 `/admin_bak/`、`/.env.bak`），命中即记 IP、告警并封禁 | 访问诱饵后查告警日志有记录 |

## 3. 认证、会话与暴力破解

- 登录失败次数按**账号 + IP + 设备**三个维度分别计数；达到阈值渐进延迟（1s→2s→4s），再触发验证码，最后锁定并通知。
- 恒定响应时间：密码比对用固定成本哈希（argon2id / bcrypt cost ≥ 10 / scrypt），不要提前 return 造成时序差。
- 密码存储只用慢哈希 + 每用户独立 salt；禁止 MD5/SHA1/明文/可逆加密。**不要自己实现哈希**，用标准库。
- 会话 ID 用密码学随机源（≥128 bit），登录成功、权限提升、改密后必须换新会话 ID（防固定攻击）。
- Token 存 HttpOnly Cookie 优先；localStorage 存 Token 必须配合严格 CSP 与 XSS 防护。JWT 要有过期、可撤销、算法固定（禁 `alg: none`）。
- 敏感操作（改密、改邮箱、支付、删数据、导出）二次验证：重输密码或短信/TOTP。
- 后台与 API 分离权限：前端隐藏按钮不算权限控制，服务端按身份 + 资源归属逐次校验，防越权（IDOR）。
- 默认账号、示例账号、初始密码必须在首次启动强制修改或直接不存在。

验：用错的密码连打 20 次，观察是否出现延迟/验证码/锁定，以及响应时间是否逐渐变长；换 IP（或换 UA）再打，确认不是只按 IP 计。

## 4. 限速、反爬与资源保护

- 令牌桶按 IP / 会话 / 接口三个层限流；接口越敏感阈值越低（登录 5 次/分、导出 1 次/分、列表 60 次/分）。
- 全局并发上限与队列上限，避免被打满连接池或线程池（慢请求 + 大量并发是低成本打垮服务的方式）。
- 请求体大小上限（如 1 MB）、URL 长度上限、Header 数量上限、上传分片上限；超限直接 413，不解析。
- 慢请求超时：读 Header 超时、读 Body 超时、整体超时三级都要设，别让一个慢连接占住 worker。
- 分页上限：`page_size` 强制 ≤ 100，导出接口单独限频并异步化。
- 异常请求降级：UA 缺失/为已知扫描器、请求方法不合法、路径含 `../`、参数超长，直接 400 并计入该 IP 的可疑分。
- 封禁策略要谨慎：自动封禁必须有白名单（自己/监控/搜索引擎）、有冷却、有上限，避免把正常用户或 CDN 回源 IP 封掉。
- 静态资源走 CDN 或反向代理缓存，业务接口不进缓存；敏感响应加 `Cache-Control: no-store`。

验：`node scripts/security-check.mjs <url> --rate-test` 应看到 429/503 出现；手工 `for i in $(seq 1 30); do curl -s -o /dev/null -w '%{http_code} ' <登录接口>; done` 观察是否收敛。

## 5. 输入、输出与上传

- SQL 一律参数化；ORM 也不要用字符串拼 where；禁止把用户输入拼进 `ORDER BY`（用白名单映射）。
- 路径拼接用 `path.join` + 规范化后校验仍在根目录内；拒绝绝对路径、`..`、`~`、盘符、UNC；不跟符号链接。
- SSRF：出站请求的域名/IP 白名单，拒私网段、云元数据地址（169.254.169.254）、`file://`、`gopher://`。
- 上传：扩展名白名单 + MIME 嗅探 + 文件头魔数三重校验；重命名成随机名（不含用户原始名）；存到 Web 根外；禁执行权限；限制大小与数量；图片重新编码以剔除内嵌脚本。
- XSS：输出按上下文转义（HTML/属性/JS/URL 各不同）；富文本用成熟白名单净化库；不要用 `innerHTML` 拼用户内容。
- CSRF：状态变更请求用 SameSite Cookie + CSRF Token 或双提交；同时校验 `Origin`/`Referer`。
- 开放重定向：跳转参数只允许相对路径或白名单域名。
- 反序列化、模板注入、命令拼接：不用 `eval`、`exec`、`os.system` 直接处理用户输入；模板引擎开启自动转义与沙箱。
- 正则 DoS：用户可控的正则或超长输入要限长，避免灾难性回溯。

## 6. 暴露面、运维与监控

- 只开必要端口；管理端口只监听 127.0.0.1 或走内网/VPN；数据库、Redis、调试端口绝不对公网开放。
- 进程用最小权限账号运行，不给 root；容器只读根文件系统、去掉多余 capability。
- 关闭 debug 模式与热重载；生产环境 `NODE_ENV=production` / `FLASK_DEBUG=0`；错误提示统一进日志。
- 日志脱敏：密码、Token、Cookie、`Authorization`、手机号、身份证、银行卡、密钥不入日志；日志文件不进 Web 根、有轮转与保留期。
- 依赖安全：锁定版本（lockfile）、定期 `npm audit` / `pip-audit` / `govulncheck`，高危漏洞当轮修。
- 备份不进 Web 根、加密存放、有恢复演练；删除操作走软删 + 回收期。
- 安全事件可观测：401/403/404/429 突增、诱饵路径命中、单 IP 高频、异常 UA、请求体异常都要有告警阈值与处置动作（限速→封禁→通知）。
- 健康检查不泄露内部信息（不要回显数据库地址、版本、环境变量）；对外只回 `ok` 与版本号。
- 上线前用脚本体检一次，把报告存档；重大改版后重跑。

## 7. 一轮安全批次的固定做法

1. 先跑 `scripts/security-check.mjs`，把 FAIL 全修，WARN 逐条判断「接受并写明原因」或修掉。
2. 手工补脚本测不到的部分：登录限速、越权（换账号访问别人资源）、上传校验、CSRF、SSRF。
3. 交付时写清：测了哪些项、结果、未测项与原因、遗留风险与建议优先级。
4. 修完重跑，报告一起存档（`sec-report/report.md`）。
5. 只对**自己的**站点执行；对第三方站点做扫描探测属于攻击行为，一律不做。

## 8. 判级口径（与脚本一致）

- **FAIL**：敏感路径或 `.git`/`.env`/备份文件可读、目录列表可枚举、错误页泄露堆栈或绝对路径、CORS 通配带凭证、必需安全头缺失（CSP / nosniff / 防点击劫持）、HTTPS 站点缺 HSTS。
- **WARN**：可选安全头缺失（Referrer / Permissions / COOP / CORP）、`Server` 或 `X-Powered-By` 暴露版本、Cookie 缺 HttpOnly/SameSite、robots 列出内部路径、未见限速信号、403/401 暴露路径存在性。
- **OK**：返回 404 / 跳登录 / 与首页一致的 SPA 兜底（脚本按 body 指纹判定，不算泄露）。

> SPA 兜底与真实泄露的区分：脚本会把探测响应与首页做正文指纹比对，命中同一模板就判为兜底而非泄露；但「处处 200」本身就是弱信号，仍建议按第 2 节把 catch-all 收紧到已知前缀。
