# MockServer 管理后台

React 与 TypeScript 源码位于 `src/`。Maven 构建 Netty 模块时，Vite 会打包 Dashboard 和登录页，生产部署只需一个可执行 JAR。账号、证书和数据目录的配置见[项目说明](../README.md)。

## 本地开发

使用 Node.js 22.22.2 以上的 22.x 版本和 npm 10 以上版本。在本目录运行以下命令。

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

`npm run dev` 在 `http://localhost:3000/mockserver/dashboard/` 提供开发页面，默认将管理请求代理到 `http://localhost:1080`。通过 `MOCKSERVER_URL` 可指定独立开发实例。请勿将开发代理指向共享环境。验证登录、HTTPS 和 WebSocket 请用集成构建的 JAR。

中文构建使用 `VITE_MOCKSERVER_DASHBOARD_LOCALE=zh-CN`，只对打包命令设置。常规自动化测试使用默认英文。

## 测试依赖

- 规则样本来自 `mockserver/mockserver-core/src/test/resources/test-fixtures/expectations`，测试同时读取该模块的 JSON Schema。请保留前后端同级结构。
- Node 代码生成测试使用 `test-fixtures/node/mockServer.d.ts` 的上游类型声明。Rust 代码示例的兼容版本固定在本目录 `package.json` 的 `rustClientVersion`。同步上游后检查两者是否需要更新。
- 三项可选的 Python、Ruby 代码生成等价性测试需要对应解释器和上游 SDK。将 `MOCKSERVER_SDK_ROOT` 指向包含 `mockserver-client-python/` 和 `mockserver-client-ruby/` 的上游检出目录即可启用，默认查找本仓库根目录。常规构建和其余测试无需外部 SDK。
- 执行 `npm run test:e2e` 之前，先按根目录说明构建英文 JAR，安装 Playwright Chromium。测试通过 `mockserver-netty/target/*-jar-with-dependencies.jar` 启动隔离实例，也可用 `E2E_MS_JAR` 指定绝对路径。测试会清空目标规则和请求记录。默认仅启动本机独立测试进程，端口 1084、1114、1116 须空闲。不要设置 E2E_EXTERNAL_SERVER 或显式指向已有业务实例。仅运行中文界面冒烟测试时，指定中文 JAR 并设置 E2E_DASHBOARD_LOCALE=zh-CN，执行 npm run test:e2e -- --grep @dashboard-locale。

## 主题与登录页

登录页和控制台共用右上角的主题切换按钮。主题偏好保存在当前管理域名的 `mockserver-theme` 中，只存 `dark` 或 `light`，默认深色。浏览器禁止本地存储时可在当前页面切换，刷新后恢复默认。窄屏用导航菜单切换视图，通过工具栏按钮展开工作区、设置和退出登录。

登录页由 `vite.login.config.ts` 单独打包，不依赖受保护的 Dashboard 资源。共享配色和偏好在 `src/lib/appearance.ts` 中维护。修改后按根目录说明验证最终 JAR 的登录、主题切换、刷新、退出与会话过期。
