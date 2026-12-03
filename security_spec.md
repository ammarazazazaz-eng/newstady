# STUDYMATE Firestore Security Specification

## 1. Data Invariants
1. **PII Isolation**: User email addresses and private DND/notification settings are stored exclusively in `/users/{userId}/private/settings` and are only readable/writable by `userId == request.auth.uid`.
2. **Identity Integrity**: Every user-owned document (`/studySessions`, `/studyGoals`, `/calendarEvents`, `/aiConversations`) enforces `uid == request.auth.uid` on create and immutability of `uid` and `createdAt` on update.
3. **Anti-Cheat Rewards**: Initial profile creation requires `totalPoints == 0`, `totalHours == 0`, `completedSessions == 0`, `streakDays == 0`, `level == 'Beginner'`, and empty `badges`. Profile reward updates must be bounded and accompanied by a verified `StudySession` document (`pointsAwarded <= 200`, `durationMinutes <= 240`, non-empty `verificationSignature`).
4. **Master Gate Subcollections**: Room subcollections (`/members`, `/messages`, `/resources`) check `exists(/databases/$(database)/documents/rooms/$(roomId))`. Direct conversation messages (`/conversations/{conversationId}/messages`) verify `request.auth.uid in get(/databases/$(database)/documents/conversations/$(conversationId)).data.participantIds`.
5. **Private Room & Conversation Isolation**: Private study rooms are only listable/readable by their host or invited/joined users; direct conversations are only readable/listable when `request.auth.uid in resource.data.participantIds`.
6. **Temporal Integrity**: `createdAt` and `updatedAt` fields must equal `request.time` on creation/modification.
7. **Strict Key & Size Guards**: Every document enforces `keys().hasAll(...)` and `keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update, `isValidId()` on path variables, and `.size()` limits on every string and array.

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. **Identity Spoofing on Profile**: Creating `/users/victimUid` while signed in as `attackerUid` -> `PERMISSION_DENIED`.
2. **PII Snooping**: Reading `/users/victimUid/private/settings` as `attackerUid` -> `PERMISSION_DENIED`.
3. **Point Inflation Cheat**: Updating own `/users/attackerUid` with `totalPoints: 999999` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: Creating `/rooms/room1` with extra field `isOfficial: true` -> `PERMISSION_DENIED`.
5. **Unverified Email Write**: Writing to `/rooms/room1` when `request.auth.token.email_verified == false` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Creating `/studyGoals/<200-char-invalid-id!@#>` -> `PERMISSION_DENIED`.
7. **Immutable Owner Tampering**: Updating `/studyGoals/goal1` to change `uid` to `victimUid` -> `PERMISSION_DENIED`.
8. **Client Timestamp Forgery**: Creating `/studySessions/sess1` with backdated `completedAt` != `request.time` -> `PERMISSION_DENIED`.
9. **Private Conversation Eavesdropping**: Listing `/conversations` without `participantIds` containing `request.auth.uid` -> `PERMISSION_DENIED`.
10. **Non-Participant Message Injection**: Writing to `/conversations/conv1/messages/msg1` when not in `conv1.participantIds` -> `PERMISSION_DENIED`.
11. **Friend Request Impersonation**: Creating `/friendRequests/req1` with `fromUid: 'otherUser'` -> `PERMISSION_DENIED`.
12. **Terminal State Bypass**: Updating a `friendRequests` document after `status == 'accepted'` or `'rejected'` -> `PERMISSION_DENIED`.
