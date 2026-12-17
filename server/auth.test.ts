import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, normalizePhone, validateSignup, verifyPassword } from './auth.ts';

test('normalizePhone : formats togolais et internationaux', () => {
  assert.equal(normalizePhone('90 12 34 56'), '+22890123456');
  assert.equal(normalizePhone('+228 90-12-34-56'), '+22890123456');
  assert.equal(normalizePhone('0022890123456'), '+22890123456');
  assert.equal(normalizePhone('+33612345678'), '+33612345678');
  assert.equal(normalizePhone('90.12.34.56'), '+22890123456');
  assert.equal(normalizePhone('1234'), null);
  assert.equal(normalizePhone('abc'), null);
  assert.equal(normalizePhone(''), null);
});

test('validateSignup : règles des champs', () => {
  const base = { phone: '90 12 34 56', password: 'motdepasse1', pseudo: '  Kossi ', real_name: '  Kossi Mensah ' };
  const short = validateSignup({ ...base, password: '1234567' });
  assert.equal(short.ok, false);
  assert.match(!short.ok ? short.error : '', /8 caractères/);

  const badPseudo = validateSignup({ ...base, pseudo: ' a ' });
  assert.equal(badPseudo.ok, false);
  assert.match(!badPseudo.ok ? badPseudo.error : '', /pseudo/i);

  const badPhone = validateSignup({ ...base, phone: '12' });
  assert.equal(badPhone.ok, false);

  const ok = validateSignup(base);
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.value.phone, '+22890123456');
    assert.equal(ok.value.pseudo, 'Kossi');
    assert.equal(ok.value.realName, 'Kossi Mensah');
  }

  // Le nom réel est obligatoire (il reste privé, voir les routes).
  const noName = validateSignup({ ...base, real_name: '   ' });
  assert.equal(noName.ok, false);
  assert.match(!noName.ok ? noName.error : '', /nom réel/i);
  const { real_name: _omit, ...withoutName } = base;
  assert.equal(validateSignup(withoutName).ok, false);

  // Un identifiant envoyé par le client n'est jamais repris (il pourrait être celui de quelqu'un d'autre).
  const withDevice = validateSignup({ ...base, device_id: 'u_abc123' });
  assert.equal(withDevice.ok && 'deviceId' in withDevice.value, false);

  assert.equal(validateSignup(null).ok, false);
  assert.equal(validateSignup({ ...base, real_name: 'x'.repeat(61) }).ok, false);
});

test('hashPassword / verifyPassword', async () => {
  const a = await hashPassword('motdepasse1');
  const b = await hashPassword('motdepasse1');
  assert.notEqual(a, b);
  assert.ok(a.startsWith('scrypt$'));
  assert.equal(await verifyPassword('motdepasse1', a), true);
  assert.equal(await verifyPassword('autrechose', a), false);
  assert.equal(await verifyPassword('motdepasse1', 'nimportequoi'), false);
  assert.equal(await verifyPassword('motdepasse1', 'scrypt$zz$zz'), false);
});

test('validateSignup : prénom et nom (comme sur la CNI) donnent le nom réel', () => {
  const base = { phone: '90000001', password: 'motdepasse1', pseudo: 'Kossi' };
  const ok = validateSignup({ ...base, first_name: ' Kossi ', last_name: ' Mensah ' });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.value.firstName, 'Kossi');
    assert.equal(ok.value.lastName, 'Mensah');
    assert.equal(ok.value.realName, 'Kossi Mensah');
  }
  const noLast = validateSignup({ ...base, first_name: 'Kossi', last_name: ' ' });
  assert.equal(noLast.ok, false);
  if (!noLast.ok) assert.match(noLast.error, /nom/i);
  const noFirst = validateSignup({ ...base, first_name: '', last_name: 'Mensah' });
  assert.equal(noFirst.ok, false);
  if (!noFirst.ok) assert.match(noFirst.error, /prénom/i);
  assert.equal(validateSignup({ ...base, first_name: 'K'.repeat(41), last_name: 'Mensah' }).ok, false);
});
