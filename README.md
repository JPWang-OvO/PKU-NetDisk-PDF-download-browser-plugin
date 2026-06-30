# PKU-NetDisk-PDF-download-browser-plugin

一个用于北大网盘 PDF 阅读页的 Tampermonkey 油猴脚本，可抓取当前页面中的 PDF 下载链接，无论网盘中该文件是否只读。

## 功能

- 自动监听北大网盘 PDF 阅读页中的 PDF 链接
- 在页面右下角显示浮动按钮
- 捕获成功后，点击按钮即可打开 PDF 下载链接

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
