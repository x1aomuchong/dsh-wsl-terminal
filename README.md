# WSL 终端（DSH 插件）

为 Windows 侧的 DeepSeek Harness（DSH）提供一个带左侧栏入口的 WSL 工作台。代理可以运行 WSL 中的 Linux 命令、读写 WSL 文件、打开持久 WSL bash 会话，并在两种工具链文件系统模式之间切换：

- **Windows 文件系统模式**：项目文件留在 Windows。DSH 内置的 `read` / `write` / `edit` 等文件工具继续使用 Windows 路径；Linux 工具链通过 WSL 的 `/mnt/<盘符>/...` 访问同一目录。`wsl_exec` 默认跟随调用它的会话目录。
- **WSL 文件系统模式**：项目位于 WSL 发行版内部（例如 `/home/you/app`）。文件操作使用 `wsl_fs`，Linux 命令通过 `wsl_exec` 运行，`wsl_terminal` 打开的持久终端默认位于所选 WSL 根目录；DSH 左侧栏会出现对应的 **WSL · 文件夹名** 工作区，应用设置后会直接切换过去。

## 安装

1. 打开 DSH 的 **插件（Plugins）** 页面，选择 **添加插件 / Add plugin**。
2. 选择本地插件目录 `D:\dsh-wsl-terminal`（本目录）。
3. 安装并启用后，左侧栏会出现 **WSL 终端** 入口；点击进入 **WSL 工作台**。

插件要求 DSH `^0.4.0-rc.1`，当前安装版本为 `0.4.0-rc.1`。需要 Windows 上已安装 WSL 2 和至少一个发行版（例如 `Ubuntu-24.04`）。

## 工作台用法

1. 在 **环境与工具链** 中选择 WSL 发行版和文件系统模式，填写对应根目录，然后点击 **应用设置**。保存前插件会实际检查 Windows 目录、WSL 目录，以及 WSL 是否能看见映射后的 Windows 目录；保存成功后会切换到与所选模式、根目录对应的 DSH 工作区。
2. 下方 **Linux 工具链终端** 会在当前生效环境的根目录中通过 `bash -lc` 执行命令，你可以直接输入 `node --version`、`python3 --version` 等命令并查看输出、退出码和耗时。
3. 右侧显示当前生效环境、对应的 DSH 工作区、Linux 工具链探测结果、活动的代理 WSL 会话与安全边界。面板每 7 秒从 Host 读取一次状态；WSL 连接健康度会在手动 **刷新状态** 或应用设置时重新探测，连接胶囊会显示上次探测时间。

修改是全局的（对当前 DSH profile 生效），并且会立即更新之后请求中给代理的 WSL 使用规则。工作台表单中的修改只有点击 **应用设置** 后才生效。

## 工作区同步

- 点击 **应用设置** 后，插件会确保当前根目录对应的 DSH 工作区存在，并切换到该工作区（通常是复用或新建一个空白会话）：
  - **WSL 模式**：用 WSL 根目录在 Windows 下的 `\\wsl.localhost\<发行版>\...` 视图注册工作区，标题为 `WSL · <文件夹名>`。左侧工作区列表会显示它，并在新会话的目录信息中显示 WSL 路径。
  - **Windows 模式**：切回配置的 Windows 根目录工作区（例如 `dsh-wsl-terminal`）。
- 根目录对应的 UNC 路径是 DSH 工作区的身份和会话目录；但 DSH 原生 Windows 文件工具、Windows shell 与变更差异视图在 WSL 路径上并不可靠。**实际读写、构建和测试仍由 `wsl_fs`、`wsl_exec`、`wsl_terminal` 在 WSL 项目根目录完成。**
- 每个根目录保留一个持久工作区记录；切换根目录或切回 Windows 模式不会自动删除旧的 WSL 工作区，可在 DSH 工作区菜单中自行管理。
- 如果当前 profile 未提供工作区服务，或 UNC 工作区创建失败，模式设置仍会保存并生效，面板右侧会显示“DSH 工作区未同步”的原因。

## 代理能力

| 名称 | 用途 |
|---|---|
| `wsl_environment` | `action: "get"` 查看当前环境；`action: "set"` 修改并持久化 `mode`、`distro`、`windows_root`、`wsl_root`。 |
| `wsl_exec` | 通过 WSL 运行一条 `bash -lc` 命令，返回 stdout、stderr、退出码、耗时与截断标记。可用 `cwd` 覆盖目录，用 `timeout_ms` 设置超时（最长 600000 ms）。 |
| `wsl_fs` | 在 WSL 中执行 `list` / `read` / `write` / `edit` / `stat` / `mkdir`。`write` 会创建父目录；`edit` 默认要求唯一匹配，可设 `replace_all: true`。 |
| `wsl_terminal` | 用 `open` / `send` / `read` / `signal` / `close` / `list` 管理按代理隔离的持久 WSL bash 终端；`open` 返回 `session_id` 和启动输出。 |

代理也会收到随当前模式变化的 `WSL toolchain` 系统提示段，告诉它当前应使用 Windows 原生文件工具还是 `wsl_fs`，以及 `wsl_exec` / `wsl_terminal` 的默认目录。

## 限制与安全边界

- WSL 命令、`wsl_fs` 中的 Linux 工具以及 `wsl` 持久终端都以 **WSL 用户的权限** 运行，**不受 DSH 的 Windows 沙箱限制**。DSH 的工具审批策略仍然生效；只读会话会拒绝 `wsl_exec`、`wsl_fs` 写入和 `wsl` 终端。
- `workspace-write` 模式下，`wsl_fs` 写入按当前工作区根目录做路径约束（并允许 `/tmp`），但 Linux 命令本身以及通过符号链接逃逸的写入无法被 Windows 沙箱限制；不要把 WSL 工具当作沙箱隔离手段。
- `wsl_fs` 读取上限为 2 MiB，不读取二进制文件；`wsl_exec` 的 stdout 与 stderr 各自默认保留末尾 64 KiB，超出后标记为已截断。
- 持久 WSL 终端是面向行的 bash 会话（`TERM=dumb`），启动时会加载 WSL 用户的登录环境（`/etc/profile`、`~/.profile` 等）以复用同一套工具链路径，但适合 REPL、构建、调试器等，不支持全屏 TUI 交互。终端会话在 DSH 进程退出或插件重载后消失。
- Windows 文件系统模式依赖 WSL 的 `/mnt` 自动挂载；若 WSL 看不到映射目录，应用设置时会得到明确错误。
- 如果 WSL 服务返回 `E_UNEXPECTED` 等异常，插件会自动重试一次；仍失败时请运行 `wsl --shutdown` 后重试。

## 配置

插件行可以接受以下可选配置作为初始默认值（在 **应用设置** 后，后续以保存的选择为准）：

| 字段 | 默认值 | 说明 |
|---|---|---|
| `mode` | `windows` | `windows` 或 `wsl`。 |
| `distro` | 自动选择第一个已安装发行版 | WSL 发行版名称。 |
| `windowsRoot` | 用户主目录 | Windows 项目根目录（工作台与无会话代理调用使用；有会话时 Windows 模式默认跟随会话目录）。 |
| `wslRoot` | `~` | WSL 项目根目录，保存时解析为绝对路径。 |
| `maxOutputBytes` | `65536` | 单次命令每个输出流（stdout / stderr）保留的 UTF-8 字节上限。 |
| `commandTimeoutMs` | `120000` | 默认命令超时。 |
| `terminalTimeoutMs` | `30000` | 持久终端单次发送等待上限。 |
| `terminalIdleSilenceMs` | `2500` | 无提示符且输出静默多久后判定为推断空闲。 |
| `terminalStartupTimeoutMs` | `20000` | 持久终端启动超时。 |

选择的模式、发行版和根目录通过 DSH 的 `storage` 键值后端保存在单元 `wsl_terminal` 中；若 profile 没有可用存储，工作台会提示设置仅在本次运行中保留，保存成功提示也会明确说明本次运行未持久化。

## 文件结构

- `index.js`：Host 插件入口，注册工具、路由、工作区同步与提示段。
- `client.js`：浏览器侧模块，注册左侧栏图标与主面板，不依赖任何 DSH 客户端 UI 包。
- `lib/manager.js`：共享 WSL 环境状态、持久化、校验、DSH 工作区同步、命令与文件操作。
- `lib/terminal-session.js`：持久 WSL bash 终端会话（由 Host 侧的 `wsl_terminal` 工具驱动）。
- `lib/wsl-process.js`、`lib/wsl-path.js`：WSL 进程封装与路径转换。
- `lib/tools.js`、`lib/routes.js`、`lib/guidance.js`：代理工具、面板 HTTP 路由和模型提示。
- `icon.svg`、`locale/*.json`：插件图标和中英文显示元数据。

运行单元测试：`node --test test/*.test.mjs`。
