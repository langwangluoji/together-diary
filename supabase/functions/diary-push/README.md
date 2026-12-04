# 微信与 Android 日记提醒服务端

前端调用 `register_push_device({p_registration_id,p_binding_id,p_actor})`。binding_id 是每次登录/重新启用时生成并持久保存的 UUID；退出前调用同参数 `unregister_push_device`，先在本机禁用接收并清空绑定。服务端从 JWT 获取用户和 session_id，并检查 auth.sessions；每账户保留最新 5 台设备。RegistrationID 全局唯一，重新登记替换旧账号绑定，旧账号的延迟注销不会删除新绑定。

共享日记新增、内容变动及首次共享向当前空间另一成员排队。自动保存静默 60 秒，最长等待 2 分钟；发送后的后续编辑生成新的 event_id；仅时间戳等元数据变动保持静默。每收件人冷却 2 分钟。Cron 每分钟触发，因此还会有调度等待。任务最多尝试 3 次，3 分钟租约；24 小时后停止重试。客户端按 event_id 去重，解决发送成功但确认失败的重复投递。

发送自定义 message，不使用 notification：固定通用文字 + extras recipient_id / binding_id / event_id / space_id，不含标题、正文或坐标。客户端必须校验当前账号、当前 binding、当前空间和通知启用状态才显示本地通知；点击仅打开 App，再按当前登录身份取数据。进程被杀后普通通道可能收不到。

先应用两份通知迁移，部署 `wechat-notify` 和 `diary-push`。前者通过 Supabase Auth 核验用户令牌，并逐次检查当前会话。后者需关闭网关 JWT 校验，通过 Vault 内独立调度密钥校验身份。两个函数使用 Supabase 自动提供的服务端环境变量。配置 `JPUSH_APP_KEY` 和 `JPUSH_MASTER_SECRET` 后启用极光；缺少任一项时仍处理微信通知。

启用 pg_cron / pg_net；在 Vault 创建 `diary_push_url`；迁移已创建 `diary_push_dispatch_secret`，随后执行同目录 schedule.sql。该脚本单独配置，不随 schema migration 自动启用。pg_net 排队期间请求头中的调度 secret 可被有数据库登录能力的角色读取，应限制数据库登录权限。停用：`select cron.unschedule('diary-push-every-minute');`。

无需客户端提交收件人或调用派送接口；派送函数忽略请求正文，只读受控队列。仅 service_role 可执行 claim/targets/finish，应用角色无表访问权限。发送前逐设备再次校验共享记录、空间成员、软删除状态、设备归属及有效会话。

本地验证：`pnpm exec vitest run tests/diary-push-sql.test.ts tests/diary-push-worker.test.ts`。SQL 用 PGlite，HTTP 用内存 mock，不发送真实通知。真实送达须配置极光应用后在两账户安卓真机验证。

## 微信传输与数据库权限

Edge 函数通过 `service_role` 调用 `enqueue_wechat_request`，由数据库 `pg_net` 向固定 PushPlus HTTPS 地址发送预设消息。Edge 轮询 `read_wechat_response`，只取得就绪状态、HTTP 状态码和三位业务码。普通网站账号无权执行这两个 RPC。

当前线上 PostgREST 仅开放 `public` 和 `graphql_public`。指定 `Accept-Profile: net` 返回 HTTP 406 和 `PGRST106`。托管扩展的请求与响应表由 `supabase_admin` 持有，迁移角色执行 `REVOKE` 后仍保留既有 PUBLIC 授权。具有数据库直连及相应 SQL 权限的角色可以读取待发请求中的 PushPlus 令牌、验证码或调度密钥。部署时应保持 `net` 在 Data API 开放范围之外，并限制数据库直连权限。

## 微信绑定与投递

用户先在 PushPlus 完成 ClawBot 微信关联，再在日记应用明确同意发送验证码。绑定接口只接受 POST，支持 status、start、verify、test、unbind。六位验证码有效期 10 分钟，连续输错 5 次后需重新申请。验证码与测试提醒共用发送额度，每个账号和每个令牌均需间隔 60 秒，每个 UTC 日最多 10 次。提交的令牌按账号保存在 Supabase Vault，绑定后可跨会话使用。解绑和账号删除会移除对应凭据。

微信消息仅包含固定提醒文字、固定日记首页地址。绑定验证消息另外包含当次验证码。PushPlus 返回业务码 200 表示服务已经受理，实际到达需在绑定的微信中查看。[PushPlus ClawBot 文档](https://www.pushplus.plus/doc/channel/clawbot.html)

派送前在数据库核查空间双方成员、日记可见范围、绑定状态和任务租约，然后按事件及通道目标登记一次发送。服务明确限流时允许队列重试。连接超时或响应丢失可能发生在服务受理之后，此时保留发送登记，部分提醒可能漏达。其他目标的重试会跳过已登记目标。日记生成下一次提醒事件时清理旧发送登记。

本地执行 `pnpm exec vitest run tests/wechat-*.test.ts tests/diary-push-*.test.ts` 可检查账号绑定、有效会话、验证码期限、频控、权限、成员变化和模拟服务响应。
