# WeChat reminders implementation plan

**Goal:** Add opt-in account-bound PushPlus ClawBot reminders alongside existing Android notification permission/location status.
**Architecture:** Supabase Vault holds per-user PushPlus tokens. Authenticated Edge endpoint starts a short-lived challenge, verifies code delivered to WeChat, exposes redacted status and unbind. Existing diary queue debounces shared diary changes and checks current space membership at send time. PushPlus receives generic text and a fixed public site URL, never diary content/location.
**Approved spec:** User approved WeChat + APP notifications, account binding/unbinding, merged autosave notifications, generic message. Provider is an implementation choice: PushPlus hosted ClawBot; user completes official binding and enters token only in website.

## Tasks
- [ ] Backend: challenge with rate/attempt limits, encrypted credential storage, account/session authorization, status/unbind/test; queue dispatch with WeChat provider and JPush optional.
- [ ] Frontend: WeChat binding card with provider instructions, password token entry, verification, status, test and unbind; reset on account changes; no token persistence.
- [ ] Verify permissions, worker behavior, client/build, Android build; deploy backend, Pages and signed release; document actual delivery remains pending user binding.

## Constraints
- No secrets in logs, repo, URLs, localStorage or API responses. No service key in browser.
- Explicit consent before sending challenge; pending token cannot receive diary updates until verified.
- Bindings follow account, not login session; verify active session for account changes. One token per diary account; prevent token takeover across accounts.
- Rate limit sends, bound payloads and retries; distinguish provider accepted from actually delivered.
- Preserve Android location notifications; JPush remains optional and unconfigured UI must be honest.
- No real private diary used in tests.

## Preflight
| Tasks | Interface | Ruling |
| Backend / UI | POST wechat-notify action status/start/verify/unbind/test | Shared contract must be sent before UI implementation |
| Backend / dispatch | verified account binding only | Recheck membership and binding before send |
| Backend | code, retries, vault | Tests cover auth, rejection, secrets and expiry |
| UI | account switch async response | Cancel stale response and clear secrets |
| Release | JPush missing config | WeChat operates independently, native permission still works |

## 验证记录（2026-12-04）

- 202 项自动测试通过，网页与 Edge TypeScript 构建通过。
- 两份功能迁移和定时派送迁移已部署；wechat-notify、diary-push 已启用。
- 线上未登录调用返回 401；微信凭证管理 RPC 仅 service_role 可执行。
- 线上数据库回滚测试验证 Vault 加密凭证存取、验证码校验及解绑删除；没有向真实微信发送测试数据。
- 每分钟调度返回 HTTP 200；安卓 ARM 发布编译和 x86 模拟器通知测试通过（模拟器专用构建不加载 ARM 推送原生库）。
- 用户已激活 PushPlus。首次验证码请求失败，已加入仅状态码的诊断和明确重试提示；真实微信收件仍在联调。

2026-12-04 联调结果：Edge 到 PushPlus 直连超时，已改为固定地址的 pg_net 发送并部署。真实用户确认收到验证码且完成绑定。累计 204 项测试通过。托管 pg_net 的平台 ACL 未能由项目 postgres 撤销，已实测 net Data API 访问被 406 拒绝，入队/读取 RPC 对 anon 与 authenticated 均无 EXECUTE 权限。不要向非受信任的人授予数据库直连权限。安卓 v0.5.0-beta（versionCode 23）已发布，固定签名校验通过；两人日记正文自动提醒仍建议在两台真机完成日常使用验收。
