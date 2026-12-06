# 番茄一刻

一款为个人电脑设计的本地优先番茄时钟。打开浏览器即可使用，不需要账号、后端或网络连接。

## 功能

- 专注 / 小憩 / 长休息三种计时模式
- 每次专注前写下目标，完成后获得轻量的成就反馈
- 今日目标、最近 7 天统计、连续专注天数
- 时长、每日目标、主题色、提示音和通知均可调整
- 专注结束 / 休息结束可切换内置备选音效，也可上传自定义音频
- 自定义音效可命名，音效库最多保存 8 个
- 记录仅保存在浏览器 `localStorage`，支持导出 JSON 备份
- PWA 离线缓存，可从 Chrome 或 Edge 安装到 macOS 桌面

## 本地运行

在 macOS 中，双击 `启动番茄钟.command` 即可启动并打开页面。首次运行如果系统拦截，请右键文件并选择「打开」。

也可以在目录中手动启动任意静态文件服务器：

```bash
python3 -m http.server 4173
```

然后打开 <http://localhost:4173>。

> 不建议直接双击 `index.html`：计时器能工作，但浏览器不会为 `file://` 页面启用离线缓存和系统通知。

## 数据说明

设置和专注记录保存在当前浏览器的本地存储中。清理浏览器网站数据会删除记录；可以在「回顾」页随时导出 JSON 备份。

## 来源与许可

本项目基于 [lazy-guy/tomodoro](https://github.com/lazy-guy/tomodoro) 改造。原项目采用 MIT License，许可文本保留在 [LICENSE.md](./LICENSE.md)。

本次改造重新设计了中文界面，并重写了计时、任务记录、统计和设置交互；保留了“纯前端、离线可用、本地存储”的轻量技术路线。

内置备选音效来自 [Kenney](https://kenney.nl) 的 Interface Sounds 与 Music Jingles 资源包，采用 [CC0](https://creativecommons.org/publicdomain/zero/1.0/) 许可；详情见 [sounds/LICENSE-KENNEY.txt](./sounds/LICENSE-KENNEY.txt)。
