# MockServer 管理后台登录

本仓库中文 Netty 独立版提供可选的 React 登录页。启动时指定 `-Dmockserver.dashboardSessionOrigin` 才启用。原生 Basic 负责账号解析、BCrypt 校验、失败限流和身份识别，原有管理接口继续执行权限检查。没有新增数据库或认证服务。

## 访问本机实例

| 用途 | 地址 |
| --- | --- |
| 登录和退出 | https://admin.localhost:1080/mockserver/login ，登录后点右上角「退出登录」 |
| 控制台 | https://admin.localhost:1080/mockserver/dashboard/ |
| 已有业务接口 | http://localhost:1080/hello |
| 原生健康检查 | `PUT /mockserver/status` 和 `GET /mockserver/ready` |

浏览器应将 `admin.localhost` 解析到本机。仅在该主机名上开放登录页和它的 JS、CSS。直接打开旧的 Dashboard 入口会跳转到 HTTPS 登录页。管理员域名不承载业务 Mock，避免同源下的模拟 HTML 读取控制台，或让规则记录会话 Cookie。

登录页支持键盘操作和密码显隐。密码框获得焦点时，按键会触发大写锁定检测。登录失败后可直接重输密码。系统启用「减少动态效果」时，跟随光效和点击波纹会关闭。

### 从 Dashboard 试发业务请求

1. 登录后打开 HTTP 规则编辑器，选择「试发 HTTP 请求…」。本机管理地址 `https://admin.localhost:1080` 对应的目标基础 URL 自动填成 `http://localhost:1080`，其他本地端口同理。
2. 确认路径和请求头后发送。浏览器会发送真实请求，可能消耗规则的剩余次数。手填的 Authorization、Token、API Key 和签名由业务规则匹配，浏览器不附带管理会话。遇到重定向会停止跳转，避免把业务凭证转发给其他地址。修改目标后可点「恢复业务地址」。
3. 企业环境在启动参数中指定 `-Dmockserver.dashboardDataOrigin=https://mock.test.example.com`。使用独立业务主机名，可带端口，不带路径、尾斜杠、查询参数或凭证。仅本机回环地址支持 HTTP。未配置映射时，其他管理域名需要手填业务地址。

内置跨域支持只对配置的业务地址和管理页来源生效，浏览器预检不会消耗 Mock 规则。若已配置 corsAllowOrigin 或 corsAllowMethods，请确认允许管理页来源和请求方法。反向代理需保留 Host、Origin 和协议，或在网关为管理页来源配置精确的跨域响应。无需全局开放 CORS。Postman 和 curl 仍使用原业务地址。

### 首次登录和轮换

按下文的构建和部署步骤创建账号。示例账号为 `admin`，密码由你在控制台设置，没有默认密码。脚本使用官方 BCrypt 生成带随机盐的哈希，成本参数为 12。单个密码最长 72 个 UTF-8 字节。请勿将密码写入命令行、环境变量或历史记录。

本地测试证书为 90 天自签证书，不会自动加入系统信任库。先用 JDK 的 `keytool` 核对浏览器显示的证书 SHA-256 指纹。企业测试环境使用受信任的签发证书。

下列 PowerShell 7 命令使用后文定义的 `$jar` 和 `$secrets`。仅在轮换已有用户密码时加上 `--replace`，更新后重启实例。

```powershell
keytool -printcert -file "$secrets\tls.crt"
java -cp $jar scripts/DashboardSetup.java $secrets admin --replace
```

外部 `users.txt` 每行使用官方格式 `用户名:BCrypt哈希[:空格分隔的作用域]`。新增账号不覆盖已有账号。轮换保留原有作用域。删除账号时从外部文件移除对应行，保留至少一个有效账号。完成后重启服务加载文件并撤销旧会话。需要只读角色时单独配置官方 `controlPlaneAuthorizationEnabled` 和 `controlPlaneScopeMapping`，缺少范围映射的用户会被拒绝。此示例不启用额外的角色限制。

## 构建和部署到其他环境

使用 JDK 17，仓库 Maven Wrapper 和默认的 build-ui 配置。前端构建使用 Maven 配置的 Node 22。在根目录下用 PowerShell 7 执行。

```powershell
$env:VITE_MOCKSERVER_DASHBOARD_LOCALE = 'zh-CN'
Push-Location mockserver
try {
  .\mvnw.cmd -B -ntp -pl mockserver-netty -am package '-DskipTests' '-DskipITs'
} finally { Pop-Location }
$jar = (Get-Item 'mockserver/mockserver-netty/target/mockserver-netty-*-jar-with-dependencies.jar').FullName
$secrets = Join-Path $env:LOCALAPPDATA 'MockServer/new-profile'
& java -cp $jar scripts/DashboardSetup.java $secrets admin --local-cert
```

将外部目录以只读方式挂载到 `/run/mockserver-auth`。保持规则映射和数据端口不变。以下 JVM 参数置于 `-jar` 之前，管理域名和端口须与浏览器实际 Origin 完全相同，不带末尾斜杠，HTTPS 默认端口省略 443。仅新增的会话参数需要 JVM 系统属性，其他项也可写入官方属性文件。

```text
-Dmockserver.dashboardSessionOrigin=https://admin.localhost:1080
-Dmockserver.dashboardSessionSeconds=1800
-Dmockserver.controlPlaneCorsAllowOrigin=https://admin.localhost:1080
-Dmockserver.controlPlaneBasicAuthenticationRequired=true
-Dmockserver.controlPlaneBasicAuthenticationUsersFile=/run/mockserver-auth/users.txt
-Dmockserver.privateKeyPath=/run/mockserver-auth/tls.key
-Dmockserver.x509CertificatePath=/run/mockserver-auth/tls.crt
-Dmockserver.certificateAuthorityCertificate=/run/mockserver-auth/tls.crt
```

企业部署省略 `--local-cert`，使用专用管理域名、PEM 服务证书和 PKCS#8 PEM 私钥。将最后一项指向签发该证书的直接上级 CA 的 PEM 公钥证书。不要提供 CA 私钥。若业务也使用同一监听器的 HTTPS，证书 SAN 必须覆盖相应业务域名。保留原生 TLS 至 MockServer，反向代理保留 Host、Origin 和 WebSocket Upgrade，勿在明文上游伪造 HTTPS。禁止在同一管理主机名其他端口运行不受信任的服务，Cookie 不按端口隔离。禁用对管理请求的报文采集，避免在代理日志中记录 Authorization、Cookie、Set-Cookie。

## 会话边界与验证

- `POST /mockserver/session` 只在 HTTPS 同源下用原生 Basic 建立会话。`GET` 验证状态，`DELETE` 注销。写入会话要求 `X-MockServer-Session: 1`，Cookie 鉴权的管理写入和 WebSocket 握手要求严格匹配 Origin。管理脚本仍可通过 HTTPS 直接提交原生 Basic。无浏览器 Basic 质询。
- 会话 ID 为 32 字节随机值。浏览器仅持有 Secure、HttpOnly、SameSite=Strict、Path=/ 的主机 Cookie。服务端保存已验证的身份和作用域，绝对有效期默认为 1800 秒，可设为 1 至 86400 秒。每实例最多 1024 个会话，每会话最多 32 条管理连接。到期或注销使旧 Cookie 无效并关闭已绑定的 WebSocket。没有活动连接的过期会话在后续访问或登录时清理。多实例需会话亲和，重启需重新登录。
- 业务调用沿用原始 HTTP 地址和第三方认证参数。管理认证不读取或修改业务的 Authorization、Token、API Key 或签名。需要匹配这些参数时在业务规则里显式配置。不要为业务启用额外的 Data Plane 鉴权。
- 本地执行下列测试需要 Node 22、Edge 和已安装的前端依赖。端到端脚本只启动随机回环端口的独立 Java 进程，临时用户与证书单独生成，无需真实管理员口令。测试覆盖错误密码、刷新、退出、过期、WSS 断开、旧 Cookie 重放、跨域拒绝、规则增删改查及业务头和签名的原值匹配。

```powershell
Push-Location mockserver-ui
try {
  npm ci
  npm run test -- --run src/__tests__/DashboardSession.test.tsx src/__tests__/AppBar.test.tsx
} finally { Pop-Location }
$env:NODE_PATH = (Resolve-Path mockserver-ui/node_modules).Path
node scripts/test-dashboard-session.cjs $jar
```

升级上游时重点检查 `HttpState` 统一鉴权与提前匹配、`HttpRequestHandler`、`DashboardHandler`、`ControlPlaneWebSocketUpgradeGate` 四处接入点，再运行回归测试。需要临时禁用浏览器登录时只撤掉两个 dashboardSession JVM 参数，保留官方 Basic 和 TLS 配置以继续保护管理端。
