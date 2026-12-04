# 账号自动同步与情侣地图实施计划

> 执行方式：本会话实施；使用 executing-plans，完成后独立审查。用户已有直接开发部署授权。

**Goal:** 登录即同步，主动共享情侣最新位置，简化地图与恢复操作。
**Architecture:** Vault 托管独立用途密钥；受限 RPC 管理配对位置；原生后台仅写最新位置；沿用现有密文归档。
**Tech Stack:** React、TypeScript、Capacitor Java、Supabase PostgreSQL/Vault、Leaflet。
**Spec:** ../specs/2026-12-04-account-location-design.md

## Global Constraints
- 不自动开启系统定位；空间绑定后默认互享足迹和位置，不读取用户实际私密内容或输出密钥。
- 不删除原数据，旧信封保持兼容，账号和用途隔离。
- 新鲜位置阈值五分钟；设备写入凭据有效期 30 天。

## Review Focus
- 同一账号多设备、切换账号时异步请求和本机缓存隔离。
- 历史授权不应取得 snapshot 密钥。
- 解除配对、重配以及撤销后最新位置不可继续读取。
- 旧点重传、未来坐标、失效设备凭据不得覆盖最新点。
- 旧加密档迁移与离线重试不丢点，地图刷新不强行移动视图。

### Task 1: 数据接口与权限
- [ ] 在 tests/account-location-sql.test.ts 加入 PGlite 行为测试并观察失败。
- [ ] 新迁移实现 relay_account_key(owner,kind,actor)、couple_state(actor)、couple_share(field,enabled,space,actor)、couple_position(point,actor)、couple_checkin(note,space,actor)、设备注册/写入/撤销接口。
- [ ] Vault 在测试中使用最小适配表，生产使用真实 Vault；验证授权、撤销、用途隔离和时间校验。

### Task 2: 自动同步与地图
- [ ] 测试新鲜度、距离和自动同步无需口令、默认不请求位置。
- [ ] 新增 account-keys.ts、couple.ts、presence.ts；改 TracksPage/TrackMap 和样式。
- [ ] RelayPanel 默认账号密钥，旧口令置于高级恢复；导出个人恢复密钥文件。
- [ ] 全套测试和生产构建。

### Task 3: 原生位置同步
- [ ] Android 仪器测试 Keystore 凭据存取、清除及输出格式。
- [ ] 新增 LatestUploader.java；凭据不含账号 token，后台仅更新最新位置；通知停止后终止上传，登出清除。
- [ ] 桥接启动配置、续期和退出清理；同签名增版本 APK。

### Task 4: 验证与发布
- [ ] 独立审查和问题修复，SQL 真实迁移及无私密数据权限核验。
- [ ] 移动/桌面 UI 检查、完整测试、GitHub push、Pages/Android workflow 验证。
- [ ] 发布 APK、更新使用说明和保存路径。
