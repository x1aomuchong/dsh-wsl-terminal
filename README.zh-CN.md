# DeepSeek Harness 的 WSL 终端插件

[English](README.md) | 简体中文

[![npm version](https://img.shields.io/npm/v/dsh-wsl-terminal?color=0f766e)](https://www.npmjs.com/package/dsh-wsl-terminal)
[![License: MIT](https://img.shields.io/badge/license-MIT-0f766e.svg)](LICENSE)
[![DSH](https://img.shields.io/badge/DSH-%5E0.4.0--rc.1-0f766e.svg)](#环境要求)

为 **Windows 侧的 DeepSeek Harness（DSH）** 提供一个真正可用的 WSL 工作台：左侧栏入口、Windows / WSL 文件系统一键切换，以及让代理在 WSL 中运行 Linux 命令、读写 WSL 文件、维护持久 bash 会话的工具。WSL 模式下，DSH 自己的工作区列表和新会话也会跟随你的 WSL 项目目录。

![WSL 终端演示：打开工作台，应用 WSL 模式，DSH 自动切到 WSL 工作区](docs/assets/demo.zh-CN.gif)

## 为什么用它

- **在 Windows 侧的 DSH 里使用 Linux 工具链**：通过 `wsl_exec` 运行 WSL 中安装的 `node`、`npm`、`python3`、`git`、`gcc`、`make` 等命令。
- **项目留在合适的位置**：可以处理 Windows 项目（WSL 通过 `/mnt/<盘符>/...` 访问），也可以切换到完全存放在 WSL 内的项目。
- **会话跟随项目**：应用 WSL 设置时，插件使用 WSL 根目录的 `\\wsl.localhost\<发行版>\...` 视图创建或复用名为 `WSL · <文件夹名>` 的 DSH 工作区，切换到该工作区并打开一个空白会话。
- **持久终端与文件工具**：`wsl_terminal` 为构建、REPL 和调试器保留交互式 bash 会话；`wsl_fs` 在 WSL 内读取、写入、编辑和列出文件。
- **零运行时依赖**：纯 ESM + 浏览器模块，不需要构建步骤，也没有 npm 依赖。
- **无遥测**：插件不添加分析统计，也不自行发起网络请求。

## 环境要求

- Windows 10 或 11，启用 WSL 2 并至少安装一个发行版（例如 Ubuntu 24.04）。
- DeepSeek Harness 的版本满足 `engines.dsh` 的 `^0.4.0-rc.1`（已在 DSH `0.4.0-rc.1` Windows Desktop 上测试）。
- DSH profile 具备标准的工作区、存储和子进程服务。工作台还使用 DSH 工作区服务把左侧工作区同步过去；没有该服务时，除工作区同步外的功能仍可使用。

在 PowerShell 中检查 WSL：

```powershell
wsl --status
wsl -l -v
wsl -d Ubuntu-24.04 -- bash -lc "node --version; python3 --version"
```

## 安装

### 从 npm 安装（推荐）

1. 打开 DSH 左侧栏的 **插件（Plugins）** 页面。
2. 点击 **添加插件（Add plugin）**，输入包名 `dsh-wsl-terminal`，确认安装。
3. 保持该 bundle 启用。左侧栏会出现 **WSL 终端** 入口；点击进入 **WSL 工作台**。

需要固定版本时，可输入 `dsh-wsl-terminal@1.0.0`。

### 从源码安装

```powershell
git clone https://github.com/x1aomuchong/dsh-wsl-terminal.git
cd dsh-wsl-terminal
node --test test/*.test.mjs
```

然后在 DSH 中选择 **插件 → 添加插件**，输入克隆目录的绝对路径。DSH 会以本地链接方式安装，源码改动在 profile 重新组合时生效。

### 通过 Discover 安装（实验性插件索引）

1. 在 **插件** 页面打开 **实验性插件（Experimental plugins）**，启用 **自定义插件索引（Custom plugin indexes）**。
2. 打开新增的 **Discover** 标签页，选择 **添加索引源（Add index source）**，输入：
   ```
   https://x1aomuchong.github.io/dsh-wsl-terminal/index.json
   ```
3. 搜索 **WSL Terminal**，打开详情页并安装列出的版本。

DSH 不自带官方索引；Discover 只列出你自己添加的索引源。本仓库的索引由插件作者维护，安装前请核对确认框里的来源。

## 快速上手

1. 点击左侧栏的 **WSL 终端**。工作台会显示 WSL 发行版、探测到的 Linux 工具、当前生效的 DSH 工作区以及安全边界。
2. 在 **环境与工具链** 中选择 WSL 发行版和文件系统模式，填写对应的根目录，然后点击 **应用设置**。
3. DSH 会保存设置并切换到该根目录对应的工作区。WSL 模式下会打开一个属于 `WSL · <文件夹名>` 的空白会话；会话目录是这个 WSL 根目录的 `\\wsl.localhost\...` 视图。
4. 直接让代理在项目中工作，例如：

   > 这个项目在 WSL 里。请用 `wsl_fs` 查看 `package.json`，补一个小测试，用 `wsl_exec` 运行 `npm test` 并修复失败。

5. 工作台底部的 **Linux 工具链终端** 适合快速执行 `node --version`、`python3 --version` 等一次性命令。需要交互式终端时，让代理使用 `wsl_terminal`。

![WSL 工作台：WSL 文件系统模式、探测到的工具以及已同步的 DSH 工作区](docs/assets/workbench.webp)

## 工作原理

| | Windows 文件系统模式 | WSL 文件系统模式 |
|---|---|---|
| 项目文件位置 | Windows，例如 `D:\work\app` | WSL 内部，例如 `/home/you/app` |
| DSH 内置 `read` / `write` / `edit` | 继续使用 Windows 路径 | 在 WSL 路径上不可靠，请使用 `wsl_fs` |
| Linux 工具链访问方式 | 通过 `/mnt/d/work/app` | 直接访问 WSL 根目录 |
| 工作台命令默认目录 | 配置的 Windows 根目录 | 配置的 WSL 根目录 |
| 代理调用 `wsl_exec` 的默认目录 | 调用会话的 Windows 目录映射到 `/mnt/<盘符>` | 配置的 WSL 根目录 |
| 持久终端默认目录 | 会话目录映射到 `/mnt`，或配置的 Windows 根目录 | 配置的 WSL 根目录 |
| 创建或复用的 DSH 工作区 | Windows 根目录对应的工作区（例如 `dsh-wsl-terminal`） | 使用根目录 UNC 视图的 `WSL · <文件夹名>` |

修改对当前 DSH profile 全局生效，并会立即更新之后请求中给代理的 WSL 使用规则。工作台表单只有点击 **应用设置** 后才生效；每 7 秒一次的状态轮询不会覆盖尚未保存的编辑。手动刷新状态或应用设置时会重新探测 WSL 连接健康度。

### 工作区同步

- 应用设置时，通过 DSH 的 `workspaceRegistry.create` 创建或复用当前根目录对应的工作区。
- WSL 模式下，工作区路径是根目录的 Windows 视图 `\\wsl.localhost\<发行版>\...`，标题为 `WSL · <文件夹名>`。插件还会确保浏览器端的工作区列表知道这个工作区，然后直接打开它，所以左侧工作区和新的空白会话会立即归位。
- 切回 Windows 模式会重新打开配置的 Windows 工作区。
- 每个根目录保留一个工作区记录。更换根目录时不会自动删除旧的 `WSL · ...` 工作区，可以在 DSH 的工作区菜单中管理。
- 如果工作区创建失败，或者 profile 没有工作区服务，模式与根目录设置仍会保存；工作台会显示同步错误，而不是回滚设置。
- UNC 路径仅用于工作区身份和会话目录。**DSH 原生的 Windows 文件工具、Windows shell 和差异视图在 WSL 路径上并不可靠；实际读写、构建和测试仍应使用 `wsl_fs`、`wsl_exec` 和 `wsl_terminal`。**

![DSH 左侧工作区列表选中 WSL · xiaomuchong，并打开空白会话](docs/assets/workspace.webp)

## 代理工具

| 工具 | 作用 |
|---|---|
| `wsl_environment` | `action: "get"` 查看当前选择、工具链、DSH 工作区和终端；`action: "set"` 修改并持久化 `mode`、`distro`、`windows_root`、`wsl_root`。 |
| `wsl_exec` | 通过 `bash -lc` 在 WSL 中运行一条命令，返回 stdout、stderr、退出码、耗时与截断标记。可用 `cwd` 覆盖目录，用 `timeout_ms` 设置超时（最长 600000 ms）。 |
| `wsl_fs` | 在 WSL 中执行 `list` / `read` / `write` / `edit` / `stat` / `mkdir`。`write` 会创建父目录；`edit` 默认要求唯一匹配，可设 `replace_all: true`。 |
| `wsl_terminal` | 用 `open` / `send` / `read` / `signal` / `close` / `list` 管理按代理隔离的持久 WSL bash 终端；`open` 返回 `session_id` 和启动输出。 |

插件还会加入随模式变化的 **WSL toolchain** 系统提示段，让模型知道该使用哪套文件工具，以及命令的默认起始目录。

示例提示词：

- “在当前 WSL 工作区创建一个最小 Node.js 项目，补一个测试，用 `wsl_exec` 运行 `npm test`，并总结创建了哪些文件。”
- “项目存放在 WSL 里。用 `wsl_exec` 搜索 `TODO`，用 `wsl_fs` 读取匹配的文件，并提出修改建议。”
- “在这个项目里打开一个持久 WSL 终端，在那里启动开发服务器，并显示最后 50 行输出。”

## 限制与安全边界

- **WSL 命令不受 DSH 的 Windows 沙箱限制。** WSL 命令、通过 `wsl_fs` 调用的 Linux 工具以及持久 WSL 终端都以 WSL 用户权限运行。DSH 的工具审批策略仍然生效，但 Windows 文件系统沙箱无法约束 WSL 内的进程。
- **只读会话会被拒绝。** 只读会话中会拒绝 `wsl_exec`、`wsl_fs` 写入或建目录，以及持久终端。
- **`workspace-write` 只是部分边界。** `wsl_fs` 写入会按工作区路径约束（并允许 `/tmp`），但任意 Linux 命令以及通过符号链接逃逸的写入无法被 Windows 沙箱限制。不要把这一组工具当作运行不可信代码的安全沙箱。
- **输出上限。** `wsl_fs` 读取上限为 2 MiB，不读取二进制文件；`wsl_exec` 默认保留 stdout 与 stderr 各自末尾 64 KiB，并标记截断。
- **面向行的终端。** 持久 WSL 终端使用 `TERM=dumb`，启动时加载 WSL 用户登录环境（`/etc/profile`、`~/.profile` 等），适合 REPL、构建和调试器，不支持全屏 TUI。DSH 进程退出或插件重载后终端会话会消失。
- **Windows 模式依赖 `/mnt` 自动挂载。** 如果 WSL 看不到映射后的目录，应用设置时会给出明确错误。
- **WSL 异常会重试一次。** 遇到 `E_UNEXPECTED` 等错误时，插件会自动重试一次；仍失败时请运行 `wsl --shutdown` 后再试。
- **兼容性。** `engines.dsh` 为 `^0.4.0-rc.1`。DSH 仍处于候选发布阶段；遇到兼容性问题请到 GitHub 反馈。

## 配置

插件行可以接受以下可选默认值。点击 **应用设置** 后，以保存的选择为准。

| 字段 | 默认值 | 说明 |
|---|---|---|
| `mode` | `windows` | `windows` 或 `wsl`。 |
| `distro` | 自动选择第一个已安装发行版 | WSL 发行版名称。 |
| `windowsRoot` | 用户主目录 | 工作台与无会话代理调用使用的 Windows 项目根目录；有会话时 Windows 模式默认跟随会话目录。 |
| `wslRoot` | `~` | WSL 项目根目录，保存时解析为绝对路径。 |
| `maxOutputBytes` | `65536` | 单次命令每个输出流（stdout / stderr）保留的 UTF-8 字节上限。 |
| `commandTimeoutMs` | `120000` | 默认命令超时。 |
| `terminalTimeoutMs` | `30000` | 持久终端单次发送的等待上限。 |
| `terminalIdleSilenceMs` | `2500` | 没有提示符且输出静默多久后，判定为可能空闲。 |
| `terminalStartupTimeoutMs` | `20000` | 持久终端启动超时。 |

选择的模式、发行版与根目录通过 DSH 的 `storage` 后端保存在单元 `wsl_terminal` 中。如果 profile 没有可用存储，工作台会提示设置只在本次运行中保留。

## 故障排查

| 现象 | 可以尝试 |
|---|---|
| 工作台显示 WSL 不可用 | 运行 `wsl -l -v` 和 `wsl --status`；先把发行版启动一次（`wsl -d <发行版>`），然后刷新工作台。 |
| `E_UNEXPECTED` 或其他 WSL 服务错误 | 运行 `wsl --shutdown`，重新打开 WSL，再应用设置。 |
| 提示“WSL 中看不到该 Windows 目录” | 检查 `/etc/wsl.conf` 是否启用 `/mnt` 自动挂载，并确认目录存在。 |
| 左侧工作区未同步 | 查看工作台提示。模式和根目录仍已保存；确认 profile 提供工作区服务，且 `\\wsl.localhost\<发行版>\...` 可访问。 |
| 在 WSL 工作区中内置 `read` / `write` 失败 | WSL UNC 路径上的已知限制，请使用 `wsl_fs`、`wsl_exec` 和 `wsl_terminal`。 |
| 代理终端没有颜色或无法显示 TUI | 持久终端面向行交互（`TERM=dumb`），适合 REPL、构建和调试器。 |

## 开发

```powershell
node --test test/*.test.mjs       # 单元测试
npm pack --dry-run                # 查看发布内容
python scripts/build-demo-assets.py --workbench <workbench.png> --workspace <workspace.png> --out docs/assets
```

仓库结构：

- `index.js`：Host 入口，注册工具、路由、工作区同步与提示段。
- `client.js`：浏览器侧模块，注册左侧栏图标与主面板，不依赖 DSH 客户端 UI 包。
- `lib/manager.js`：共享状态、持久化、校验、DSH 工作区同步、命令与文件操作。
- `lib/terminal-session.js`：`wsl_terminal` 使用的持久 WSL bash 会话。
- `lib/wsl-process.js`、`lib/wsl-path.js`：WSL 进程封装与路径转换。
- `lib/tools.js`、`lib/routes.js`、`lib/guidance.js`：代理工具、工作台 HTTP 路由与模型提示。
- `icon.svg`、`locale/*.json`：图标与中英文显示元数据。
- `scripts/build-demo-assets.py`：从真实 DSH 截图生成 README 截图与演示 GIF，说明见 [scripts/README.md](scripts/README.md)。
- `site/index.json` 与 `.github/workflows/pages.yml`：自建 DSH 插件索引及其 GitHub Pages 部署。

## 参与贡献

欢迎提交 issue 和 pull request：[github.com/x1aomuchong/dsh-wsl-terminal/issues](https://github.com/x1aomuchong/dsh-wsl-terminal/issues)。反馈问题时请附上 DSH 版本、Windows 版本、WSL 发行版，以及工作台或工具的完整报错。

## 许可证

[MIT](LICENSE) © 2026 MuChen Xiao。这是社区插件，不是 DeepSeek 官方发布。
