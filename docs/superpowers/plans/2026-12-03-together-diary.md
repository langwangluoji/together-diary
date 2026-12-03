# Together Diary Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the approved local-first two-person diary with GitHub Pages hosting and Supabase integration.
**Architecture:** React UI consumes one typed record store. IndexedDB is the local source and pending mutation queue; PostgreSQL functions enforce membership and optimistic versions. Supabase auth and private storage handle accounts and photos.
**Tech Stack:** React, TypeScript, Vite, idb, Supabase JS, lucide-react, marked + DOMPurify, Vitest.
**Spec:** docs/superpowers/specs/2026-12-03-together-diary-design.md

## Global Constraints
- GitHub Pages; local files in E:\Document\FILE_package\日记项目.
- Exactly two members, invitation bound to verified email.
- Private data author-only, shared data current space members only.
- Offline edits preserved, conflicts never silently overwritten.
- No diary data or secrets in repository; no unverified claim of live sync.

## Review Focus
- Identity switches must not mix local accounts: store namespace test.
- Invite concurrent acceptance must enforce two-member cap: transaction lock and SQL test.
- Remote update versus pending edit must preserve both: sync decision tests.
- Date-only diary days must not shift timezones: date boundary tests.
- Malformed backups must not overwrite existing records: validation tests.

### Task 1: Local domain and persistence
Files: src/lib/model.ts, src/lib/db.ts, tests/model.test.ts, tests/db.test.ts, package.json, vite.config.ts.
Interfaces: RecordItem {id,kind,owner_id,space_id,visibility,payload,version,updated_at,deleted_at}; local records add pending/baseVersion/conflict. putLocal(namespace,item), getRecords(namespace), saveBlob(namespace,id,blob).
- [ ] Write failing tests for backup validation, day differences, visibility, conflict decisions and local persistence.
- [ ] Run pnpm test; observe missing behaviors.
- [ ] Implement validation, dates and IndexedDB transactions.
- [ ] Run tests and commit.

### Task 2: Server contract and synchronization
Files: supabase/migrations/001_initial.sql, src/lib/cloud.ts, src/lib/store.tsx, tests/sync.test.ts.
Interfaces: apply_record(record,expected_version), create_space(name,start_date), create_invite(email), accept_invite(token), leave_space(); records SELECT with RLS. Media paths uid/random-id.ext, access checked against visible records.
- [ ] Test remote/pending conflict, deleted records, account isolation.
- [ ] Implement transactional functions and private bucket policies, TypeScript auth/sync adapter, in-flight edit preservation and explicit local import.
- [ ] Run unit tests, SQL local verification where available, typecheck.
- [ ] Commit.

### Task 3: Complete application workflows
Files: src/App.tsx, src/components/*, src/pages/*, src/styles.css, public/manifest.webmanifest, src/sw.ts.
Interfaces: useDiary() exposes records,user,space,members,status,save,remove,restore,sync and auth methods. Pages consume payload by kind.
- [ ] Add workflow tests for recurrence/date/coupon rules and backup roundtrip.
- [ ] Implement dashboard, editor, calendar/list, space tools, album, settings and mobile navigation.
- [ ] Add safe Markdown rendering, image compression, drafts, conflict UI and offline shell.
- [ ] Run tests/build and browser inspect actual pages; commit.

### Task 4: Deployment and operational handoff
Files: .github/workflows/deploy.yml, README.md, docs/setup-supabase.md, scripts/*.
- [ ] Create source-only repository with existing GitHub credential, configure Pages Actions.
- [ ] Provision Supabase free project when user login is available, apply SQL, configure email redirects and build public config.
- [ ] Verify Pages deployment and actual live UI; verify two-user sync only when accounts available.
- [ ] Fresh whole-branch code review; fix material findings with regression tests.
- [ ] Record exact working capabilities and any external setup blocker.
