# 数据保存位置与使用说明

## 网站与项目

- 网站：https://langwangluoji.github.io/together-diary/
- 代码仓库：https://github.com/langwangluoji/together-diary
- 本机源代码：`E:\Document\FILE_package\日记项目`
- Supabase 免费项目：`together-diary`，项目 ID `fxilhcnqgxatjphzffgo`，新加坡区域。

## 数据实际保存位置

| 内容 | 保存位置 |
| --- | --- |
| 本地日记、照片缓存、待同步修改 | 当前浏览器的 IndexedDB，数据库名 `together-diary-v1`；按登录账号隔离 |
| 未保存的编辑草稿、主题、计时状态 | 当前浏览器 localStorage；草稿按账号分开 |
| 已同步日记、日程、清单、空间与邀请 | Supabase PostgreSQL，`public.records` 等表，RLS 与受限事务函数控制访问 |
| 已上传照片 | Supabase 私有存储桶 `diary-media`，短时签名链接访问 |
| DeepSeek API Key | Supabase Vault 加密存储；普通客户端无读取接口，服务端按当前账号取用 |
| SMTP 授权码 | Supabase 官方 Authentication SMTP 配置 |
| JSON/Markdown 导出 | 浏览器下载目录，或保存对话框中选择的位置 |
| 程序代码、测试、迁移文件 | 本机项目文件夹与 GitHub 仓库；不包含真实日记、照片、Key 或 SMTP 授权码 |

本机项目文件夹存放程序，不会自动生成你的日记文件。要在硬盘上另存数据，请在“设置 → 数据与备份”导出。JSON 备份包含当前有效记录和照片，跳过回收站；恢复会生成新的私有副本。Markdown 导出只包含日记正文。

## 开始使用

1. 打开网站“设置 → 账号与同步 → 注册”。使用日记账号邮箱和至少 12 位密码。
2. 打开验证邮件，点击链接后登录。Supabase 控制台账号和日记账号是两套登录。
3. 创建两人空间，填伴侣邮箱，生成邀请链接并自行发给对方。对方验证相同邮箱后接受邀请。
4. 编辑日记时选择“仅自己”或“两人共享”。原有本地内容需点击“导入本地模式内容”复制到账号，默认仍为私有。
5. 页面显示“已同步”后，可在另一设备使用同一个日记账号查看。

## DeepSeek 总结

在设置中填写自己的 DeepSeek API Key，点击“加密保存 Key”。然后在日记页点击“AI 总结”，选择本人已同步日记，并逐次勾选发送确认。

服务端只接受本人日记，最多 30 篇、总计 24000 字符；不发送照片或伴侣日记。每天最多 10 次发起请求（按北京时间重置），真实发起的失败请求也计入限额。费用从你的 DeepSeek 账户扣除。总结作为草稿显示，核对后可另存私有日记。没有自动后台总结。

## 已验证与待验证

- 55 项本地测试、前端与 Edge Function 类型检查、生产构建通过。
- 真实云端三个临时测试账号验证了登录、私有/共享隔离、错误邮箱拒绝、双请求并发接受邀请、两人上限、并发写版本冲突、退出空间撤权。测试账号和测试数据已清理。
- AI 接口已部署；真实 HTTP 请求验证了未登录拒绝、他人日记拒绝、缺少 Key 时的明确提示。Vault 加密写入与服务端读取已在事务回滚测试中验证。
- 真实 DeepSeek 输出需本人填写有效 Key 后实际生成；目前未使用用户额度。
- SMTP 首次实测遇到 QQ 的 535 Login fail。用户已更新授权码，等待再次注册和收信验证。保留邮箱验证，未绕过认证。

## 安全检查说明

已修复账号切换草稿混入、失败队列阻塞、无版本写入、备份畸形数据、情侣券覆盖、共享删除后仍可读取、待同步共享内容撤权清理、Markdown 自动外部资源加载、AI 同意复用等问题。

Supabase 检查仍提示：

- [泄露密码检测未启用](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)：前端要求 12 位密码，此要求不等于服务端泄露密码检测。当前未为该功能购买付费方案。
- [登录用户可执行 SECURITY DEFINER 函数](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)：这是事务、配对与 Vault 设置接口的预期设计。函数内部重新检查身份和权限，并锁定 search_path；匿名无执行权限，密钥读取仅限服务端角色。

离线缓存已经下载的内容无法远程保证抹除；客户端成功联网同步后会清理失效的共享记录与伴侣照片。云端照片采用不可变路径，软删除恢复不立即物理清理照片，存储回收应按未来保留期策略管理。
