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
