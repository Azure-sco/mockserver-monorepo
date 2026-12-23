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

登录页和控制台共用右上角的主题切换按钮。主题偏好保存在当前控制台来源的 `mockserver-theme` 中，只存 `dark` 或 `light`，默认深色。浏览器禁止本地存储时可在当前页面切换，刷新后恢复默认。首次使用默认进入 Mock 规则列表，已有链接和上次访问的页面优先。按 `/` 搜索，点击接口看详情。规则 ID 默认显示前 8 位，悬停查看完整值，点击复制。右侧「…」可编辑、复制、预览匹配或删除。新建规则会打开右侧抽屉，高级模式提供完整配置。导出复用资源库的导出工具，默认导出服务器的全部规则。实时列表受服务器推送上限约束，超出上限时可按需加载全量快照。保存或删除成功后自动切回实时列表，取消编辑时保留快照。左侧可直接进入规则、运行面板、请求记录和场景。展开「更多功能」可浏览所有分类。「系统工具」包含快捷键、运行模式、自动滚动和清空操作。清空与重置会影响整台服务器。桌面可通过左上角按钮收起侧栏，悬停或聚焦按钮可查看说明。窄屏通过左上角按钮打开导航抽屉。

登录页由 `vite.login.config.ts` 单独打包，不依赖受保护的 Dashboard 资源。共享配色和偏好在 `src/lib/appearance.ts` 中维护。修改后按根目录说明验证最终 JAR 的登录、主题切换、刷新、退出与会话过期。
