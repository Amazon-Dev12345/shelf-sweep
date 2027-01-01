'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const ShelfEngine = require('../engine.js');

const source = readFileSync(join(__dirname, '..', 'app.js'), 'utf8');
const inventory = 'SKU,Qty\nA-001,1\nB-001,1\nC-000,1';

// Only the DOM methods the import and count handlers write to are needed.
class Element {
  children = [];
  value = '';
  textContent = '';
  checked = false;
  append(child) { this.children.push(child); }
  get lastChild() { return this.children.at(-1); }
  setAttribute() {}
  replaceChildren() { this.children = []; }
  insertRow() { const row = new Element(); this.append(row); return row; }
  insertCell() { const cell = new Element(); this.append(cell); return cell; }
}

function session() {
  const elements = new Map();
  function get(id) {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  }
  const context = {
    document: { getElementById: get, createElement: () => new Element() },
    window: { confirm: () => true }, TextDecoder, ShelfEngine
  };
  vm.runInNewContext(source, context);
  return {
    get,
    load: (text, name = 'listings.csv') => context.load([{
      name, arrayBuffer: async () => Buffer.isBuffer(text) ? text : Buffer.from(text)
    }]),
    context
  };
}

test('replacing the example never marks real listings scanned or restricts their scope', async () => {
  const { get, load } = session();
  get('sample').onclick();
  get('complete').checked = true;
  get('complete').onchange();
  await load(inventory);
  assert.equal(get('scans').value, '');
  assert.equal(get('prefix').value, '');
  assert.equal(get('complete').checked, false);
  assert.equal(get('rows').children.length, 3);
  assert.equal(get('filters').children[1].lastChild.textContent, 0);
  assert.equal(get('filters').children[4].lastChild.textContent, 3);
});

test('canceling an edited sample import preserves both scans and listings', async () => {
  const { get, load, context } = session();
  get('sample').onclick();
  get('scans').value += 'OWN-SCAN\n';
  get('scans').oninput();
  context.window.confirm = () => false;
  await load(inventory);
  assert.match(get('filename').textContent, /Sample/);
  assert.match(get('scans').value, /OWN-SCAN/);
  context.window.confirm = () => true;
  await load(inventory);
  assert.equal(get('scans').value, '');
  assert.equal(get('filename').textContent, 'listings.csv');
});

test('a failed replacement keeps the last count and a valid refresh preserves real scans', async () => {
  const { get, load } = session();
  get('prefix').value = 'B-';
  get('scans').value = 'B-001';
  await load(inventory, 'first.csv');
  get('complete').checked = true;
  get('complete').onchange();
  for (const invalid of ['SKU,Qty', 'bad', Buffer.from([255, 254, 0])]) {
    await load(invalid);
    assert.match(get('error').textContent, /previous listings/);
    assert.equal(get('filename').textContent, 'first.csv');
    assert.equal(get('complete').checked, true);
    assert.equal(get('download').disabled, false);
  }
  await load(inventory + '\nB-002,1', 'second.csv');
  assert.equal(get('filename').textContent, 'second.csv');
  assert.equal(get('scans').value, 'B-001');
  assert.equal(get('prefix').value, 'B-');
  assert.equal(get('complete').checked, false);
  assert.equal(get('rows').children.length, 2);
});

test('a delayed import cannot replace a newer file', async () => {
  const { get, load, context } = session();
  let resolve;
  const delayed = context.load([{
    name: 'slow.csv', arrayBuffer: () => new Promise(done => { resolve = done; })
  }]);
  await load(inventory, 'new.csv');
  resolve(Buffer.from('SKU,Qty\nOld,1'));
  await delayed;
  assert.equal(get('filename').textContent, 'new.csv');
  assert.equal(get('rows').children.length, 3);
});

test('prepared listing indexes are reusable without leaking counts or scope', () => {
  const data = ShelfEngine.prepare(inventory);
  assert.equal(data.total, 3);
  assert.equal(data.check('A-001\nA-001', { prefix: 'A-' }).counts.review, 1);
  assert.equal(data.check('B-001', { complete: true }).counts.unscanned, 2);
  assert.equal(data.check('').counts.pending, 3);
});
