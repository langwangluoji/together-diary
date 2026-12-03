# Supabase 配置

1. 使用自己的账号创建 Free 组织和 `together-diary` 项目，选择靠近两位使用者的区域。数据库密码由项目所有者设置并保管。
2. 在 SQL Editor 按顺序执行 `supabase/migrations/001_initial.sql` 到 `004_revoke_deleted_sharing.sql` 各一次。它会创建数据表、权限、事务函数和私有照片桶。
3. Authentication → URL Configuration：Site URL 填 `https://langwangluoji.github.io/together-diary/`，Redirect URLs 加同一个地址。本地调试可额外加 `http://127.0.0.1:5173/`。
4. 保持邮箱验证开启。配置可正常投递给两位用户的 SMTP；Supabase 默认邮件服务存在收件人限制，不能把“已注册 Supabase 控制台”当成“日记应用账号已建立”。
5. 将 Project URL 与 anon/publishable key 配到 GitHub 仓库 Actions variables：`VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY`。本地可写到被 Git 忽略的 `.env.local`。
6. 重新运行 GitHub Actions 的 Deploy GitHub Pages。
7. 两人分别通过网站设置页的邮箱登录。第一位创建空间，生成绑定第二位邮箱的邀请链接，并自行发送。第二位登录后在设置页接受邀请。

## 发布前真实环境验收

- A 的私有日记对 B 不可见，共享日记对 B 可见，第三个账号不可见。
- 错误邮箱不能接受邀请，空间满两人后不能继续邀请。
- A 离线编辑，B 同时修改共同待办；恢复网络后不丢失待处理修改。
- 上传照片、跨设备查看、导出完整备份。
- 退出账号后设备清除该账号缓存，切换账号不显示前一账号内容。
- 结束配对后双方只访问自己的记录。
- 邮箱登录实际收信成功，页面显示同步成功。

## 运维

免费项目可能因长期不活跃暂停，需在 Supabase 控制台恢复。免费额度、备份和邮件限制以 Supabase 当前规则为准。照片使用不可变路径，客户端不永久删除云端照片；软删除内容可以恢复。后续可增设按保留期清理的后台任务。

当前部署已执行 001–004，勿重复运行。AI Edge Function 位于 `supabase/functions/diary-summary`，入口自行使用 Supabase Auth getUser 验证 JWT；gateway verify_jwt=false 不表示允许匿名调用。
