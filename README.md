# PKU-NetDisk-PDF-download-browser-plugin

一个用于北大网盘的 Tampermonkey 油猴脚本，可捕获 PDF 预览链接，也可批量下载当前文件夹中的 PDF。

## 功能

- 自动监听北大网盘 PDF 阅读页中的 PDF 链接
- 在页面右下角显示浮动按钮
- 捕获成功后，点击按钮即可打开 PDF 下载链接
- 文件夹页面提供“下载当前文件夹全部 PDF”，逐个保存并显示进度
- 支持停止队列，保留失败文件名和原因；不递归下载子文件夹

## 安装

1. 安装浏览器扩展 [Tampermonkey](https://www.tampermonkey.net/)。
2. 打开 Tampermonkey 管理面板，新建脚本。
3. 将 [`plugin.js`](./plugin.js) 中的内容完整复制进去。
4. 保存并启用脚本。

## 配置

脚本默认匹配北大网盘页面：

```js
// @match        https://disk.pku.edu.cn/*
```

打开 PDF 阅读页后，右下角会出现 `等待 PDF 链接` 按钮。等页面加载完成并捕获到链接后，按钮会变成 `打开 PDF 下载链接`。

## 批量下载

1. 更新并保存脚本，接受 Tampermonkey 提示的下载权限，然后刷新网盘文件夹页面。
2. 等文件列表加载完，点击右下角 `下载当前文件夹全部 PDF`。
3. 脚本先读取完整列表，再逐个请求预览链接、下载 PDF，保留原文件名（文件名中的系统不允许字符会替换为下划线）。
4. `停止` 会等待当前请求或下载结束，随后停止；切换目录也会停止后续下载。

文件由 Tampermonkey 的 `GM_download` 保存到浏览器的下载位置。如果提示 `not_enabled`、`not_permitted` 或 `not_whitelisted`，请检查 Tampermonkey 的下载设置、下载权限及 PDF 扩展名白名单。浏览器开启“每次下载前询问保存位置”时，可能仍需逐个确认。相关设置见 [Tampermonkey 文档](https://www.tampermonkey.net/documentation.php#api:GM_download)。

批量功能复用页面发往本站 API 的登录认证头，仅保存在当前页面内存，不读取或导出 Cookie。更新脚本后必须刷新页面以取得登录状态。收到 HTTP 401/403 或下载权限错误会停止队列；其他单文件失败会记录原因并继续。再次点击下载会重新处理整个目录，可能产生重复文件。

已从实际网盘页面确认 `sub_objects` 文件列表与 `file-edit` 预览接口的响应结构（63 个 PDF 的目录）。重新导入 Cookie 并刷新页面后，复用新认证的独立预览请求返回 HTTP 200，成功取得第二个 PDF 的链接；此前的 `401 / token expired` 来自过期认证。队列、分页、停止和错误处理有本地模拟测试。真实 Tampermonkey 环境中的认证捕获、批量保存以及多页目录仍需实测，接口验证不代表 63 个文件已经下载完成。

## 本地检查

```sh
node --check plugin.js
node --test tests/plugin.test.cjs
```
