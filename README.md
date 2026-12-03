# 两人日记

一个用于两个人记录日常的原创粉色日记网站。React + TypeScript + IndexedDB + Supabase，使用 GitHub Pages 发布。

## 使用

- 日记：Markdown 正文、心情、天气、补写日期、标签、照片、私有/两人共享。
- 相册：照片记录与大图查看；图片压缩后保存在本地，可同步到私有存储桶。
- 日程：月历、按日筛选、时间与完成状态。
- 我们：纪念日与每年提醒日期、心愿、共同待办、习惯打卡、心情记录、情侣券领取与核销。
- 数据：本地离线保存、完整 JSON 备份/恢复、回收站、同步冲突保留副本。
- 配对：邀请限定已验证邮箱，24 小时有效，每个空间最多两人。结束配对后，内容归回各自作者并变为私有。

本地模式不需要账号。此部署已接入 Supabase 私有同步。账号注册需有效的发信 SMTP，数据位置与验证状态见 [使用与安全说明](docs/data-and-security.md)。新建部署请参考 [Supabase 配置](docs/setup-supabase.md)。第一次在线打开生产站点后，网页资源会缓存以供离线使用；照片仅在本机已保存或下载后可离线显示。

## 本地运行

安装 Node.js 22 和 pnpm 10 或更高版本。

```sh
pnpm install
pnpm dev
pnpm test
pnpm build
```

## 部署

推送 `main` 后，由 `.github/workflows/deploy.yml` 自动执行测试、构建和 GitHub Pages 部署。仓库名默认为 `together-diary`；更名时请修改 `vite.config.ts` 中的基础路径。

GitHub Actions 仓库变量：

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`：仅发布 anon/publishable key。数据库权限由 RLS 和受限 RPC 控制。

数据库密码、service_role key、真实日记、备份和邀请令牌均不应放入仓库。

## 验证边界

单元测试覆盖本地账号隔离、上传期间编辑、日期、备份格式、冲突决策。SQL 集成测试使用 PGlite 执行迁移和权限场景；测试环境的 auth/storage 表是精简桩，随机数和摘要函数是替代实现，不能替代实际 Supabase 环境的存储、邮件、并发和两个账号验证。

网页采用 HTTPS 和服务端访问控制，不宣称端到端加密。本地数据库受浏览器清理和设备丢失影响，重要内容请定期导出备份。

## 设计来源

功能研究参考小框日记的公开页面与产品说明，界面、代码和数据结构独立实现；不包含原站源码、素材或用户数据。

## DeepSeek 总结

设置中填写自己的 API Key，服务端使用 Vault 加密保存。日记页可主动选择本人已同步记录进行总结，每次明确确认发送，每日最多 10 次；费用由个人 DeepSeek 账户承担。详见 [使用与安全说明](docs/data-and-security.md)。
