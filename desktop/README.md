# Windows 加密归档

在有独立 Node.js 22+ 运行环境的 Windows 电脑上，从项目根目录运行以下命令。归档使用仅本人或明确获得 archive 授权的账号可以读取的密文。电脑保存密文时无需恢复口令。

1. 在本地 NTFS 卷上创建本人独占写权限的目录，例如 `D:\DiaryArchive`。程序按“所有者 UUID / track 或 snapshot / 对象 UUID.json”保存信封。文件路径记录解密时所需的身份信息，请连同目录结构一起备份。
2. 运行 `node desktop/cli.mjs configure`，输入托管 Supabase 项目 HTTPS 地址、公开 publishable 或 anon key，以及归档目录绝对路径。目录及其上级须为普通目录。每个 Windows 用户使用一份配置和一份登录会话。
3. 运行 `node desktop/cli.mjs login`，输入已注册邮箱。邮件若只有 Sign in 按钮，右键按钮复制原始链接，粘贴到程序的隐藏输入框并按回车；不要先点击消耗链接。邮件有数字验证码也可直接填写。无需修改 Magic Link 模板。链接仅提交到当前项目的 Supabase 验证接口，不发送到其他网站。

4. 运行 `node desktop/cli.mjs --once` 验证一次归档，或运行 `node desktop/cli.mjs watch` 每五分钟检查一次。归档进程独占当前 Windows 用户的配置。更换账号或归档根前先停止 watch。
5. 如需在当前用户登录时启动，打开 PowerShell 并运行 `.\desktop\install-logon.ps1`。任务名为 `TogetherDiaryEncryptedArchive`。安装后保留项目和 Node 可执行文件的位置。可在 Windows 任务计划程序中停止、禁用或删除任务。卸载任务只移除启动安排。手动运行 watch 可查看逐次结果。

配置位于 `%LOCALAPPDATA%\TogetherDiaryArchive\config.json`，登录会话位于同目录的 `session.dpapi`，通过当前 Windows 用户的 DPAPI 加密。登录过期且无法刷新时，请重新运行 login。每轮分页读取当前账号有权归档的对象元数据，按 SHA-256 核对本地文件，仅为缺失对象下载密文。更换电脑或目录后，云端仍保留的对象可重新下载，即使该账号已提交过归档回执。已经从云端清理的对象需要从原归档目录或独立备份恢复，迁移时应复制整棵目录。

电脑用 SHA-256 校验紧凑序列化的密文信封，写入同目录临时文件并刷盘，再以 NTFS 硬链接原子发布到最终文件名，删除临时文件，并重读最终文件校验哈希后提交回执。若发现已有文件损坏，程序保留原文件并报告失败。排查空间、磁盘、目录权限或受损文件后重试。突然断电可能留下以点开头的临时文件。云端保留和清理由授权用户的服务器策略管理。归档目录和本机 Windows 账户应由本人控制。
