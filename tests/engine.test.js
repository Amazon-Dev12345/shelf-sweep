'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { reconcile } = require('../engine.js');

test('prefix limits listings and separates unknown scans from outside scans', () => {
  const csv = 'SKU,Qty\nA1,1\nA2,1\nA3,2\nB1,1\nB2,1';
  const scans = ' A1 \r\n\r\nA4\rB1\na1\n';
  const result = reconcile(csv, scans, { prefix: ' A ' });
  assert.equal(result.total, 5);
  assert.equal(result.scanned, 4);
  assert.deepEqual(result.counts, {
    matched: 1, pending: 1, review: 1, unknown: 1, outside: 2, unscanned: 0
  });
  assert.deepEqual(Object.fromEntries(result.rows.map(r => [r.sku, r.status])), {
    A1: 'matched', A2: 'pending', A3: 'review', A4: 'unknown', B1: 'outside', a1: 'outside'
  });
});

test('only explicit completion converts clean pending rows to unscanned', () => {
  const csv = 'SKU,Qty\nA,1\nB,1\nC,0';
  for (const complete of [undefined, false, 'true', true]) {
    const { rows, counts } = reconcile(csv, 'A', { complete });
    const done = complete === true;
    assert.deepEqual(rows.map(r => r.status), ['matched', done ? 'unscanned' : 'pending', 'review']);
    assert.equal(counts.pending, done ? 0 : 1);
    assert.equal(counts.unscanned, done ? 1 : 0);
  }
});

test('repeated scans keep their frequency and produce one result per distinct label', () => {
  const { rows, scanned } = reconcile('SKU,Qty\nA1,1', 'A1\n A1\nA1\nA2\nA2\nB\nB', { prefix: 'A' });
  assert.equal(scanned, 7);
  assert.deepEqual(rows.map(r => [r.sku, r.status]), [['A1', 'review'], ['A2', 'review'], ['B', 'outside']]);
  assert.match(rows[0].reason, /3 scans/);
  assert.match(rows[1].reason, /2 scans.*absent/);
  assert.match(rows[2].reason, /2 scans.*Outside/);
});

test('duplicate labels retain both records and duplicate IDs are detected across scopes', () => {
  const csv = 'SKU,Item,Qty\nA1,1,1\nA1,2,1\nA2,3,1\nB1,3,1';
  const { rows, counts } = reconcile(csv, 'A1\nA2', { prefix: 'A', complete: true });
  assert.equal(counts.review, 3);
  assert.deepEqual(rows.map(r => [r.item, r.reason]), [
    ['1', 'Duplicate SKU'], ['2', 'Duplicate SKU'], ['3', 'Duplicate item number']
  ]);
});

test('blank labels stay visible in scope and multiple review reasons survive completion', () => {
  const csv = 'SKU,Item,Qty\n,,bad\nA1,,1\nA2,2,2\nA3,3,';
  const { rows, counts } = reconcile(csv, 'A1\nA2', { prefix: 'A', complete: true });
  assert.equal(counts.review, 4);
  assert.deepEqual(rows.map(r => r.reason), [
    'Blank SKU; Blank item number; Invalid quantity',
    'Blank item number', 'Quantity is not one', 'Invalid quantity'
  ]);
});

test('leading zeros distinguish SKUs and IDs while padded unit quantities are valid', () => {
  const { rows } = reconcile('SKU,Item,Qty\n001,007,01\n1,7,1', '001');
  assert.deepEqual(rows.map(r => [r.sku, r.item, r.quantity, r.status]), [
    ['001', '007', '01', 'matched'], ['1', '7', '1', 'pending']
  ]);
});

test('variation listings require review even with unique IDs and one unit', () => {
  const csv = [
    'SKU,Item number,Qty,Variation details,Variation specifics,Variation attributes',
    'A,10,1,Size=M,,',
    'B,11,1,,Color=Red,',
    'C,12,1,,,Material=Cotton',
    'D,13,1, , , '
  ].join('\n');
  const { rows } = reconcile(csv, 'A\nD', { complete: true });
  assert.deepEqual(rows.map(row => row.status), ['review', 'review', 'review', 'matched']);
  for (const row of rows.slice(0, 3)) assert.match(row.reason, /Variation/);
});
