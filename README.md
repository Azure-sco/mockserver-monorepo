# MockServer 内网联调服务

基于 [MockServer](https://github.com/mock-server/mockserver-monorepo) 的内部版本，供团队共享 HTTP Mock 规则、查看请求记录和联调接口。React 管理页和 Java 服务分别开发，由 Maven 构建为一个可执行 JAR。部署不需要前端服务器、Node.js 或数据库。

## 架构与目录

```mermaid
flowchart LR
    A[管理员浏览器] -->|HTTPS / WSS| H[同一域名与端口 · localhost:1080]
    B[业务调用方] -->|HTTP 或 HTTPS| H
    H --> N[Java 17 · Netty 路由分流]
    N -->|管理路由| C[认证与管理 API]
    C --> U[React 中文控制台]
    C --> F[外部 BCrypt 用户文件]
    N -->|业务请求| M[请求匹配与响应]
    C --> R[内存规则与请求记录]
    M --> R
    R -->|规则持久化| J[外部 expectations.json]
```

| 路径 | 职责 |
| --- | --- |
| `mockserver/` | Maven 父工程、Wrapper、构建检查和配置参考 |
| `mockserver/mockserver-netty/` | 服务入口、HTTP、TLS、WebSocket、前端资源与 JAR 组装 |
| `mockserver/mockserver-core/` | 规则引擎、请求记录、认证、持久化和前后端共用的测试样本 |
| `mockserver/mockserver-client-java/`、`mockserver/mockserver-async/` | Netty 服务实际使用的 Java 客户端与异步协议支持 |
| `mockserver/mockserver-testing/`、`mockserver/mockserver-integration-testing/` | 单元测试与集成测试共用设施 |
| `mockserver/scripts/`、`mockserver/docs/` | 账号管理、浏览器回归、测试诊断和 [OpenAPI 契约](mockserver/docs/mockserver-openapi.yaml) |
| [mockserver-ui/](mockserver-ui/README.md) | React、TypeScript、Vite、Vitest 和 Playwright |

## 1. 统一打包

安装 JDK 17 并设置 `JAVA_HOME`。首次构建需要访问 Maven、Node 和 npm 仓库或相应内部镜像。Wrapper 固定 Maven 版本，Netty 构建会下载指定的 Node 22、执行 `npm ci` 和 Vite 构建、嵌入静态资源并校验 JAR。请从仓库根目录开始并保留前后端同级结构。

Windows 使用 PowerShell 7。按本机路径设置 JDK，尤其注意 PATH 上可能有旧 Java。

```powershell
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-17.0.20'
$java = Join-Path $env:JAVA_HOME 'bin\java.exe'
Push-Location mockserver
try {
    .\mvnw.cmd -T 2 clean package '-DskipTests' '-DskipITs'
    if ($LASTEXITCODE) { throw '打包失败' }
} finally { Pop-Location }
$jar = (Get-Item 'mockserver/mockserver-netty/target/mockserver-netty-*-jar-with-dependencies.jar').FullName
```

Linux 或 macOS 在根目录执行 `(cd mockserver && ./mvnw -T 2 clean package -DskipTests -DskipITs)`。以上为快速打包，提交前请运行下方测试。默认打包中文控制台，英文回归时可追加 `-Dmockserver.dashboardLocale=en`。

## 2. 本机初始化与启动

以下命令在同一 PowerShell 会话中执行。运行目录在仓库外。已有实例占用 1080 时，请将端口统一换成空闲端口，并为不同实例使用独立运行目录。

```powershell
$homeDir = Join-Path $env:LOCALAPPDATA 'MockServer/internal-dev'
$auth = Join-Path $homeDir 'auth'
$rules = Join-Path $homeDir 'expectations.json'
$port = 1080
New-Item -ItemType Directory -Force $homeDir | Out-Null
if (!(Test-Path $rules)) { Set-Content -LiteralPath $rules -Value '[]' -Encoding utf8NoBOM }
if (!(Test-Path "$auth/users.txt")) {
    & $java -cp $jar mockserver/scripts/DashboardSetup.java $auth admin --local-cert
    if ($LASTEXITCODE) { throw '账号或证书初始化失败' }
}
```

在终端的 `New password` 提示下输入密码。没有默认密码。首次使用 `--local-cert` 会生成有效期 90 天的自签名证书。可用 `& "$env:JAVA_HOME/bin/keytool.exe" -printcert -file "$auth/tls.crt"` 核对证书指纹。本地证书仅供开发，不会自动加入系统信任库。

```powershell
$origin = "https://localhost:$port"
$options = @(
    '-Dmockserver.localBoundIP=127.0.0.1'
    "-Dmockserver.dashboardSessionOrigin=$origin"
    "-Dmockserver.controlPlaneCorsAllowOrigin=$origin"
    '-Dmockserver.controlPlaneBasicAuthenticationRequired=true'
    "-Dmockserver.controlPlaneBasicAuthenticationUsersFile=$auth/users.txt"
    "-Dmockserver.privateKeyPath=$auth/tls.key"
    "-Dmockserver.x509CertificatePath=$auth/tls.crt"
    "-Dmockserver.certificateAuthorityCertificate=$auth/tls.crt"
    "-Dmockserver.initializationJsonPath=$rules"
    "-Dmockserver.persistedExpectationsPath=$rules"
    '-Dmockserver.persistExpectations=true'
    '-Dmockserver.failOnInitializationError=true'
    '-Dmockserver.attemptToProxyIfNoMatchingExpectation=false'
    '-Dmockserver.dashboardAnalyticsEnabled=false'
)
Push-Location $homeDir
try { & $java @options -jar $jar run -p $port } finally { Pop-Location }
```

1. 访问 [登录页](https://localhost:1080/mockserver/login)，用刚创建的账号进入 [控制台](https://localhost:1080/mockserver/dashboard/)。
2. 在 Mock 规则页面新建 `GET /hello`，设置响应状态码 `200`、正文 `hello` 并保存。新实例的规则表初始为空。
3. 在控制台试发，或执行 `curl.exe http://localhost:1080/hello`。返回 `hello` 后在请求记录中查看匹配结果。试发会真正调用接口，可能消耗规则次数。
4. 重启同一实例再请求一次，确认规则恢复。就绪检查使用 `GET /mockserver/ready`。示例关闭了未命中时自动代理的行为，未命中通常返回 404。

## 3. 账号与安全边界

新增账号和改密都在仓库根目录执行。每条命令均单独提示输入密码。

```powershell
& $java -cp $jar mockserver/scripts/DashboardSetup.java $auth tester
& $java -cp $jar mockserver/scripts/DashboardSetup.java $auth admin --replace
```

外部 `users.txt` 每行包含用户名、BCrypt 哈希及可选作用域，使用冒号分隔。脚本使用官方 BCrypt，成本 12，密码最长 72 个 UTF-8 字节。删除账号时移除对应行并保留至少一个管理员。**变更后重启实例**，原会话和管理 WebSocket 会失效。默认未开启角色划分，应只给可信管理员发放账号。需要分级时配置原生 `controlPlaneAuthorizationEnabled` 和 `controlPlaneScopeMapping`，先验证作用域与权限。

默认使用一个域名、一个端口。与 [官方控制台入口](https://www.mock-server.com/mock_server/mockserver_ui.html) 一样，管理路径和 Mock 接口共用监听器。URL 中的协议决定是否加密，管理页面仅通过 HTTPS/WSS 访问。

| 用途 | 本机示例 | 访问要求 |
| --- | --- | --- |
| 登录与控制台 | `https://localhost:1080/mockserver/login`、`/mockserver/dashboard/` | 仅登录页及其静态资源允许匿名访问 |
| 管理 API | `https://localhost:1080/mockserver/expectation` | 原生 Basic 或有效会话，写操作校验来源 |
| 管理 WebSocket | `wss://localhost:1080/_mockserver_ui_websocket`、`/_mockserver_callback_websocket` | 浏览器校验来源及会话 |
| 健康检查 | `http://localhost:1080/mockserver/ready` | 沿用原生探针 |
| 业务 Mock | `http://localhost:1080/hello` 或 `https://localhost:1080/hello` | 无需管理凭证，按规则处理业务请求头 |

**路由边界**。保留 `/mockserver`、`/mockserver/**`、`/_mockserver_*` 和官方按方法识别的管理别名。不要在这些路径定义业务规则。其余请求由业务规则决定是否匹配 Authorization、Token、API Key、签名等参数。控制台「试一试」默认使用当前 HTTPS 地址，省略浏览器凭据，不自动跟随重定向，不需要为同源请求开 CORS。

**会话与内容隔离**。登录复用原生 Basic 和 BCrypt。服务端内存会话默认有效期 1800 秒，可用 `-Dmockserver.dashboardSessionSeconds` 调整。浏览器仅在上述管理路径携带 Secure、HttpOnly、SameSite=Strict 的会话 Cookie。退出或过期后需重新登录。共享 HTTPS 地址上的普通 Mock 响应附加 CSP 沙箱，限制页面脚本和 Service Worker，保留业务 Cookie，禁止覆盖管理 Cookie。适用于可信团队的接口联调。需要在浏览器执行自定义 HTML/JS 的场景请继续使用独立业务域名。不要在同一主机的其他端口部署不受信任的内容。

## 4. 企业内网单实例部署

将标准可执行 JAR 放到 `/opt/mockserver/server.jar`。使用专用服务账号、JDK 17、受信任的服务器证书和独立可写数据卷。在受控终端用 `java -cp /opt/mockserver/server.jar mockserver/scripts/DashboardSetup.java /etc/mockserver/auth admin` 初始化账号，省略 `--local-cert`。脚本只在账号维护时需要。把用户文件、证书和 PKCS#8 PEM 私钥只读挂载给运行进程，签发 CA 只提供公钥证书。

示例只需一个 DNS 名指向服务。按环境替换域名、端口、证书和数据路径。先创建数据目录，**仅在首次部署且文件不存在时**用 `[]` 初始化规则文件。启动参数放在 `-jar` 之前。

```sh
cd /var/lib/mockserver || exit 1
java -Dmockserver.dashboardSessionOrigin=https://mock.example.com:1080 \
  -Dmockserver.controlPlaneCorsAllowOrigin=https://mock.example.com:1080 \
  -Dmockserver.controlPlaneBasicAuthenticationRequired=true \
  -Dmockserver.controlPlaneBasicAuthenticationUsersFile=/etc/mockserver/auth/users.txt \
  -Dmockserver.privateKeyPath=/etc/mockserver/auth/tls.key \
  -Dmockserver.x509CertificatePath=/etc/mockserver/auth/tls.crt \
  -Dmockserver.certificateAuthorityCertificate=/etc/mockserver/auth/issuer.crt \
  -Dmockserver.initializationJsonPath=/var/lib/mockserver/expectations.json \
  -Dmockserver.persistedExpectationsPath=/var/lib/mockserver/expectations.json \
  -Dmockserver.persistExpectations=true -Dmockserver.failOnInitializationError=true \
  -Dmockserver.attemptToProxyIfNoMatchingExpectation=false \
  -Dmockserver.dashboardAnalyticsEnabled=false -Dmockserver.logLevel=WARN \
  -jar /opt/mockserver/server.jar run -p 1080
```

- `dashboardSessionOrigin` 和 `controlPlaneCorsAllowOrigin` 统一填写浏览器实际使用的 HTTPS Origin，只含协议、主机与非默认端口。证书 SAN 覆盖该主机。网关保留 Host、Origin、WSS 升级和到后端的 TLS。限制管理路径和出站网络访问，不要全局放开跨域。
- **从双域名迁移**。退出旧控制台，备份 JAR 和外部配置。指向现有业务域名，删除 `dashboardDataOrigin`，保留原账号、证书和规则挂载，重启后从新地址登录。若沿用原管理主机，请先清除旧站点 Cookie。原有本地证书已包含 localhost 时无需重新生成。旧部署显式配置不同主机的 `dashboardDataOrigin` 仍可保留双域名隔离。回滚时同时恢复原 JAR 与原启动参数。
- `initializationJsonPath` 用于启动加载，`persistedExpectationsPath` 用于保存规则。备份规则文件与外部认证目录，禁止多实例同时写同一文件。配置文件和持久化目录不随 JAR 替换。请求历史默认保存在内存中，按负载设置 `maxLogEntries` 和 `maxExpectations` 并监控堆占用。测试数据应脱敏。
- 上线前检查就绪接口、匿名管理请求拒绝、已登录 WSS、业务规则命中和重启恢复。升级前保留原 JAR 和数据备份，回滚时恢复兼容的版本和数据。

## 5. 验证与维护

- Java 单元测试在 `mockserver/` 执行 `./mvnw -T 2 clean test`。集成测试运行 `./mvnw -T 2 clean verify`，部分用例需要 Docker、Bash 或特定网络环境。HTTP/3 扩展 JAR 在集成测试阶段生成。
- 前端按 [前端说明](mockserver-ui/README.md) 使用 Node 22 和 npm 10 以上执行 `npm ci`、`npm run lint`、`npm run typecheck`、`npm test`。不要对英文断言的测试设置中文环境变量。
- 安装前端依赖和 Edge 后，回仓库根目录执行 `node mockserver/scripts/test-dashboard-session.cjs "$jar"`。脚本在独立临时目录和随机回环端口创建测试用户，覆盖登录、CSRF、WSS、规则管理、试发、第三方请求头、退出、过期和重启恢复。不会连接现有 1080 实例。
- 已有部署可沿用外部账号、证书和规则文件。原 `scripts/DashboardSetup.java` 等运维脚本现位于 `mockserver/scripts/`。同步上游时保留 Maven 模块边界、[测试契约](mockserver/docs/mockserver-openapi.yaml)及 [Apache 2.0 许可证](LICENSE.md)。
