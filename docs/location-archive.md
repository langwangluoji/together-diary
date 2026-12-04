# 足迹与电脑归档使用说明

项目文件位于 `E:\Document\FILE_package\日记项目`。网页：https://langwangluoji.github.io/together-diary/ 。代码：https://github.com/langwangluoji/together-diary 。

## 安卓安装和首次使用

在 GitHub Actions 的 Android test APK 成功运行中下载 `together-diary-android-beta`，解压得到 APK。它是使用固定签名的测试版，后续使用相同签名和递增版本号可覆盖更新。不要安装内部 debug 工件来替代 beta；两者签名不同。覆盖安装失败时不要直接卸载，先导出本地轨迹。固定签名密钥保存在项目忽略目录 work/android-signing，密码由当前 Windows 用户 DPAPI 加密，GitHub Actions 使用加密仓库 Secrets。请独立保管密钥备份。

1. 打开 App，在设置中用原来的日记邮箱登录。邮件链接仍回到网页，可在网页完成验证后返回 App 用密码登录，或使用验证码。
2. 打开“足迹”，选择日常/出行，点击“允许并开始记录”，按系统提示允许位置和通知。通知栏始终显示记录状态，并提供停止按钮。
3. 锁屏后服务继续尝试记录到本机；系统强行停止、重启手机后需重新开启。荣耀/小米要在系统应用管理中允许所需后台运行；具体设置因系统版本不同，应以真机为准。
4. 在足迹页设置至少 12 字符的恢复口令，并启用“网页打开时每 30 秒自动同步”。恢复口令只留本次打开的页面内存，重新打开后需再填。后台持续自动上传暂未实现，后台采集的点回到 App 后补传。

网页也可前台记录，关闭网页即停止。地图放大缩小、日期选择、“人生总览”、双方筛选、滑条和播放按钮均使用实际已保存记录；没有点时保持空白。位置标注采集时间和精度，不能将旧位置当实时位置。

## 双方分享与恢复管理员

“归档”中填写对方已验证的日记邮箱，分别选择历史足迹或委托归档。历史足迹要求是当前配对伴侣；委托归档可指定其他已注册账户。恢复管理员没有全站管理员权限，只能读取明确委托的数据。云端当前授权和口令两项都具备时才能在网站解密。请用可信渠道单独传递口令，别把它填在公开日记中。

日记快照仅包含本人创作的记录和照片，不转交缓存的伴侣内容。授权恢复界面可以列出当前可访问快照并解密导出；受托方拿到电脑密文后，也可以用“受托导出电脑中的日记或足迹”核验授权后导出。原账户导入时生成私人副本，不恢复旧共享权限。服务器保留访问/恢复审计。

自己恢复已回收的足迹：登录原账户，填写原口令，在足迹页选择电脑 `track` 目录中原名 UUID.json。自己的日记快照在归档页选择 `snapshot` 目录中原名文件。自己恢复不依赖云端仍有密文。受托恢复需联网核验当前授权与保留的元数据；撤回之后不能再借网站发起授权恢复，但已经取得口令和文件的人员仍可自行解密。

## 电脑自动归档

完整命令见 `desktop/README.md`。归档文件按 `归档根/作者UUID/track或snapshot/对象UUID.json` 存放，必须连同目录结构保存。电脑只保存密文，无需知道口令。

1. 在 PowerShell 中运行 `node desktop/cli.mjs configure`，填写本项目 Supabase URL、公开 publishable key 和归档根目录。
2. 运行 `node desktop/cli.mjs login`，使用自己的日记账号和邮件验证码登录。验证码只填本机程序，不发给他人。
3. 运行 `node desktop/cli.mjs --once`，确认一次归档成功后，再运行 `desktop/install-logon.ps1` 启用当前 Windows 用户登录后启动。它不是未登录 Windows 即运行的系统服务。
4. 新电脑/新目录会重新下载云端尚存的对象；已回收内容必须从旧目录或第二份备份复制。

当前会话位于 `%LOCALAPPDATA%\TogetherDiaryArchive\session.dpapi`，由 Windows 当前用户加密。配置文件同目录 `config.json`。源码不保存会话、口令或真实文件。

## 容量与安全

每个账号中转上限 64 MiB、单对象 16 MiB 是本应用保护限额，Supabase 免费套餐的总额度仍单独适用。图片较大的日记快照可能超过单对象限额，使用已有完整本地备份功能保存；原始日记/图片尚未改成分块归档，不能将此版本理解为已解除原数据库/照片桶容量上限。

只有用户允许并点击回收，且对象满七天、存在有效归档回执、当前伴侣已接收分享轨迹，服务器才删除密文。回执表由受限 RPC 写入，但服务器无法远程证明磁盘长期可靠。回收前应持有两份独立归档，恢复口令另存。程序不会自动回收手机本地原始点。

原生待传队列是加密的；地图读取后的点在 WebView/浏览器 IndexedDB 中为明文，设备解锁者或同源恶意脚本可能读取。借用设备不建议记录/恢复私有轨迹。Supabase RLS、云密文、系统设备加密各保护不同环节，不能相互替代。

## 验证记录

本版已完成自动化测试、生产构建、浏览器实际打开地图与未登录归档入口检查；最终代码 e3155a7 已通过网页部署和 Android 构建/Android 15 模拟器测试（Actions 47251651368 / 47251651268）。固定签名 beta APK 已核对包名 app.together.diary、versionCode 8、签名证书 SHA256 46d975db8d2bd8eb9349edee5e42d1bb3ca02f806b733c6e7f7fa4611dd9f2da。荣耀/小米锁屏连续轨迹、电量、实际重新登录 Windows 后触发、真实双方轨迹联网同步仍需设备验收；电脑邮件登录与手动触发计划任务已验证。

后续工程：原生后台网络同步与安全密钥持久化；原日记/照片增量分块迁移；多分辨率历史地图；正式版本发布。首版不会用模拟数据或推测算法冒充这些能力。

本机准备状态（2026-12-04）：便携 Node 位于 `desktop/runtime/node.exe`（不提交 GitHub），项目与归档路径已配置到 `E:\Document\FILE_package\日记项目\日记数据\加密归档`。在 PowerShell 运行 `& '.\desktop\archive.cmd' login` 输入日记邮箱和验证码，然后运行 `& '.\desktop\archive.cmd' --once`。新克隆仓库没有这个便携运行时，需要安装 Node 22+ 或自行放置官方 Node 可执行文件。用户已在本机成功登录，真实归档命令返回 0 项（尚未创建加密快照/轨迹）。Windows 当前用户登录启动任务 TogetherDiaryEncryptedArchive 已安装并启动，状态 Running，每五分钟检查一次。


## 本次交付

- 网页：https://langwangluoji.github.io/together-diary/
- Android beta 发布页：https://github.com/langwangluoji/together-diary/releases/tag/v0.2.0-beta.1
- APK 本地文件：`E:\Document\Chatgpt new chat\2026-12-03\https-github-com-zhaoxuya520-reverse-skill\outputs\两人日记-0.2.0-beta.apk`（3,354,624 字节）。SHA256：`5e3e45f662fcb0ffd19f7e868485c595b60c8cef9d9ce128ca02d49710a23922`。
- 源码：`E:\Document\FILE_package\日记项目`，main 已推送。
- 本机归档：`E:\Document\FILE_package\日记项目\日记数据\加密归档`。
- 首次备份已有日记：网页“归档”中填写恢复口令，点击“加密并上传我的日记快照”；电脑在下一次轮询时接收。每次快照只含本人记录。
- 电脑邮件只有 Sign in 按钮时，归档登录支持右键复制原始链接后在本机隐藏输入框粘贴；不要先点击消耗链接。不需要修改邮件模板。
