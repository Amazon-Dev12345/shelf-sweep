(function () {
  'use strict';

  function delimiter(text) {
    const counts = new Map([[',', 0], [';', 0], ['\t', 0]]);
    let quoted = false;
    for (const c of text) {
      if (c === '"') quoted = !quoted;
      if (quoted) continue;
      if (c === '\r' || c === '\n') break;
      if (counts.has(c)) counts.set(c, counts.get(c) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1])[0][0];
  }

  function parseCSV(text) {
    text = text.replace(/^\uFEFF/, '').replace(/^(?:[ \t]*\r?\n|[ \t]*\r)+/, '');
    const sep = delimiter(text);
    const rows = [];
    let row = [], field = '', quoted = false, closed = false;
    for (let i = 0; i <= text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === undefined) throw new Error('Unclosed quote in CSV.');
        if (c !== '"') field += c;
        else if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else if (c === sep || c === '\n' || c === '\r' || c === undefined) {
        row.push(field);
        field = '';
        closed = false;
        if (c !== sep) {
          if (row.length > 1 || row[0].trim()) rows.push(row);
          row = [];
          if (c === '\r' && text[i + 1] === '\n') i++;
        }
      } else if (closed) {
        if (!/[ \t]/.test(c)) throw new Error('Unexpected text after closing CSV quote.');
      } else if (c === '"') {
        if (field.trim()) throw new Error('Unexpected quote in CSV field.');
        field = '';
        quoted = true;
      } else field += c;
    }
    return rows;
  }

  function listings(csv) {
    const [header, ...records] = parseCSV(csv);
    if (!header) throw new Error('Empty CSV. Select an active listings report.');
    const keys = header.map(s => s.toLowerCase().replace(/[^a-z0-9]/g, ''));
    function column(...aliases) {
      for (const alias of aliases) {
        const index = keys.indexOf(alias);
        if (index < 0) continue;
        if (keys.lastIndexOf(alias) !== index) throw new Error('Duplicate CSV column: ' + header[index]);
        return index;
      }
      return -1;
    }
    const sku = column('customlabelsku', 'sku', 'customlabel', 'sellersku');
    const item = column('itemnumber', 'itemid', 'listingid', 'item');
    const title = column('title', 'itemtitle', 'listingtitle');
    const variations = ['variationdetails', 'variationspecifics', 'variationattributes']
      .map(key => column(key)).filter(index => index >= 0);
    const quantity = column('availablequantity', 'quantityavailable', 'availableqty', 'qtyavailable', 'quantity', 'qty');
    if (sku < 0 || quantity < 0) throw new Error('CSV requires Custom label (SKU) and Available quantity or Quantity columns.');
    return records.map((fields, i) => {
      if (fields.length !== header.length) throw new Error('Wrong column count in CSV record ' + (i + 2));
      return {
        sku: fields[sku].trim(),
        item: (fields[item] || '').trim(),
        title: (fields[title] || '').trim(),
        quantity: fields[quantity].trim(),
        hasVariation: variations.some(index => fields[index].trim()),
        hasItemColumn: item >= 0
      };
    });
  }

  function frequencies(values) {
    const map = new Map();
    for (const value of values) map.set(value, (map.get(value) || 0) + 1);
    return map;
  }

  // Parse and index the file once. Scanner keystrokes only change the count.
  function prepare(csvText) {
    const inventory = listings(csvText);
    const skus = frequencies(inventory.map(r => r.sku));
    const items = frequencies(inventory.map(r => r.item));
    return {
      total: inventory.length,
      check: (scans, options) => compare(inventory, skus, items, scans, options)
    };
  }

  function reconcile(csvText, scansText, options) {
    return prepare(csvText).check(scansText, options);
  }

  function compare(inventory, skus, items, scansText, { prefix = '', complete = false } = {}) {
    prefix = prefix.trim();
    const scans = scansText.split(/\r\n?|\n/).map(s => s.trim()).filter(Boolean);
    const scanned = frequencies(scans);
    const rows = [];
    const counts = { matched: 0, review: 0, unknown: 0, outside: 0, pending: 0, unscanned: 0 };
    function add(status, reason, sku, item = '', title = '', quantity = '') {
      counts[status]++;
      rows.push({ status, sku, item, title, quantity, reason });
    }

    // Blank labels cannot be assigned to any prefix safely. Keep them visible.
    for (const { sku, item, title, quantity, hasVariation, hasItemColumn } of inventory) {
      if (sku && !sku.startsWith(prefix)) continue;
      const issues = [];
      if (!sku) issues.push('Blank SKU');
      else if (skus.get(sku) > 1) issues.push('Duplicate SKU');
      if (hasItemColumn && !item) issues.push('Blank item number');
      if (item && items.get(item) > 1) issues.push('Duplicate item number');
      if (!/^\d+$/.test(quantity)) issues.push('Invalid quantity');
      else if (!/^0*1$/.test(quantity)) issues.push('Quantity is not one');
      if (hasVariation) issues.push('Variation listing');
      if (scanned.get(sku) > 1) issues.push('Duplicate scan (' + scanned.get(sku) + ' scans)');
      if (issues.length) add('review', issues.join('; '), sku, item, title, quantity);
      else if (scanned.has(sku)) add('matched', 'Scanned once', sku, item, title, quantity);
      else if (complete === true) add('unscanned', 'No scan in completed scope', sku, item, title, quantity);
      else add('pending', 'Scope has not been confirmed complete', sku, item, title, quantity);
    }
    for (const [sku, n] of scanned) {
      const duplicate = n > 1 ? 'Duplicate scan (' + n + ' scans). ' : '';
      if (!sku.startsWith(prefix)) add('outside', duplicate + 'Outside prefix', sku);
      else if (!skus.has(sku)) add(n > 1 ? 'review' : 'unknown', duplicate + 'SKU absent from CSV', sku);
    }
    return { rows, counts, total: inventory.length, scanned: scans.length };
  }

  function toCSV(rows) {
    function cell(value) {
      let s = String(value ?? '');
      if (/^[\s\x00-\x1f]*[=+@\-＝＋＠－]|^[\t\r\n]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    }
    const fields = ['status', 'sku', 'item', 'title', 'quantity', 'reason'];
    return [fields.join(','), ...rows.map(row => fields.map(k => cell(row[k])).join(','))].join('\r\n') + '\r\n';
  }

  const api = { parseCSV, prepare, reconcile, toCSV };
  globalThis.ShelfEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
