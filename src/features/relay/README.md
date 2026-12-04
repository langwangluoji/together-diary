# 加密中转接口

浏览器通过 client.ts 使用 uploadRelay(ownerId, kind, payload, passphrase, id?) 上传，listRelay(kind?) 分页读取可见对象，readRelay<T>(item, passphrase) 验证并解密，acknowledgeRelay(item, role, actor) 发送回执。RelayPanel 从日记上下文取得账户和备份接口。

RelayItem 字段为 id、owner_id、kind、envelope、sha256、bytes、created_at。kind 为 track 或 snapshot。UTF-8 JSON.stringify([id,owner_id,kind]) 为 GCM AAD。加密信封固定按 v、salt、iv、ciphertext 顺序紧凑序列化，sha256 和 bytes 按该 UTF-8 字节串计算。标准 Base64 编码 16 字节随机盐、12 字节 IV 和带 128 位认证标签的密文。PBKDF2-SHA256 使用 310000 次迭代，派生 AES-256-GCM 密钥。

电脑调用 relay_archive_page(p_after uuid,p_limit integer) 按 UUID 升序读取当前授权的全部对象，每轮从 null 重新开始。完成本地持久化验证后调用 relay_receipt(p_item uuid,p_role text,p_sha256 text,p_actor uuid)。历史授权只覆盖轨迹，归档授权覆盖轨迹和快照。登录凭据与恢复口令各自独立。

可靠重试使用 prepareRelay(ownerId,kind,payload,passphrase,id?) 生成 RelayItemUpload，持久保存该密文后调用 putRelay(prepared)。重试同一密文与编号会返回原编号，重复编号且密文不同会失败。

电脑可以归档自己的密文，也可以归档其他账户显式委托的对象。回收要求本人主动开启、上传满七天、本人或当前归档受托人的匹配回执，以及全部当前历史足迹接收人的匹配回执。每次实际清理由本人调用 relay_collect(p_actor uuid) 发起。浏览器能从电脑归档 snapshot 文件夹选择保留 UUID 原名的 JSON 快照，以原账户和口令恢复私人副本。恢复后请保留独立归档。查看受托密文和提取快照会写入服务器审计记录。已下载的副本可离线使用。


网页列表 relay_page 仅返回对象元数据，包含当前账户能否发送历史回执的 can_receive。解密前 readRelay 按单个编号重新校验授权并获取密文。电脑分页包含已有回执的对象，使新的归档盘可重新下载。客户端将初始登录账户作为 p_actor 一并发送给授权、撤回、回执及云回收 RPC，服务端核对当前会话。每个账户密文合计 64 MiB，单个对象 16 MiB；超限快照可使用本地备份。

云端回收后保留对象编号、作者、类型、长度、时间及 SHA-256。受托人选择电脑归档文件时，服务器核查当前归档授权并记录恢复操作，网页校验归档密文再解密导出。原作者也可以通过本人账户和口令直接导入电脑归档。快照仅包含本人创作的日记记录和引用的照片。
