# Android 足迹与加密归档设计

用户于 2026-12-04 批准实施并同步现有 GitHub。范围：Android 自动定位、本地持久化、网页地图、加密中转、电脑开机归档、显式授权恢复 B。保持现有日记数据及权限；不自动迁移/删除历史数据，不自动开启定位或分享。

## 接口与实现决策
- Android 使用 Capacitor 容器复用现有页面，独立原生前台定位服务，Android Keystore 加密本地坐标，按账户隔离。普通浏览器仅前台定位。原生后台采集持续本地落盘；网页打开后桥接读取并同步，后台上传若未实现须明确标示。
- TrackPoint: {id:string, capturedAt:number(ms), latitude:number, longitude:number, accuracy:number(m), altitude?:number, speed?:number, heading?:number, segmentId:string, source:'android'|'browser', coordinateSystem:'WGS84'}。无定位不造点，超过 10 分钟间隔/segmentId 改变断线。
- 前端独立 IndexedDB 轨迹库，按账户隔离，GPS 不塞入现有 records。地图以 Leaflet 展示真实 WGS84 点，OSM 底图保留 attribution；不预下载瓦片。用户主动开启地图时才加载外部瓦片；默认显示隐私说明。自己玫瑰色、对方青色虚线。日期筛选和回放。地图访问向底图服务透露浏览区域。
- 云中转采用独立 relay_items 表：id uuid, owner_id uuid, kind(track|snapshot), envelope jsonb, sha256 text, bytes bigint, created_at timestamptz。envelope 使用 AES-256-GCM 与 PBKDF2-SHA256 随机盐、12-byte IV、310000 次迭代；口令至少 12 字符；AAD 绑定 id/owner/kind。纯密文进入云。口令由用户一次配置，设备会话解锁；跨设备/伴侣/恢复管理员需由本人安全传递恢复口令，口令不发送服务器。不能从账号密码重建密钥。
- 显式 relay_grants(owner_id,grantee_id,scope history|archive)。history 限当前情侣成员；archive 为用户指定邮箱的已注册账号且单独授权，管理员可解密须另获得恢复口令；撤回不能删除已下载副本。恢复审计服务器记账户、对象、操作，不记录内容。
- relay_receipts 为 archive/received 回执，内容哈希必须与 item 相同；电脑先 fsync/原子改名/重读 SHA256 再提交 archive 回执。清理只能本人主动开启，保留至少 7 天，archive 回执及当前 history 接收者 received 回执齐全；归档回执可以来自本人电脑或当前获 archive 授权的账户。初版默认关闭自动云回收。
- 快照通过现有 buildBackup() 生成后加密，可以通过既有 importBackup() 在本人账户恢复。管理员恢复界面仅显示本人获明确 archive 授权的数据，记录审计，解密导出给原账户恢复；不能伪装成所有账号私有文件的全局浏览器。
- Windows 命令行/托盘前置方案：Node CLI，浏览器通过手动粘贴短期会话或邮箱 OTP 登录，token 存 Windows DPAPI（不保存明文）；启动任务为当前用户登录时触发，不保证未登录桌面时工作。归档根由用户显式选择；路径安全验证、只存密文、原子写入、配额/失败不删除本地。不自动给本机启用任务。
- CI 构建 Android debug 测试 APK（醒目标示非正式签名），未来发布签名另配置；不把 APK/样本提交仓库。真机后台、电量结果必须由两台手机验证。

## 验收
现有测试继续通过；新增轨迹校验/断段/隔离、加密篡改和错密码、RLS 越权及撤销、回收前置条件、电脑路径穿越及中断写入测试；Web 生产构建及 Android CI assembleDebug；GitHub push 和 Actions 结果核验。真机和实际电脑启动测试未进行时诚实列明。
