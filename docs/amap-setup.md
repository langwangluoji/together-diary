# 高德地图部署与验证

网页：https://langwangluoji.github.io/together-diary/
安装包：https://github.com/langwangluoji/together-diary/releases/tag/v0.3.1-beta.1
应用提交：23a22c2e7727f2b9e1d3157ce4763900663518a7。

## 当前接入

网页和 Android WebView 使用官方高德 JS API 2.0。GitHub Actions 变量 VITE_AMAP_KEY 为公开 Web端 Key；VITE_AMAP_SERVICE_HOST 为 https://together-diary-map.3516118180.workers.dev/_AMapService 。安全密钥 AMAP_SECURITY_JS_CODE 与对应 AMAP_WEB_KEY 仅保存在 Supabase Edge Functions Secrets。

Cloudflare Worker 将根路径请求转发到固定 Supabase 函数，由后者附加安全密钥访问高德。Worker 不转发账号 Cookie/Authorization，不缓存坐标响应，不启用应用观测日志。基础设施仍可能记录请求元数据。公开 Key 和来源限制不能替代账号身份认证，须结合高德控制台配额限制使用。

显示坐标通过官方 /v3/assistant/coordinate/convert 接口转换，每批最多 40 点、分号分隔；原始数据保持 WGS84。高德处理底图视野与显示坐标。私密日记、两人空间同步和本机归档规则不变。不开启离线地图批量下载。

## 实际验证（2026-12-04）

- 119 项测试和生产构建通过；后续运行相关 10 项地图测试通过。
- Cloudflare → Supabase → 高德的真实请求返回 status=1、info=ok。
- 本地真实浏览器的桌面与 390px 手机视口均显示高德底图，未采集用户实际位置。
- Pages 发布成功，线上资源确认使用新的 Worker 地址。
- Android 构建与模拟器测试成功：运行 47270224790。
- APK 版本 0.3.1-beta，versionCode 13；固定签名与旧版本一致，可覆盖安装。
- APK SHA-256：17ad5df998c29db5a34c81dc60d942d077b04f7bd33325c95409d38a9278df33。

手机实际网络、后台耗电与系统唤起高德尚未在荣耀、小米真机验收。本机浏览器/curl 网络可访问 workers.dev，Python 直连曾超时；若手机网络无法访问代理，需给 Worker 绑定可访问的自有域名并更新 VITE_AMAP_SERVICE_HOST 后重建。网页最终浏览器导航曾超时，发布资源另通过 HTTP 核验；不把本机视口测试视为真机测试。

## 维护

Worker 源码：cloudflare/amap-proxy/worker.mjs；部署命令：pnpm dlx wrangler@4.170.0 deploy --config cloudflare/amap-proxy/wrangler.jsonc 。使用 Cloudflare 免费 Worker，本次未购买付费服务。Wrangler 登录采用官方本机配置存储；Windows Keyring 方案未成功，登录配置不在项目仓库中。

高德要求 /_AMapService 为一级路由，不能直接把带 /functions/v1/... 的 Supabase URL 用作 SDK serviceHost。Worker 使用 manual 重定向模式并拒绝 3xx，兼容当前 Cloudflare 运行时。

参考：https://lbs.amap.com/api/javascript-api-v2/guide/abc/jscode
