# dsh-file-context-menu

对话里的文件，右键直接用系统程序打开，或者在资源管理器里定位。

## 它解决什么

DSH 里给出的文件，左键只会进内置预览。想用本机的 Word、VS Code、播放器打开，
或者想找到文件在磁盘上的哪个角落，只能自己复制路径，很别扭。

装上这个插件后，在对话区里对文件名 / 文件卡片点右键，就会弹出两项：

- **打开**：交给系统默认关联程序（和双击文件一样）。
- **打开文件位置**：打开资源管理器并选中该文件。

快捷键：菜单弹出后 `Enter` 打开，`Shift+Enter` 定位，`Esc` 关闭。

## 覆盖哪些位置

- 回复里被识别成文件的内联提及（鼠标悬停能看到完整路径的那种）；
- 结尾的交付卡片（`present` 出来的文件卡）；
- 回复正文里以绝对路径写出的 `代码块/行内代码`。

只接管聊天区（`data-conversation-scroll`）里的右键，其他地方保持原样。
附件缩略图暂时不覆盖：附件是 DSH 自己的存储对象，没有稳定的本机路径可开。

## 安装

这是本地链接插件，和 `dsh-screenshot` 一样：

1. 把本目录放到任意位置（示例：`G:\workplace\dsh-plugins\dsh-file-context-menu`）。
2. 在 profile 的 `package.json` 依赖里加：

   ```json
   "dsh-file-context-menu": "link:G:/workplace/dsh-plugins/dsh-file-context-menu"
   ```

3. 在 `dsh.profile.bundles` 末尾加 `"dsh-file-context-menu"`。
4. 在 profile 的 `node_modules` 下建目录链接（Windows 用 junction 即可）：

   ```bat
   mklink /J "%USERPROFILE%\.dsh\profiles\desktop\node_modules\dsh-file-context-menu" "G:\workplace\dsh-plugins\dsh-file-context-menu"
   ```

5. 重启 DSH。

## 实现

- **客户端半边**在 `document` 上挂捕获阶段的 `contextmenu` 监听。命中文件元素后
  `preventDefault()`，自己画菜单，避免和浏览器/其他插件的右键菜单打架。
- 路径从三个地方取：交付卡片里的 `title`、任意带 `title` 的文件元素、
  以及纯文本里的绝对路径。相对路径按当前会话的 `cwd` 补全。
- 动作复用 DSH 内置的 `desktopFiles` Remote（`ctx.remote.desktopFiles.open`）：
  只传 `path` 是默认打开，传 `action: "reveal"` 则是资源管理器定位。这样平台差异、
  WSL 路径校验、文件关联都由宿主处理，插件不重复造轮子。
- 宿主返回 `RemoteResult`（`{ ok: true, value: { opened: true } }` 或 `{ ok: false, error }`），
  失败时按 `error.code` 区分「路径不可用 / 系统调用失败 / 已取消」，不再一律说文件被移动。
- 宿主半边只提供 `/dsh-file-context-menu/hello` 自检路由；客户端加载成功会
  POST 一次，把时间戳写到系统临时目录的 `dsh-file-context-menu/client-ready.json`。
  重启后看这个文件就能确认两端都活着。

## 限制

- 只处理聊天区，不处理右侧文件列表 / 文档预览面板（那边本来就有打开按钮）。
- 文件必须在宿主上真实存在、且在主机可访问的路径范围内；否则会提示文件不存在或路径不可用。
- 需要 DSH 桌面端（`desktopFiles/open` 依赖宿主原生能力），纯 Web 部署下不可用。
- 需要 DSH ≥ 0.2.3-alpha.3：该版本起原生文件操作从 `session` 命名空间迁到 `desktopFiles`，
  旧的 `session/openWorkspacePath` 已移除（0.1.0 在 0.3.0-rc.4 上点「打开 / 定位」必失败，0.1.1 修复）。
- 菜单文案跟随 DSH 语言：中文 / English。

## 结构

```
client.js         浏览器半边：右键监听、菜单、路径解析、自检上报
index.js          宿主半边：自检路由
cordis.patch.yml  往 agent 组合里插一行
package.json      dsh.bundle / dsh.client 声明
```

## License

MIT
