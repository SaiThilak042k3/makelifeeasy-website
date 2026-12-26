// Attacks database.rules.json on the emulator (npm run test:rules). No Firebase project or key is used.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { beforeEach, test } from 'node:test';

const base = `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST}`;
const ns = 'ns=demo-expense-tracker';
const call = (method, path, body, owner) =>
  fetch(`${base}/${path}.json?${ns}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: owner ? { Authorization: 'Bearer owner' } : {},
  });
const asOwner = async (method, path, body) => {
  const response = await call(method, path, body, true);
  assert.equal(response.status, 200);
  return response.json();
};
const now = { '.sv': 'timestamp' };
const one = { '.sv': { increment: 1 } };
const id = (n) => String(n).padStart(20, 'a');
const person = (more) => ({ email: 'a@example.com', test: true, consent: true, at: now, ...more });
const signUp = (key, more, gate) => ({
  [`signups/${key}`]: person(more),
  'gate/last': key,
  'gate/at': now,
  'gate/count': one,
  ...gate,
});
const send = async (body) => (await call('PATCH', '', body)).status;
const saved = async () => Object.keys((await asOwner('GET', 'signups')) ?? {}).length;
/** As if the last sign-up was long enough ago. */
const letGo = () => asOwner('PATCH', 'gate', { at: Date.now() - 2001 });

const rules = await readFile(new URL('database.rules.json', import.meta.url), 'utf8');
const put = await fetch(`${base}/.settings/rules.json?${ns}`, {
  method: 'PUT',
  headers: { Authorization: 'Bearer owner' },
  body: rules,
});
assert.equal(put.status, 200, await put.text());

beforeEach(() => asOwner('PUT', '', { open: true }));

test('a sign-up is saved once, with the gate', async () => {
  assert.equal(await send(signUp(id(1))), 200);
  const all = await asOwner('GET', '');
  assert.equal(all.signups[id(1)].email, 'a@example.com');
  assert.equal(all.gate.count, 1);
  await letGo();
  assert.equal(await send(signUp(id(2))), 200);
  assert.equal((await asOwner('GET', 'gate')).count, 2);
});

test('closed: nothing is saved unless the owner has set "open" to true', async () => {
  for (const open of [null, false, 'true', 1]) {
    await asOwner('PUT', '', { open });
    assert.equal(await send(signUp(id(1))), 401, String(open));
  }
  assert.equal(await saved(), 0);
});

test('one request adds one sign-up, whatever it holds', async () => {
  const many = Object.fromEntries(
    Array.from({ length: 1000 }, (_, n) => [`signups/${id(n)}`, person()]),
  );
  assert.equal(await send({ ...many, ...signUp(id(1)) }), 401);
  assert.equal(await send({ ...signUp(id(1)), [`signups/${id(2)}`]: person() }), 401);
  assert.equal((await call('PATCH', 'signups', { [id(1)]: person() })).status, 401);
  assert.equal((await call('PUT', 'signups', { [id(1)]: person() })).status, 401);
  assert.equal((await call('PUT', `signups/${id(1)}`, person())).status, 401);
  assert.equal((await call('POST', 'signups', person())).status, 401);
  const tree = { signups: { [id(1)]: person() }, gate: { last: id(1), at: now, count: 1 } };
  assert.equal((await call('PUT', '', tree)).status, 401);
  assert.equal(await saved(), 0);
});

test('many at the same moment: one gets through', async () => {
  const all = await Promise.all(Array.from({ length: 40 }, (_, n) => send(signUp(id(n)))));
  assert.equal(all.filter((status) => status === 200).length, 1);
  assert.equal(await saved(), 1);
});

test('the gate opens once in 2 seconds and shuts at 1,000', async () => {
  assert.equal(await send(signUp(id(1))), 200);
  assert.equal(await send(signUp(id(2))), 401);
  await asOwner('PATCH', 'gate', { at: Date.now() - 2001, count: 999 });
  assert.equal(await send(signUp(id(3))), 200);
  await letGo();
  assert.equal(await send(signUp(id(4))), 401);
  // The count can't be left out to get past the limit.
  const { 'gate/count': _, ...rest } = signUp(id(5));
  assert.equal(await send(rest), 401);
  assert.equal((await asOwner('GET', 'gate')).count, 1000);
  await asOwner('PATCH', 'gate', { count: 5 });
  assert.equal(await send(rest), 401);
});

test('no hidden extra data in a priority', async () => {
  const big = 'x'.repeat(100000);
  const body = signUp(id(1));
  const record = `signups/${id(1)}`;
  for (const field of ['email', 'test', 'consent', 'at']) {
    const value = { '.value': body[record][field], '.priority': big };
    assert.equal(await send(signUp(id(1), { [field]: value })), 401, field);
  }
  assert.equal(await send(signUp(id(1), { '.priority': big })), 401, 'record');
  for (const field of ['last', 'at', 'count']) {
    const value = { '.value': field === 'count' ? 1 : body[`gate/${field}`], '.priority': big };
    assert.equal(await send(signUp(id(1), {}, { [`gate/${field}`]: value })), 401, field);
  }
  for (const path of ['.priority', 'gate/.priority', 'signups/.priority', `${record}/.priority`]) {
    assert.equal((await send({ ...body, [path]: big })) >= 400, true, path);
    assert.equal((await send({ [path]: big })) >= 400, true, path);
  }
  const { 'gate/last': last, 'gate/at': at, [record]: one } = body;
  const gate = { last, at, count: 1, '.priority': big };
  assert.equal(await send({ [record]: one, gate }), 401, 'gate');
  assert.equal(await saved(), 0);
});

test('the gate cannot be moved, reset or removed without a sign-up', async () => {
  assert.equal(await send(signUp(id(1))), 200);
  await letGo();
  for (const gate of [
    { 'gate/count': 0 },
    { 'gate/at': 0 },
    { 'gate/last': id(1), 'gate/at': now, 'gate/count': one },
    { 'gate/last': id(9), 'gate/at': now, 'gate/count': one },
    { gate: null },
    { open: false },
  ]) {
    assert.equal(await send(gate), 401, JSON.stringify(gate));
  }
  for (const gate of [
    { 'gate/count': 1 },
    { 'gate/count': -5 },
    { 'gate/count': { '.sv': { increment: -1 } } },
    { 'gate/count': { '.sv': { increment: 0.5 } } },
    { 'gate/count': null },
    { 'gate/at': 0 },
    { 'gate/at': Date.now() + 1e9 },
    { 'gate/last': id(1) },
    { 'gate/last': `${id(2)}/email` },
    { 'gate/more': 1 },
  ]) {
    assert.equal(await send(signUp(id(2), {}, gate)), 401, JSON.stringify(gate));
  }
  assert.equal(await saved(), 1);
});

test('nobody reads, changes or deletes', async () => {
  assert.equal(await send(signUp(id(1))), 200);
  await letGo();
  for (const path of [
    '',
    'signups',
    `signups/${id(1)}`,
    `signups/${id(1)}/email`,
    'gate',
    'open',
  ]) {
    assert.equal((await call('GET', path)).status, 401, path);
    assert.equal((await call('DELETE', path)).status, 401, path);
  }
  assert.equal(await send(signUp(id(1), { email: 'b@example.com' })), 401);
  assert.equal(await send({ [`signups/${id(1)}/email`]: 'b@example.com' }), 401);
  assert.equal(await send({ ...signUp(id(2)), [`signups/${id(1)}`]: null }), 401);
  assert.equal((await asOwner('GET', `signups/${id(1)}`)).email, 'a@example.com');
});

test('only the four fields, with the right values', async () => {
  for (const more of [
    { email: 'A@example.com' },
    { email: 'a@b.c' },
    { email: '=1+1@example.com' },
    { email: 'a b@example.com' },
    { email: 'a@example.com\n' },
    { email: 'a@-example.com' },
    { email: `${'a'.repeat(250)}@example.com` },
    { email: 5 },
    { email: { a: 'a@example.com' } },
    { email: null },
    { test: 'yes' },
    { test: null },
    { consent: false },
    { consent: null },
    { at: 1 },
    { at: null },
    { name: 'A' },
  ]) {
    assert.equal(await send(signUp(id(1), more)), 401, JSON.stringify(more));
  }
  for (const key of ['short', `${id(1)}b`, 'a_aaaaaaaaaaaaaaaaaa', 'a@example,comaaaaaaa']) {
    assert.equal(await send(signUp(key)), 401, key);
  }
  assert.equal(await saved(), 0);
  assert.equal(await send(signUp(id(1), { email: "o'neil+x@mail.example.co.in" })), 200);
  await letGo();
  assert.equal(await send(signUp(id(2), { email: `${'a'.repeat(242)}@example.com` })), 200);
});
