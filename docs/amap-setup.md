# 高德内嵌地图配置

当前代理：`https://together-diary-map.3516118180.workers.dev/_AMapService`。Cloudflare Worker 已部署，完整代理坐标转换返回成功，本地真实浏览器已显示高德底图。安全密钥仍仅保存在 Supabase；Worker 不保存账号凭据或坐标日志。以下早期 Supabase 根路径限制已通过 Worker 解决。

网络注意：本机 curl/浏览器网络可访问 workers.dev，Python 直连曾超时；荣耀、小米的实际移动网络尚需验证。若 workers.dev 在手机网络不可达，应给 Worker 绑定可访问的自有域名，不能把代理部署成功当成所有网络都可达。

## 实际接入验证状态（2026-12-04）

凭据及服务端坐标转换已真实验证成功，返回 `status=1, info=ok`。当前官方 JS SDK 使用 `/v3/assistant/coordinate/convert`、分号分隔坐标，并携带 `platform=JS`。

浏览器实际加载发现：SDK 要求 `serviceHost` 中 `/_AMapService` 为一级路由，Supabase 的 `/functions/v1/amap-proxy/_AMapService` 会触发路径错误。因此下面原有 Supabase 地址配置仅供接口验证，**不能作为最终 JS SDK serviceHost 发布**。待配置独立根路径代理（建议 Cloudflare Worker）后再进行网页及 Android 的实际加载验收。当前高德分支尚未合并 main，线上仍为原地图。

网页和 Android WebView 使用官方 JS API 2.0，使用同一套地图组件。默认样式；保留双方配色、轨迹、精度范围和视角按钮。原始账号数据保持 WGS84，显示时通过官方接口分批转换为高德坐标，每批最多 40 点。

## 配置

1. 高德开放平台申请 **Web端（JS API）** Key 及配套安全密钥。在控制台配置网页域名限制；网页域名是 `langwangluoji.github.io`，Android WebView 来源是 `https://localhost`，需要实测高德控制台对本地来源的支持。该方案无需 Android SDK Key。
2. GitHub 仓库 Actions Variables 填入 `VITE_AMAP_KEY`（公开 Web Key）。
3. Supabase Edge Functions Secrets 填入 `AMAP_WEB_KEY`（相同 Key）及 `AMAP_SECURITY_JS_CODE`（安全密钥）。安全密钥不进入前端包、聊天或仓库。
4. 部署 `amap-proxy` 函数。代理仅接受本应用来源、匹配的 Web Key、有效 GPS 坐标转换请求，不转发任意 URL。Web Key 和来源限制不能代替账户身份认证，需在高德控制台设置合适配额及域名限制。
5. Actions Variables 配置 `VITE_AMAP_SERVICE_HOST=https://fxilhcnqgxatjphzffgo.supabase.co/functions/v1/amap-proxy/_AMapService`。
6. 重新构建网页和安卓包。两项 VITE 配置齐全才切换高德；未配置时沿用 OSM，不影响线上现有地图。

启用后地图视野和显示坐标会请求高德与代理服务。加载官方在线 SDK，不缓存离线地图包。用户记录、同步及归档流程不变。高德加载错误会显示重试，原有外部高德点位入口继续可用。

## 验收

配置后核验：真实 Key 加载、GPS 转换、地图和轨迹对齐、我/对方/双方聚焦、切换日期、静止刷新不关闭弹窗、网络失败提示、网页与 Android 来源、真机底图显示。代码测试通过不等于真实服务及真机验收通过。

参考：[官方加载方式](https://lbs.amap.com/api/javascript-api-v2/guide/abc/load)、[安全代理](https://lbs.amap.com/api/javascript-api-v2/guide/abc/jscode)、[坐标转换](https://lbs.amap.com/api/javascript-api-v2/guide/transform/convertfrom)。
