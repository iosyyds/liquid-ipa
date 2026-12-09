# Liquid IPA · 苹果 IPA 资源下载站

液态玻璃（Liquid Glass）风格的苹果 IPA 应用、增强插件与安装包下载站，纯静态单页，开箱即用。

## 特性

- 🫧 液态玻璃 / 玻璃拟态设计，流动彩色光斑背景，清透质感
- 🔍 实时搜索 + 分类筛选（IPA 应用 / 增强插件 / 安装包 / 签名工具）
- ✅ 绿色对勾安全认证标识、资源详情弹窗
- 🌗 浅色 / 深色双主题，自动跟随系统并记忆选择
- 📱 完整响应式，适配 iPhone、iPad 与桌面端
- ⚡ 零依赖、零构建，单个 `index.html` 即可运行
- 🚀 推送即自动部署到 GitHub Pages

## 本地运行

直接用浏览器打开 `index.html` 即可，无需任何构建工具。

## 如何替换为真实资源

所有资源数据内联在 `index.html` 底部的 `APPS` 数组中，修改对应字段即可：

```js
{
  id: 1,
  name: '应用名称',
  cat: 'app',          // app | plugin | package | tool
  icon: '🎵',
  color: ['#111', '#333'],
  ver: '1.0.0',
  size: '100 MB',
  date: '2026-12-01',
  ios: 'iOS 15.0+',
  dl: '1.2w',
  verified: true,
  desc: '应用描述',
  note: '安装注意事项'
}
```

下载按钮当前为演示占位，在 `mDownload` 的点击事件中替换为真实下载地址即可。

## 部署

仓库已配置 GitHub Actions，推送到 `main` 分支后会自动构建并发布到 GitHub Pages。
如需手动开启：仓库 **Settings → Pages → Source 选择 GitHub Actions**。

## 免责声明

本站仅用于技术交流与学习，所有资源版权归原开发者所有，请在下载后 24 小时内删除，勿用于商业用途。
