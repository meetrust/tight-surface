# TS-P02 独立复现

从交验 Git Bundle 克隆候选后，用交验索引核对候选 Commit、Tree、父链和 Bundle SHA-256。下列命令在候选仓库根目录执行。准备一个在仓库外的绝对输出目录，原始结果包含运行所用的检查参数、视口、实际主题和浏览器版本。

## 锁定环境

| 路径 | 宿主 | 运行时及驱动 | Chromium | WebKit |
| --- | --- | --- | --- | --- |
| Content 核心、完整夹具、CLI | macOS 27.2.1（26B131），arm64 | Node 24.4.1，npm 11.21.3，Playwright 1.65.1 | 159.0.8154.6，revision 1255 | 27.2，revision 2388 |
| 受保护 Surface、参考实现实测轮滚 | 同上 | Python 3.13.3，`tools/surface/requirements.txt` 中的 Playwright 1.65.1 | 158.0.8127.18，revision 1254 | 27.2，revision 2388 |
| 总控独立原件 | Linux Debian 13 | Python Playwright 1.57.0-beta-1764944708000 | 144.0.7559.96 | 未执行 |

Content 与 Surface 的 Playwright 包属不同发行渠道，分别记录实测 Chromium 版本。独立原件的精确 Linux 环境与固定候选的精确本地交验环境是两条复现路径。跨环境比较时保留同一输入和实际运行记录。系统、字体、浏览器构建与子像素舍入都可能影响几何坐标。

Content 核心锁在 `tools/content/package-lock.json`。三参考框架的锁在 `tools/content/fixtures/adapters/package-lock.json`。根目录 `package-lock.json` 与 `tools/surface/requirements.txt` 属受保护 Surface 配置。`playwright-core/browsers.json` 随 `npm ci` 安装，由锁定包提供声明的 revision，个别宿主系统有 revision 覆盖。核对浏览器实际启动后的版本，再归入精确环境证据。

```sh
export TS_EVIDENCE_OUT=/absolute/path/to/ts-p02-output
mkdir -p "$TS_EVIDENCE_OUT"
export PLAYWRIGHT_BROWSERS_PATH="$TS_EVIDENCE_OUT/node-browsers"
node --version
npm --version
npm ci --prefix tools/content
npm exec --prefix tools/content -- playwright install chromium webkit
```

Linux 缺少浏览器系统依赖时，按 Playwright 安装器输出补齐操作系统依赖后记录环境。macOS 如果拒绝浏览器注册 Mach port，记录启动错误和宿主沙箱限制，再在允许浏览器进程启动的本地环境执行同一命令。启动失败没有测量结论。

## 最小输入与完整门禁

各问题的永久夹具位于 `tools/content/fixtures/`。独立原件的浏览器反例可按问题或 Fixture ID 复放。默认测量全部原始输入及两种浏览器。替换 `--case` 为 `TS-P02-R01`、`TS-P02-R02`、`TS-P02-R03` 或 `TS-P02-R04` 可独立定位问题。用 `--original` 指定独立原件可同时确认原件 SHA-256 和原始返回值。用 `--repository` 指定首轮检出，搭配 `--expect reviewed` 可重现首轮实际状态。最小入口不依赖参考应用构建。

```sh
node tools/content/fixtures/independent-review/replay.mjs --case TS-P02-R04 --engine chromium \
  --output "$TS_EVIDENCE_OUT/original-r04-chromium"
node tools/content/fixtures/run.mjs --group remediation-data --engine chromium \
  --output "$TS_EVIDENCE_OUT/r04-chromium"
node tools/content/fixtures/check-gate.mjs --case R05-default-required-filtered \
  --output "$TS_EVIDENCE_OUT/r05-default-required-filtered"
node tools/content/fixtures/check-gate.mjs --output "$TS_EVIDENCE_OUT/cli-gate"
```

正式 Content CLI 可用 `node tools/content/cli.mjs --profile /absolute/path/to/profile.json --out /absolute/path/to/report.json`。目标 `file` 和快照 `path` 都按 profile 文件所在目录解析，后续裁决须检查报告中的必需项覆盖和原始证据。`--rule` 属诊断范围，结果记录实际运行和未完成的必需检查。完整门禁使用完整 profile 和默认浏览器路径。

## 完整夹具与跨框架测量

```sh
npm ci --prefix tools/content/fixtures/adapters
npm run build --prefix tools/content/fixtures/adapters
node tools/content/fixtures/run.mjs --output "$TS_EVIDENCE_OUT/full-fixtures"
```

完整矩阵包括 native、React + Kumo、React + Base UI，以及 Chromium 和 WebKit 的实际 Day/Night 状态，覆盖 320px 和 1440px。夹具预期包含故意触发的阻断、适用性和缺证状态。`coverage.json` 的 `unexpected` 核对夹具实测与手写预期。`raw.json` 保留每项测量和视图证据。

```sh
python3.13 -m venv "$TS_EVIDENCE_OUT/surface-python"
. "$TS_EVIDENCE_OUT/surface-python/bin/activate"
export PLAYWRIGHT_BROWSERS_PATH="$TS_EVIDENCE_OUT/python-browsers"
python -m pip install -r tools/surface/requirements.txt
python -m playwright install chromium webkit
python tools/content/fixtures/adapters/capture-adapters.py \
  tools/content/fixtures/adapters/dist "$TS_EVIDENCE_OUT/adapter-input"
```

`capture-adapters.py` 记录窄屏 Day 取样中的浏览器真实 Wheel 及可信事件，和规则本身的程序化几何测量分别保存。证据包 `reproducibility/native-keyboard.py` 接收固定检出的绝对路径，用同一 Python 环境单独复测原生键盘。Chromium 原生键盘推进和 WebKit 27.2 键盘未推进的原始结果、历史记录均保存在证据包。旧 WebKit 26.0 rev2248 在特定消费页崩溃是独立的兼容性依赖。上述两条 WebKit 记录均保留各自的环境和范围。

## 浏览器路径诊断

```sh
TS_CONTENT_CHROMIUM_EXECUTABLE=/absolute/path/to/chromium \
  node tools/content/fixtures/run.mjs --group remediation-data --engine chromium \
    --output "$TS_EVIDENCE_OUT/diagnostic-chromium"
```

WebKit 使用 `TS_CONTENT_WEBKIT_EXECUTABLE`，值应为与驱动兼容的 Playwright WebKit 启动器（macOS 通常为 `pw_run.sh`）。报告写入可执行文件路径、实际浏览器版本和启动细节。覆盖路径的运行属于替代环境诊断，正式门禁保留未通过状态。以默认路径且核验实际浏览器版本、revision 和锁定依赖的运行构成精确环境完整重跑。

## 受保护 Surface 回归

以上 Python 环境激活后，在候选根目录执行。

```sh
npm ci
npm run check
python -B tools/surface_contract_test.py --browser chromium \
  --out "$TS_EVIDENCE_OUT/surface-chromium.normalized.json" --raw-out "$TS_EVIDENCE_OUT/surface-chromium.raw.json"
python -B tools/surface_contract_test.py --browser webkit \
  --out "$TS_EVIDENCE_OUT/surface-webkit.normalized.json" --raw-out "$TS_EVIDENCE_OUT/surface-webkit.raw.json"
python -B tools/surface/capture_cli_evidence.py --output "$TS_EVIDENCE_OUT/surface-strict-cli.raw.json"
python -B tools/surface_integrity_test.py
```
