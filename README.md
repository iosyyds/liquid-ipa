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

## 如何添加或替换资源

所有资源数据内联在 `index.html` 底部的 `APPS` 数组中，新增一条即可自动出现在资源库：

```js
{
  id: 1,
  name: '抖音',
  cat: 'app',                    // app | plugin | package | tool
  iconImg: 'assets/douyin-icon.png',  // 图标路径，放在 assets/ 目录
  color: ['#161823', '#2d323e'],      // 图标兜底色
  ver: '41.4.0',
  build: '414023',
  size: '676 MB',
  date: '2026-12-04',
  ios: 'iOS 15.0+',
  verified: true,
  desc: '应用介绍',
  note: '安装注意事项',
  downloadUrl: 'https://你的网盘直链.ipa'
}
```

- 图标：把 PNG 放进 `assets/`，用相对路径引用（不要用会过期的外链）
- 下载：`downloadUrl` 直接填 IPA 直链，卡片和详情页的下载按钮都会跳转过去
- 也可用 `icon: '🎵'` 配 `color` 走纯 emoji 图标，无需图片

## 部署

仓库已配置 GitHub Actions，推送到 `main` 分支后会自动构建并发布到 GitHub Pages。
如需手动开启：仓库 **Settings → Pages → Source 选择 GitHub Actions**。

## 免责声明

本站仅用于技术交流与学习，所有资源版权归原开发者所有，请在下载后 24 小时内删除，勿用于商业用途。
