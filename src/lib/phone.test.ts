import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COUNTRIES, DEFAULT_COUNTRY, countryOf, toE164 } from './phone.ts';

const c = (iso: string) => COUNTRIES.find((x) => x.iso === iso)!;

test('Togo first, and it is the default', () => {
  assert.equal(COUNTRIES[0].iso, 'TG');
  assert.equal(DEFAULT_COUNTRY.dial, '228');
});

test('the national number gets the dial code of the chosen country', () => {
  assert.equal(toE164(c('TG'), '90 12 34 56'), '+22890123456');
  assert.equal(toE164(c('GH'), '024 123 4567'), '+233241234567'); // the leading 0 goes
  assert.equal(toE164(c('FR'), '06 12 34 56 78'), '+33612345678');
  assert.equal(toE164(c('BJ'), '01 97 12 34 56'), '+2290197123456'); // Benin keeps its 01
});

test('a number typed with its own +code is kept as is', () => {
  assert.equal(toE164(c('TG'), '+229 01 97 12 34 56'), '+2290197123456');
  assert.equal(toE164(c('TG'), '00228 90123456'), '+22890123456');
});

test('wrong length for the country → null', () => {
  assert.equal(toE164(c('TG'), '9012345'), null);
  assert.equal(toE164(c('TG'), ''), null);
  assert.equal(toE164(c('TG'), 'abc'), null);
});

test('the country is found back from a full number', () => {
  assert.equal(countryOf('+22890123456')?.iso, 'TG');
  assert.equal(countryOf('+2290197123456')?.iso, 'BJ');
  assert.equal(countryOf('+15145550000')?.iso, 'US');
});
