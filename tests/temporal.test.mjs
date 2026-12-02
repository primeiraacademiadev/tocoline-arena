import test from 'node:test';
import assert from 'node:assert/strict';
import {parseInstant,localStamp,localDay,temporalValue} from '../arena/functions/temporal.mjs';
test('Lisbon summer and winter offsets, explicit offsets and calendar boundaries',()=>{
 assert.equal(parseInstant('2026-07-15 10:59:59'),Date.parse('2026-07-15T09:59:59Z'));
 assert.equal(parseInstant('2026-01-15 10:59:59'),Date.parse('2026-01-15T10:59:59Z'));
 assert.equal(parseInstant('2026-07-15T10:59:59+01:00'),Date.parse('2026-07-15T09:59:59Z'));
 assert.equal(parseInstant('2026-07-15T10:59:59Z'),Date.parse('2026-07-15T10:59:59Z'));
 assert.equal(localStamp(Date.parse('2026-07-15T10:30:00Z')),'2026-07-15 11:30:00');
 assert.equal(localDay(Date.parse('2026-07-15T23:30:00Z')),'2026-07-16');
 assert.equal(temporalValue('2026-07-15',true,true),Date.parse('2026-07-15'));
});
test('Lisbon DST gap and fold use explicit deterministic policies',()=>{
 assert.ok(Number.isNaN(parseInstant('2026-03-29 01:30:00')));
 assert.equal(parseInstant('2026-10-25 01:30:00'),Date.parse('2026-10-25T01:30:00Z'));
 assert.equal(parseInstant('2026-10-25T01:30:00+01:00'),Date.parse('2026-10-25T00:30:00Z'));
 assert.ok(Number.isNaN(parseInstant('2026-02-30 10:00:00')));
 assert.ok(Number.isNaN(parseInstant('2026-07-15 25:00:00')));
});
