/** Tries to get around firestore.rules, through the same door that the website uses. */
import { expect, test } from '@playwright/test';
import { approve, newEmail, unapprove } from './pretend';

const DB = 'http://127.0.0.1:8080/v1/projects/demo-fretboard/databases/(default)/documents';
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

interface Who {
  uid: string;
  email: string;
  verified?: boolean;
  provider?: string;
}
/** The pretend database reads a sign-in that nobody signed. The real one checks Google's signature. */
function headers(who: Who | null): Record<string, string> {
  if (!who) return { 'Content-Type': 'application/json' };
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: 'https://securetoken.google.com/demo-fretboard', aud: 'demo-fretboard', auth_time: now, iat: now, exp: now + 3600,
    sub: who.uid, user_id: who.uid, email: who.email, email_verified: who.verified ?? true,
    firebase: { sign_in_provider: who.provider ?? 'google.com', identities: {} },
  };
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${b64({ alg: 'none', typ: 'JWT' })}.${b64(claims)}.` };
}

const get = async (who: Who | null, path: string) => (await fetch(`${DB}/${path}`, { headers: headers(who) })).status;
const remove = async (who: Who | null, path: string) => (await fetch(`${DB}/${path}`, { method: 'DELETE', headers: headers(who) })).status;
/** Saves the way the site does. `fields` and `stamp` allow for doing it wrong. */
async function put(who: Who | null, path: string, fields: Record<string, unknown> = { trainer: { stringValue: '{}' } }, stamp = true) {
  const name = `projects/demo-fretboard/databases/(default)/documents/${path}`;
  const write = { update: { name, fields }, ...(stamp ? { updateTransforms: [{ fieldPath: 'savedAt', setToServerValue: 'REQUEST_TIME' }] } : {}) };
  return (await fetch(`${DB}:commit`, { method: 'POST', headers: headers(who), body: JSON.stringify({ writes: [write] }) })).status;
}

let n = 0;
const someone = (more: Partial<Who> = {}): Who => ({ uid: `uid-${process.pid}-${Date.now()}-${n++}`, email: newEmail(), ...more });
async function member(more: Partial<Who> = {}) {
  const who = someone(more);
  await approve(who.email.toLowerCase());
  return who;
}

test('an approved person can save, read and delete their own progress', async () => {
  const me = await member();
  expect(await get(me, `progress/${me.uid}`)).toBe(404); // allowed, and nothing there yet
  expect(await put(me, `progress/${me.uid}`)).toBe(200);
  expect(await put(me, `progress/${me.uid}`)).toBe(200);
  expect(await get(me, `progress/${me.uid}`)).toBe(200);
  expect(await remove(me, `progress/${me.uid}`)).toBe(200);
});

test('capital letters in the address make no difference', async () => {
  const me = await member();
  expect(await put({ ...me, email: me.email.toUpperCase() }, `progress/${me.uid}`)).toBe(200);
});

test('nobody can reach the progress of someone else', async () => {
  const [me, other] = [await member(), await member()];
  await put(other, `progress/${other.uid}`);
  expect(await get(me, `progress/${other.uid}`)).toBe(403);
  expect(await put(me, `progress/${other.uid}`)).toBe(403);
  expect(await remove(me, `progress/${other.uid}`)).toBe(403);
  expect(await get(me, 'progress')).toBe(403);
});

test('signed out, or signed in but not approved, nothing opens', async () => {
  const stranger = someone();
  for (const who of [null, stranger]) {
    expect(await get(who, `progress/${stranger.uid}`)).toBe(403);
    expect(await put(who, `progress/${stranger.uid}`)).toBe(403);
    expect(await get(who, 'progress')).toBe(403);
    expect(await get(who, 'approved')).toBe(403);
    expect(await put(who, `approved/${stranger.email}`)).toBe(403);
    expect(await put(who, 'anything/else')).toBe(403);
  }
});

test('an approved address counts only when Google has checked it', async () => {
  const me = await member();
  for (const fake of [{ ...me, verified: false }, { ...me, provider: 'password' }, { ...me, provider: 'anonymous' }]) {
    expect(await get(fake, `progress/${me.uid}`)).toBe(403);
    expect(await put(fake, `progress/${me.uid}`)).toBe(403);
    expect(await get(fake, `approved/${me.email}`)).toBe(403);
  }
});

test('people can look themselves up on the list, and nobody else', async () => {
  const [me, other, stranger] = [await member(), await member(), someone()];
  expect(await get(me, `approved/${me.email}`)).toBe(200);
  expect(await get(stranger, `approved/${stranger.email}`)).toBe(404);
  expect(await get(stranger, `approved/${other.email}`)).toBe(403);
  expect(await get(me, `approved/${other.email}`)).toBe(403);
  expect(await remove(me, `approved/${other.email}`)).toBe(403);
  expect(await put(me, `approved/${stranger.email}`)).toBe(403);
});

test('taking someone off the list locks them out at once, but they can still delete', async () => {
  const me = await member();
  await put(me, `progress/${me.uid}`);
  await unapprove(me.email);
  expect(await get(me, `progress/${me.uid}`)).toBe(403);
  expect(await put(me, `progress/${me.uid}`)).toBe(403);
  expect(await remove(me, `progress/${me.uid}`)).toBe(200);
});

test('only progress of a sensible size can be saved', async () => {
  const me = await member();
  const at = `progress/${me.uid}`;
  const text = (s: string) => ({ trainer: { stringValue: s } });
  expect(await put(me, at, text('x'.repeat(30_000)))).toBe(200);
  expect(await put(me, at, text('x'.repeat(30_001)))).toBe(403);
  expect(await put(me, at, { trainer: { integerValue: '1' } })).toBe(403);
  expect(await put(me, at, { ...text('{}'), more: { stringValue: 'x' } })).toBe(403);
  expect(await put(me, at, {})).toBe(403);
  expect(await put(me, at, text('{}'), false)).toBe(403);
  expect(await put(me, at, { ...text('{}'), savedAt: { timestampValue: '2020-01-01T00:00:00Z' } }, false)).toBe(403);
  expect(await put(me, `${at}/more/1`)).toBe(403);
});

test('preferences follow the same rules, in their own document', async () => {
  const [me, other, stranger] = [await member(), await member(), someone()];
  const at = `preferences/${me.uid}`;
  const text = (s: string) => ({ choices: { stringValue: s } });
  expect(await get(me, at)).toBe(404);
  expect(await put(me, at, text('{}'))).toBe(200);
  expect(await get(me, at)).toBe(200);
  expect(await put(me, at, text('x'.repeat(10_000)))).toBe(200);
  for (const wrong of [text('x'.repeat(10_001)), { trainer: { stringValue: '{}' } }, { ...text('{}'), trainer: { stringValue: '{}' } }, { choices: { integerValue: '1' } }, {}]) expect(await put(me, at, wrong)).toBe(403);
  expect(await put(me, at, text('{}'), false)).toBe(403);
  expect(await put(me, `progress/${me.uid}`, text('{}'))).toBe(403);
  for (const who of [null, other, stranger]) {
    expect(await get(who, at)).toBe(403);
    expect(await put(who, at, text('{}'))).toBe(403);
    expect(await remove(who, at)).toBe(403);
  }
  expect(await get(me, 'preferences')).toBe(403);
  expect(await put(stranger, `preferences/${stranger.uid}`, text('{}'))).toBe(403);
  await unapprove(me.email);
  expect(await get(me, at)).toBe(403);
  expect(await put(me, at, text('{}'))).toBe(403);
  expect(await remove(me, at)).toBe(200);
});
