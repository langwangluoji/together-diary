# Android 足迹记录

在 GitHub Actions 的 **Android test APK** 运行页面下载 `together-diary-android-TEST-debug`，解压后将 APK 安装到 Android 7.0 或更新系统。它使用 CI 临时调试签名。不同构建的签名可能不同，再次安装前请先同步并核对已有数据，卸载会清除本机数据和加密密钥。

打开应用并登录本人账号，在足迹页选择日常或旅行记录，允许位置和通知权限。旅行模式请求至少间隔 5 秒、移动 5 米的更新；日常模式请求 60 秒、25 米。系统可以延后更新。允许精确位置时可使用 GPS，仅授予大致位置时依赖系统网络定位。系统定位服务缺少可用来源时，界面会提示开启定位。记录期间可在系统通知或足迹页停止。进程终止、强行停止或重启手机后，重新打开应用并手动开始。

锁屏时，前台服务将收到的位置保存在本机 SQLite 队列。每个点用 Android Keystore 中的 AES-256-GCM 密钥单独加密，账号和点位 ID 参与认证。队列索引保留账号标识和随机点位 ID。打开应用后由网页按当前账号读取，写入网页的本机轨迹库后确认出队。网页本机轨迹库属于应用 WebView 的 IndexedDB，记录以可读取的明文形式保存。上述 Keystore 加密仅覆盖尚待网页接收的原生队列；云中转会另用恢复口令加密。云端加密中转由网页执行；仅后台记录期间，新点仍留在本机。

## 构建与验证

运行环境为 Node 22、pnpm 10、JDK 21、Android SDK 35。项目根目录运行 `pnpm install --frozen-lockfile`、`pnpm exec vite build --base ./`、`pnpm exec cap sync android`。随后在 android 目录执行 `gradlew.bat assembleDebug`（Linux 使用 `bash gradlew assembleDebug`）。构建使用本地网页资产，线上登录等网络功能需要配置与网页一致的公开 Supabase 环境变量。邮件中的身份验证链接使用已发布的日记网站地址作为回跳入口。

Actions 同时在 Android 35 模拟器运行设备测试，覆盖定位点校验、按账号读取和确认，以及密文篡改检测。荣耀和小米的后台持续时间与耗电量须在对应手机上实测。两台手机可分别记录一段已知路线，锁屏行走后回到应用，核对时间、点数、地图、停止通知与切换账号后的数据归属，并观察系统电池统计。


固定签名 beta：最终工作流除内部 debug 测试包外，还生成 `together-diary-android-beta`，使用仓库 Actions Secrets 中的固定 PKCS12 签名。签名原件在本机忽略目录 `work/android-signing`，密码使用 DPAPI 加密，不在源代码或日志中。应用版本号使用 Actions run number，覆盖更新时必须使用相同签名；内部 debug 包不能覆盖 beta。不要丢弃唯一签名原件。
