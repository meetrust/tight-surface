# Tight Surface 本地站点

本目录与同版的 `design-system/`、`skill/` 和 `tools/control-contract/reference/` 一起使用。需要 Python 3、Node.js 与 npm，本版构建使用 Node 24.4.1、npm 11.21.3。以下命令从完整仓库根执行。

已按锁准备依赖时可跳过安装。首次安装在干净的本地副本运行，`npm ci` 会重建对应的 `node_modules`。

```sh
npm ci --prefix tools/control-contract/reference --ignore-scripts --no-audit --no-fund
npm ci --prefix site --ignore-scripts --no-audit --no-fund
```

生成静态文件并在本机回环预览。示例用 Web Crypto、模块和 Worker，需要通过本地 HTTP 打开。

```sh
ASTRO_TELEMETRY_DISABLED=1 npm run build --prefix site
python3 -m http.server 4186 --bind 127.0.0.1 --directory site/dist
```

并发扫描多页时，请另用下列命令启动同一服务器，扩大连接等待队列。检查网络失败和资源响应，页面检查本身无法证明脚本和样式都已加载。

```sh
python3 -c 'import runpy, socketserver; socketserver.TCPServer.request_queue_size=64; runpy.run_module("http.server", run_name="__main__")' 4186 --bind 127.0.0.1 --directory site/dist
```

在 <http://127.0.0.1:4186/> 选择「试试空间标尺」，切换 `sp-2` 和 `sp-5`，对照「快速上手」的反例和「契约与质量」中的诊断。在设计图册中调节六片光圈的单程时长并试播，进入「交互与动效」查看速查、长文定位、首屏渐显、抽屉、关系图、图表与异步报告。在「Agent 界面模式」检查本地样本，审查步骤使用标明来源的合成回放。按 Ctrl+C 停止预览。

[构建脚本](build-specs.py)将 28 份组件规范和许可打成 ZIP。在「组件索引」可一次下载全部规范，解压后各文件与单份下载内容一致。浏览器可能限制短时间的连续下载，请在下载列表中核对结果。

Astro 生成八组文档，首页的测量示例按需加载 React。示例通过 [examples.mjs](examples.mjs) 调用同版参考工程的 Vite 配置，产物在 `site/dist/examples/`。两份站点 PNG 对照各有 Night 和 Day 版本，来自「快速上手」同一夹具切换间距后在 320 × 844 下的局部截图。许可见 [根目录](../LICENSE)、[文档许可](../LICENSE-DOCS.md) 和构建产物中的 `notices.txt`、`examples/dependencies.md`。

站点仅用于本地试用，构建不执行契约检查。检查方法见 [项目指令](../AGENTS.md)、[QA](../design-system/qa.md) 和 [交互参考](../tools/control-contract/reference/interaction-lab/README.md)。
