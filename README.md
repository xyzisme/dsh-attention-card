# dsh-attention-card

给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）加一个“待处理提醒”：agent 要审批、或向你提问需要你选择时，不用盯着那个会话，卡片会自己弹出来，点按钮直接答复。

当 agent 需要审批或提问时，DSH 的输入框会被占用、而且只显示在当前会话里；这个插件把提醒搬到两个地方：

- **页面右下角的卡片**（Web GUI / 桌面版都有）：任何会话的待处理请求都会出现；支持多选、多题、自定义回答。
- **独立的置顶小窗**（Windows 桌面版）：浮在所有应用窗口上面，DSH 在后台、被挡住或最小化也看得见、点得到；支持审批和单选提问。小窗在跑时，页面里的卡片自动隐藏，不会重叠。配色跟随 DSH 的深浅色主题，文字用 ClearType，圆角用 Windows 11 的 DWM 原生圆角。

## 要求

- DeepSeek Harness 桌面版（Windows 10 / 11），在 0.3.0-rc.1 上测试过。
- 纯 Web 版也能用，但只有页面里的卡片（没有独立置顶小窗）。
- 小窗用 Windows 自带的 Windows PowerShell 5.1 + WPF，不需要安装任何依赖。
- 插件声明了 `dsh.bundle` 和 `dsh.client`，可以直接用 DSH 的插件机制安装。

## 安装

用 DSH 自带的插件命令（`dsh plugin add` 会把参数转给 pnpm，所以 git 规格也可以）：

```
dsh plugin add github:<你的 GitHub 用户名>/dsh-attention-card
```

或者：把本仓库克隆/下载到本地，让 DSH 里的 agent 用 `plugin_manager` 的 `install_bundle` 安装这个目录。

安装完成后重载一下（或在 设置 → 插件 里禁用再启用 `dsh-attention-card`），右下角出现演示卡就说明好了。

## 它做什么

- **审批**：显示工具名和原因，「拒绝」「允许执行」，点了立刻把决定回给等待中的请求。
- **提问 / 计划审批**：列出问题与选项；单选题点选项即提交，多选 / 多题勾选后按「提交」，也能填自定义回答或跳过。
- **稍后**：页面卡片右上角 × 收成一个小胶囊「N 项待处理」；小窗上是「稍后」按钮。
- 卡片不挡操作：只有卡片本身接收点击，其余区域照常使用。

## 文件

| 文件 | 作用 |
|---|---|
| `client.js` | 浏览器半边：`shell.overlay` 里的卡片 + 本地桥的客户端（订阅 `ctx.uiSession.pendingInteractions`） |
| `index.js` | 宿主半边：在 `127.0.0.1:47823` 起本地 HTTP 桥，并用 PowerShell 拉起 `overlay.ps1` |
| `overlay.ps1` | WPF 置顶小窗：轮询 `/state`，渲染卡片，点按钮 `POST /answer` |
| `cordis.patch.yml` | bundle patch：`insert` 一行 `ui-attention-card` 插件 |
| `package.json` | 包清单，`dsh.bundle` + `dsh.client` |

## 排障

- 日志在 `%TEMP%\dsh-attention-card-host.log` 和 `%TEMP%\dsh-attention-card-overlay.log`。
- 小窗起不来：看 `overlay started` / `dpi:` / `dwm round hr=0 border hr=0` 这些行。
- 端口 `47823` 固定；两个 DSH 实例同时开时第二个的桥会冲突（页面卡片不受影响）。
- 高 DPI 下发虚：小窗走 per-monitor DPI 感知 + ClearType（不透明窗口），不要去开 `AllowsTransparency`。

## 已知限制

- 独立小窗同一时间只显示第一个待处理项；多选 / 多题 / 自定义回答要回 DSH 页面里操作。
- 审批只有「允许一次」和「拒绝」；没有「记住我的选择」。
- 自定义回答是单行输入框。

## 许可

MIT
