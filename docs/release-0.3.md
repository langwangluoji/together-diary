# 0.3 beta 发布记录

- 应用提交：`fc467e0277008817e55720df20579149dde64b5c`。
- 网页：https://langwangluoji.github.io/together-diary/
- 安装包：https://github.com/langwangluoji/together-diary/releases/tag/v0.3.0-beta.1
- 本地源码：`E:\Document\FILE_package\日记项目`。
- 电脑归档：`E:\Document\FILE_package\日记项目\日记数据\加密归档`。

同一空间绑定后默认互享最新位置和历史足迹，登录后自动同步，无需重复授权或输入日常同步口令。双方可各自暂停共享；系统定位权限仍需本人授予并开始记录。原有私密日记保持私密。旧口令加密的历史可以在高级恢复中迁移一次。

Android 开启记录后每 30 秒尝试上传最新点，完整轨迹回到 App 前台自动补传；系统强杀或重启后需重新开始记录。高德入口打开点位，可在高德点击“去这里”导航。

地图增加错误边界、慢加载提示、重试和独立高德入口。已验证桌面和移动视口、地图弹窗刷新回归；尚未在用户的荣耀、小米真机复现原白屏，也未验证其锁屏耗电和高德唤起行为。

## 验证

- 33 个测试文件、109 项测试通过，生产构建通过。
- [Pages 发布成功](https://github.com/langwangluoji/together-diary/actions/runs/47262016984)。线上资源包含新账号同步接口。
- [Android 构建及 Android 35 模拟器测试成功](https://github.com/langwangluoji/together-diary/actions/runs/47262016878)。
- 云端 account_location 迁移已应用；新增表启用 RLS，匿名和登录角色均无直接读权限。真实 Vault 临时写入/解密验证通过并回滚。
- 两个匿名设备接口通过限时高熵凭据限制为写入最新点或撤销自身凭据；安全检查中的 SECURITY DEFINER 提示对应这一设计。泄露密码检测仍未启用，详见 [安全说明](data-and-security.md)。
- APK：`app.together.diary`，版本 `0.3.0-beta`，versionCode `12`，minSdk 24，targetSdk 35。
- APK SHA-256：`54f00efa71b6071c043485492e4471eb478c0c8f4c9d54f5f65b5b37eca3b0ec`。
- 签名 SHA-256：`46d975db8d2bd8eb9349edee5e42d1bb3ca02f806b733c6e7f7fa4611dd9f2da`，与旧版一致。请覆盖安装，保留旧 App 数据。
