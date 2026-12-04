# 一生足迹 Android 安装包静态解析与两人日记结合方案

分析日期：2026-12-04。范围：官网下载样本、APK 清单解析、DEX 反汇编及资源结构检查。未运行 App，未读取任何用户轨迹，未测试对方服务器。本报告是技术设计依据，不代表手机端功能已经实现。

## 1. 样本与复核

来源链：https://steplife.cn/ → https://www.pgyer.com/yishengzuji → 该页面公开下载入口。

- 包名：com.lfb.android.footprint
- APK 内版本：3.0，versionCode 107。
- 大小：286,575,693 字节，约 273.3 MiB。
- SHA-256：2d0dc44b2ac7c63a972857a981e6ce4839d1ca64b033482f0e1ba62d15e020d9
- ZIP 全部条目 CRC 检查通过；这验证下载完整性，不等于签名信任认证。
- 最低 Android API 24，目标 API 35；包含 arm64-v8a、armeabi-v7a 两套原生库，4 个 DEX。
- 本次工具：Androguard（会话目录隔离安装）、Python zipfile、DEX 字符串与指令解析。未执行 APK。

样本和原始证据存放：`E:\Document\FILE_package\日记项目\research\steplife`。该目录通过本地 Git exclude 排除，未上传公开仓库。证据包括 inventory.json、manifest-summary.json、AndroidManifest.xml、dex-anchors.json、business-disassembly.txt、location-map-disassembly.txt。

## 2. 从安装包确认了什么

| 机制 | 本次证据 | 解释及适用边界 |
|---|---|---|
| Android 原生后台定位 | Manifest 声明前后台位置权限及 FOREGROUND_SERVICE_LOCATION；LocationService 的指令调用 startForeground | 后台采集应由 Android 服务承担；不是网页保持打开即可替代。权限声明不等于已经获得权限。 |
| 定位服务生命周期管理 | LocationService 包含 WakeLock、AlarmManager、onStartCommand、onDestroy、onTaskRemoved；退出分支包含停止记录和继续记录逻辑 | 可以借鉴显式记录状态和恢复机制；系统强行停止、厂商限制仍可能中断。 |
| 本地轨迹数据库 | librealmc.so、Realm Kotlin 类型和 StepDataRealmModel 字段/访问指令 | 已确认轨迹模型使用 Realm；不能仅据此断言所有数据都在 Realm 或全部已加密。 |
| 轨迹数据结构 | 字段包括 dataTime、latitude、longitude、altitude、hAccuracy、vAccuracy、speed、heading、distance、transportWay、importId、year/day | 轨迹不仅是一串坐标，还要保留时间、精度、来源和状态，便于筛选、修正与恢复。 |
| 多地图与定位组件 | libmapbox-maps.so、libmapbox-common.so、libtxmapengine.so、libtencentloc.so，业务定位管理器引用 | 包含 Mapbox、腾讯地图及定位组件；默认地图、切换条件与每条路径的实际调用仍需进一步核对。 |
| 大范围地图模块 | DEX 中存在 map/vectortile、VectorTileBuilder、HistoryRealmSnapshot、MapClusterDataService 等符号 | 表明有矢量瓦片/聚合相关实现；具体抽稀算法、阈值和性能尚不能只靠符号判定。 |
| 本地分类模型 | assets/StayClassifier.onnx、TransportClassifier.onnx 与 ONNX Runtime 库 | 模型命名对应停留和交通方式分类；尚未验证调用覆盖、输入特征、准确率。模型文件不移植到我们的产品。 |
| 备份与设备适配 | AutoBackupAlarmReceiver、YearlyBackupResult、TrackBackupRealmModel 符号，华为/小米等引导图片 | 存在自动备份/年度归档与厂商设置相关线索；不能据此认定具备我们的双方云中转和电脑归档协议。 |

这次已经完成真实 APK 的结构解析与部分业务反汇编。尚未完成全量源码还原、动态行为测试或电量实测；具体采样间隔、滤波阈值和分类精度不作为已验证结论。

## 3. 与我们的项目结合

### 手机：先记录，再同步

Android 原生定位服务 → 本地事务写入轨迹点 → 按时间分块 → 加密上传中转 → 对方授权设备接收 → Windows 归档确认。

现有网页继续承担日记编辑、轨迹查看和同步状态展示。Android App 可复用网页日记界面，但后台定位必须有原生模块；单纯把网站打包不能解决持续记录。我们的数据库建议采用 SQLite/Room，选择依据是增量同步、事务和迁移需求，不必为了模仿而照搬 Realm。

原始点建议包含：唯一 ID、记录设备、采集时间、经纬度、坐标系、精度、速度、方向、来源、轨迹段 ID。采集时间与服务器接收时间分开，原始观测与推断交通方式分开；设备时钟异常要保留可诊断信息。

### 地图：总览与每日细节分层

设计“人生总览—月/周—单日—某段行程”四层视图。总览使用简化线/瓦片，放大后加载细节；不把全部历史点同时加载。自己的路线用玫瑰色，对方授权路线用青绿色，同时用线型区分。底部日期面板提供日历、回放、里程和日记/照片标记。

缺测处断线，最新位置显示采集时间和精度；离线状态不能显示成实时在线。地图底图单独缓存，轨迹本地可用并不意味着所有底图离线可用。地图 SDK、瓦片服务和坐标转换需按各自许可及坐标系处理。

### 云端：有上限的中转区

最新状态、授权关系及小型索引可以留云；照片和历史轨迹按块归档。回收条件至少包括：电脑持久化落盘、哈希核验、接收方确认策略满足、保护期到期。单次电脑下载成功不足以立即删除唯一云端副本。

设定容量预警和上传暂停阈值；容量不足时手机继续本地排队。电脑开机后由桌面程序拉取和归档。电脑离线时，对方只能读取设备已有缓存与尚在云端的内容；如要求任意历史随时可取，需要持续在线主机或额外存储。

### 授权恢复 B 方案

个人轨迹默认私有。“本机记录”“分享当前位置”“分享历史路线”“管理员托管恢复”分别控制。对方接受配对不等于同意分享全部路线。

恢复中心提供“我的备份”和“已授权托管账户”入口。管理员仅能在账户持有人明确授权托管后查看/解密其数据，并要求重新验证身份、记录访问日志及通知；恢复生成新版本，原来的分享权限保持关闭。撤回授权能阻止后续访问，但不能召回已被下载的副本。该模式应准确说明管理员可解密，不能宣传为只有情侣双方可解密。

## 4. 应改进的安全细节

样本声明了悬浮窗、精确闹钟、电池优化豁免等权限。我们的首版按功能逐项申请，不整套照搬。Manifest 还出现 allowBackup=true、usesCleartextTraffic=true，并引用备份/网络规则；未解析全部规则前不能判定实际泄露或明文传输。我们的实现应配置最小化备份范围、HTTPS 规则和排除密钥的备份策略，并测试实际效果。

手机数据库和电脑归档都需要明确加密与密钥恢复方式。仅放进私有桶不能替代端侧加密；密钥不能放公开 GitHub、前端源码或与备份同目录的明文文件。原始 APK、反汇编代码、地图资源和模型均留作本地分析，不进入产品发行包。

## 5. 实施前验收重点

在荣耀和小米两台真机分别测试：锁屏行走、静止耗电、断网后补传、重启、划掉应用、权限撤回、定位精度降低、云满、电脑离线与归档中断。先把可靠保存和恢复跑通，再添加交通方式分类。

此报告可直接作为下一版 Android + 网页地图 + Windows 归档整体设计的依据；当前线上日记、权限和数据未因本次分析发生变更。


## 6. 深入定位调用补充

在 location-map-disassembly.txt 约 1410–1447 行的系统定位重启路径，已追踪到设置分支与 Android LocationManager.requestLocationUpdates 的参数：默认分支 1200 ms / 100 m；设置值 1 分支 1000 ms / 20 m；设置值 2 分支 2000 ms / 200 m。浮点距离已按 DEX 常量位模式解码核对。

这些是该条 GPS 请求路径的最短时间/距离参数，不代表实际每隔这么久一定得到位置，也不代表写入数据库或上传云端的频率。尚未确认这些设置值对应界面上的哪个模式；其他定位分支可能采用不同参数。因此我们的采样设置应通过双机耗电与完整性测试选择，不能直接用这些数字承诺效果。

地图相关反汇编进一步出现 LocalVectorTileServer 的内存缓存类、PhotoVectorTileDatabase、轨迹瓦片构建及缓存刷新协程，支持采用本地分层缓存的设计方向。具体性能及缓存失效完整性仍未做动态验证。
