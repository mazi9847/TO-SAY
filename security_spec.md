# Security Specification & Threat Model

## 1. Data Invariants
1. **PII Isolation**: User email addresses and private preferences (`theme`, `chatWallpaper`, notification flags) live exclusively in `/users/{userId}`, readable and writable only by `request.auth.uid == userId` with `email_verified == true`. `/publicProfiles/{userId}` contains zero PII.
2. **Conversation Membership Master Gate**: No user can read, list, create, update, or delete messages in `/conversations/{conversationId}/messages/{messageId}` unless `/conversations/{conversationId}/members/{request.auth.uid}` exists.
3. **Identity Integrity**: Every created `Message`, `Story`, `UserReport`, or `CallSession` must assert `senderId == request.auth.uid` / `authorUid == request.auth.uid` / `reporterUid == request.auth.uid` / `callerUid == request.auth.uid`.
4. **Temporal Integrity**: `createdAt`, `updatedAt`, `joinedAt`, `blockedAt`, `addedAt`, `viewedAt`, `startedAt` must equal `request.time` on creation, and `updatedAt == request.time` on updates. Immutable timestamps (`createdAt`, `joinedAt`, `startedAt`) cannot be altered after creation.
5. **Group RBAC**: Only conversation members with `role == 'admin'` can add/remove members, promote/demote roles, or update group name, description, photo, and announcements.
6. **Terminal State Locking**: Once a `CallSession` reaches `'ended'`, `'rejected'`, or `'missed'`, no further mutations are permitted.
7. **Volumetric Bounds**: Every string field enforces `.size() <= MAX` matching `firebase-blueprint.json`, every path ID enforces `^[a-zA-Z0-9_\-]+$`, and reaction lists are strictly bounded (`<= 50` entries per emoji key).
8. **Admin Sign-Up Approval Gate**: New registrations create a pending document in `/signupRequests/{userId}` (`status == 'pending'`). Creation of `/users/{userId}` and `/publicProfiles/{userId}` is blocked unless `/signupRequests/{userId}.status == 'approved'` (set exclusively by `isAdmin()`), preventing unapproved sign-ups from completing onboarding or accessing social/chat collections.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **PII Leak Read**: User B calls `get(/users/userA)` -> `PERMISSION_DENIED`.
2. **Unverified Token Write**: User with `email_verified: false` writes to `/publicProfiles/{uid}` -> `PERMISSION_DENIED`.
3. **Shadow Ghost Field Injection**: User creates `/publicProfiles/{uid}` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
4. **Identity Spoofing on Message**: User A creates a message in a shared chat with `senderId: "userB"` -> `PERMISSION_DENIED`.
5. **Non-Member Message Snooping**: User C (not in `members`) attempts `list(/conversations/chat1/messages)` -> `PERMISSION_DENIED`.
6. **Non-Admin Group Hijack**: Regular group member attempts to update `conversations/group1.announcement` or `members/userC.role = "admin"` -> `PERMISSION_DENIED`.
7. **Timestamp Forgery**: User submits a message with backdated `createdAt: Timestamp(2020-01-01)` instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: User attempts to write `/conversations/../../etc/passwd` or a 500-char ID -> `PERMISSION_DENIED`.
9. **Value Poisoning on Update**: Sender edits a message with a 10,000-character string exceeding `maxLength: 4000` -> `PERMISSION_DENIED`.
10. **Terminal Call Mutation**: Caller attempts to change a `calls/{callId}` document from `status: "ended"` back to `"accepted"` -> `PERMISSION_DENIED`.
11. **Inbox Hijack**: User A updates `users/userB/chats/chat1` setting `archived: true` -> `PERMISSION_DENIED`.
12. **Call Eavesdropping**: User C (neither `callerUid` nor `calleeUid`) attempts `get(/calls/call1)` -> `PERMISSION_DENIED`.
