'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCSV, reconcile, toCSV } = require('../engine.js');

test('quoted fields preserve commas, escapes, embedded CRLF and trailing empty cells', () => {
  assert.deepEqual(parseCSV('SKU,Title,Note\r\n001,"Box, ""red""\r\nsmall",\r\n'), [
    ['SKU', 'Title', 'Note'],
    ['001', 'Box, "red"\r\nsmall', ''],
  ]);
});

test('delimiter detection ignores BOM, blank lines and punctuation inside headers', () => {
  for (const sep of [',', ';', '\t']) {
    const label = 'Name,,,;;;\t\t\t';
    const input = '\uFEFF\r\n"' + label + '"' + sep + 'Qty\n"A' + sep + 'B"' + sep + '1';
    assert.deepEqual(parseCSV(input), [[label, 'Qty'], ['A' + sep + 'B', '1']]);
  }
});

test('malformed quoting is rejected without silently shifting cells', () => {
  assert.throws(() => parseCSV('SKU,Qty\n"A,1'), /Unclosed quote/);
  assert.throws(() => parseCSV('SKU,Qty\nA"B,1'), /Unexpected quote/);
  assert.throws(() => parseCSV('SKU,Qty\n"A"B,1'), /after closing/);
});

test('listings require a header with distinct recognized columns', () => {
  assert.throws(() => reconcile('\r\n', ''), /Empty CSV/);
  for (const header of ['Title,Qty', 'SKU,Title']) {
    assert.throws(() => reconcile(header + '\nA,1', ''), /CSV requires/);
  }
  for (const header of ['SKU,s.k.u,Qty', 'SKU,Available Quantity,available_quantity']) {
    assert.throws(() => reconcile(header + '\nA,1,1', ''), /Duplicate CSV column/);
  }
});

test('export neutralizes Excel formula prefixes even after whitespace or controls', () => {
  const values = ['=1', '+2', '-3', '@A1', ' \t=1', '\x01+1', '＝1', '＋2', '－3', '＠A1', '\tA', '\rA', '\nA'];
  const [, ...records] = parseCSV(toCSV(values.map(sku => ({ sku }))));
  assert.deepEqual(records.map(row => row[1]), values.map(value => "'" + value));
});

test('export escapes quotes and keeps ordinary punctuation and zeroes intact', () => {
  const csv = toCSV([{ status: 'ok', sku: 'A-1', item: '001', title: 'Box, "red"', quantity: 0 }]);
  assert.equal(csv, 'status,sku,item,title,quantity,reason\r\n"ok","A-1","001","Box, ""red""","0",""\r\n');
});
