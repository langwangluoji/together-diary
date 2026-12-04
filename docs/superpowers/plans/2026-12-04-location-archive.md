# Android 足迹与加密归档 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** 实现可测试的 Android 本地采集、网页地图、加密云中转和电脑归档，同步 GitHub。
**Architecture:** 独立轨迹模块与现有日记共用账号。云端密文中转与授权恢复，原生设备可靠本地写入。
**Tech Stack:** React/TypeScript, Capacitor/Android Java or Kotlin, Leaflet, Supabase/PostgreSQL, Node.
**Spec:** docs/superpowers/specs/2026-12-04-location-archive-design.md

## Global Constraints
- 用户主动授权位置、分享、归档；现有日记不迁移不删除。
- 对外协议 TrackPoint、relay_items 与 envelope 按 spec；秘密不进入 Git。
- 同步现有仓库已授权，main 发布前所有可运行检查通过。

## Review Focus
- 账户切换中异步位置写入须保持原账户隔离。
- 撤销分享后已排队上传不改变为共享；服务端查当前授权。
- 错密码/密文损坏不能恢复空数据覆盖原件。
- 电脑中断写入不能回执成功或清理云副本。
- GPS 大时间断档不连接成虚构路线。

### Task 1: Encrypted relay and recovery
Files: src/features/relay/*, supabase/migrations/*relay*, tests/relay*. Interfaces: documented in src/features/relay/README.md before implementation; crypto encrypt/decrypt immutable identity AAD, client upload/list/receipt/grant/revoke, RelayPanel accepts buildBackup/importBackup from diary context. SQL uses existing auth.uid and membership. Tests red then green for encryption, RLS, revoke and GC eligibility. Do not deploy before controller review.
- [x] Write failing crypto/SQL authorization tests; run focused tests.
- [x] Implement encryption, limited authenticated RPCs, client and recovery UI.
- [x] Run focused tests and document interface and limitations.

### Task 2: Android native recorder
Files: android/*, capacitor.config.*, .github/workflows/android.yml, docs/android.md. Interface Capacitor plugin TogetherLocation: start({ownerId,mode:'daily'|'trip'}), stop(), status()->{recording,ownerId,count}, read({ownerId,limit})->{points:TrackPoint[]}, acknowledge({ownerId,ids:string[]}). Register plugin; pin Capacitor compatible version and tell root dependencies needed. Capture uses Keystore AES encryption and account-specific records, no automatic restart against consent. Build workflow installs dependencies, bundles local website, sync and Gradle assembleDebug. Tests for filtering/serialization where practical; actual native build required in CI.
- [x] Specify tests for point validation and account isolation; run failing tests where JVM available.
- [x] Implement local service/plugin and CI build, document device consent and pending true background cloud upload.
- [x] Verify native build or report precise blocker; no fabricated runtime validation.

### Task 3: Windows archive
Files: desktop/*, tests/archive*. Interface REST relay_items and receipt RPC from Task1; archive SHA256 is hash of canonical JSON envelope encoded UTF8 (JSON.stringify). Token DPAPI, atomic write/read verify, path uuid validation, no delete without owner opt-in and server conditions. Provide --help, --once, polling and opt-in start-at-logon setup; document independent node runtime requirement. Shared crypto format as Task1.
- [x] Test traversal, digest mismatch, interrupted save before receipt.
- [x] Implement CLI archive and safe scheduled-task installer.
- [x] Run tests, --help, simulated integration.

### Task 4: Web tracks/integration
Files: src/features/tracks/*, src/App.tsx, src/styles.css, package.json/lock, tests/tracks*. Track persistence and map renderer, native adapter, browser foreground capture, date/source filters/playback, sync encrypted batches via Task1. Keep settings explicit and surface failures.
- [x] Tests red then green for validation, gaps, account namespace and async capture.
- [x] Implement map and capture UI + archive/recovery navigation.
- [x] Integrate tasks; run pnpm test, pnpm build and fresh review.

### Task 5: Publish/verify
- [x] Review security and failure behavior; fix findings.
- [x] Apply additive SQL migration after local RLS tests; inspect live schema/advisors.
- [x] Commit only original sources; push GitHub; verify Pages and Android workflow results.
- [x] Update README/progress and provide exact save paths, URLs and remaining hardware checks.

Validation: implementation and publication complete for the explicitly scoped first version. 96 automated tests (93 baseline additions + 3 magic-link fix), final native build/device tests and Pages workflow successful. Actual Honor/Xiaomi field testing pending; native background network sync and original-media migration are documented follow-on work.
