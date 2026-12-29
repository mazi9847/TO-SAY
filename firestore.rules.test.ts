/**
 * Adversarial security rules verification suite for the Dirty Dozen payloads.
 * Intended for execution against the Firestore Emulator (@firebase/rules-unit-testing).
 */

export const DIRTY_DOZEN_CASES = [
  {
    id: 'DD-01',
    name: 'PII Leak Read on /users/{userId}',
    actor: { uid: 'userB', email_verified: true },
    operation: 'GET /users/userA',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Unverified Email Write',
    actor: { uid: 'userA', email_verified: false },
    operation: 'SET /publicProfiles/userA',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Shadow Ghost Field Injection',
    actor: { uid: 'userA', email_verified: true },
    operation: 'SET /publicProfiles/userA with { isAdmin: true }',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Identity Spoofing on Message',
    actor: { uid: 'userA', email_verified: true },
    operation: 'CREATE /conversations/c1/messages/m1 with { senderId: "userB" }',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Non-Member Message Snooping',
    actor: { uid: 'outsider', email_verified: true },
    operation: 'LIST /conversations/c1/messages',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Non-Admin Group Announcement Escalation',
    actor: { uid: 'memberUser', email_verified: true },
    operation: 'UPDATE /conversations/group1 { announcement: "Hacked" }',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Backdated Timestamp Forgery',
    actor: { uid: 'userA', email_verified: true },
    operation: 'CREATE /conversations/c1/messages/m2 with client timestamp',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Oversized / Malformed Path ID Poisoning',
    actor: { uid: 'userA', email_verified: true },
    operation: 'CREATE /stories/invalid$id*with!bad@chars',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Oversized Message Value Poisoning',
    actor: { uid: 'userA', email_verified: true },
    operation: 'UPDATE /conversations/c1/messages/m1 with 5000-char text',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Terminal Call State Mutation',
    actor: { uid: 'userA', email_verified: true },
    operation: 'UPDATE /calls/call1 from status=ended to status=accepted',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Cross-User Inbox Archive Mutation',
    actor: { uid: 'userA', email_verified: true },
    operation: 'UPDATE /users/userB/chats/c1 { archived: true }',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Third-Party Call Signaling Eavesdrop',
    actor: { uid: 'outsider', email_verified: true },
    operation: 'GET /calls/call1',
    expected: 'PERMISSION_DENIED',
  },
] as const;
