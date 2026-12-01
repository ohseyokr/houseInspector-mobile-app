# Security Specification (Phase 0 — Payload-First TDD)

## 1. Data Invariants
1. A user cannot assign themselves the `admin` role in `/users/{userId}/public/profile`.
2. Private PII (`/users/{userId}/private/info`) is readable and writable only by `userId == request.auth.uid` or verified bootstrapped admins (`uofficekr@gmail.com`, `ohseyokr@gmail.com`).
3. Every `/users/{userId}/ai_chats/{chatId}` write requires `uid == request.auth.uid`, strict key allowlisting (`hasAll`/`hasOnly`), bounded prompt/response lengths, and server-verified `request.time`.
4. Every `/traffic_events/{eventId}` write requires `email_verified == true`, `uid == request.auth.uid`, valid regex ID (`^[a-zA-Z0-9_\-]+$`), valid `eventName` (`^[a-z0-9_]+$`), and `createdAt == request.time`. List queries enforce `resource.data.uid == request.auth.uid || isBootstrappedAdmin()` with zero `get()`/`exists()` reads.
5. Terminal state lock on `/synced_reports/{reportId}` prevents non-admin updates once `status == 'approved'`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read/write** on `/traffic_events/evt_1` (`request.auth == null`).
2. **Unverified email write** (`email_verified == false`) claiming admin email `uofficekr@gmail.com`.
3. **Self-assigned admin escalation**: creating `/users/user123/public/profile` with `role: "admin"`.
4. **Cross-user PII read**: `userA` reading `/users/userB/private/info`.
5. **Cross-user AI chat spoofing**: `userA` writing `/users/userB/ai_chats/chat_1` with `uid: "userB"`.
6. **Shadow / Ghost field injection**: creating `/traffic_events/evt_2` with extra field `isAdminOverride: true`.
7. **ID poisoning**: creating `/traffic_events/` with document ID `../evil$id` or >128 chars.
8. **Type / Value poisoning**: setting `prompt` in `ai_chats` to a boolean or 10KB string (`> 4000`).
9. **Client timestamp forgery**: creating `traffic_events` with `createdAt` different from `request.time`.
10. **Immutable field tampering**: updating `/users/{uid}/public/profile` and changing `uid`.
11. **Terminal state bypass**: non-admin updating `/synced_reports/{id}` when `existing().status == 'approved'`.
12. **Blanket list scraping**: unauthenticated or non-admin listing all `/traffic_events` without matching `uid`.
