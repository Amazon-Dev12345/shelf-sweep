'use strict';

const $ = id => document.getElementById(id);
const scans = $('scans'), prefix = $('prefix'), complete = $('complete');
const labels = {
  all: 'All', matched: 'Matched', review: 'Review', unknown: 'Unknown',
  pending: 'Pending', unscanned: 'Unscanned', outside: 'Outside'
};
const pageSize = 100;
let report = null, result = null, filter = 'all', page = 0, version = 0, loading = false;

function element(tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
}

for (const [status, label] of Object.entries(labels)) {
  const button = element('button', label);
  button.append(element('span', 0));
  button.onclick = () => {
    filter = status;
    page = 0;
    render();
  };
  $('filters').append(button);
}

function render() {
  const rows = result?.rows || [];
  const visible = filter === 'all' ? rows : rows.filter(row => row.status === filter);
  Object.keys(labels).forEach((key, index) => {
    const button = $('filters').children[index];
    button.lastChild.textContent = key === 'all' ? rows.length : result?.counts[key] || 0;
    button.setAttribute('aria-pressed', String(filter === key));
    button.disabled = !rows.length;
  });
  $('download').disabled = !rows.length;
  $('grid').hidden = !visible.length;
  $('empty').hidden = !!visible.length;
  $('empty').textContent = !result ? 'Choose a listings CSV or try the sample to see results.'
    : !rows.length ? 'No results in this scope. Check the prefix and listings.'
    : 'No results for this status.';
  const start = page * pageSize;
  const end = Math.min(start + pageSize, visible.length);
  $('pages').hidden = visible.length <= pageSize;
  $('range').textContent = visible.length ? (start + 1) + '–' + end + ' of ' + visible.length : '0 results';
  $('prev').disabled = !page;
  $('next').disabled = end >= visible.length;
  const body = $('rows');
  body.replaceChildren();
  for (const row of visible.slice(start, end)) {
    const tr = body.insertRow();
    const badge = element('span', labels[row.status]);
    badge.className = 'badge ' + row.status;
    tr.insertCell().append(badge);
    tr.insertCell().textContent = row.sku || '—';
    const listing = tr.insertCell();
    listing.textContent = row.title || '—';
    if (row.item) listing.append(element('small', '#' + row.item));
    tr.insertCell().textContent = row.quantity || '—';
    tr.insertCell().textContent = row.reason;
  }
}

function update() {
  result = null;
  filter = 'all';
  page = 0;
  if (report) {
    try {
      result = ShelfEngine.reconcile(report, scans.value, {
        prefix: prefix.value, complete: complete.checked
      });
      if (!result.total) throw new Error('No listing records found. Choose a CSV with at least one listing.');
    } catch (error) {
      $('error').textContent = error.message;
      report = result = null;
      $('filename').textContent = 'Drop your CSV here';
    }
  }
  complete.disabled = !result;
  const count = result?.scanned ?? scans.value.split('\n').filter(line => line.trim()).length;
  $('counter').textContent = count + (count === 1 ? ' scan' : ' scans');
  $('summary').textContent = result ? result.total + ' listings imported · ' + result.rows.length + ' result rows' : '';
  $('sample').disabled = !!(loading || report || scans.value || prefix.value || $('error').textContent);
  $('reset').disabled = !$('sample').disabled;
  render();
}

function changed() {
  complete.checked = false;
  update();
}
scans.oninput = prefix.oninput = changed;
complete.onchange = update;
function changePage(delta) {
  page += delta;
  render();
  $('heading').focus();
}
$('prev').onclick = () => changePage(-1);
$('next').onclick = () => changePage(1);

async function load(files) {
  const token = ++version;
  loading = true;
  report = null;
  $('filename').textContent = 'Reading CSV…';
  $('error').textContent = '';
  changed();
  try {
    if (files.length !== 1) throw new Error('Choose one CSV file at a time.');
    const file = files[0];
    const contents = await file.text();
    if (token !== version) return;
    if (!contents.trim()) throw new Error('Empty CSV. Select an active listings report.');
    report = contents;
    $('filename').textContent = file.name;
  } catch (error) {
    if (token !== version) return;
    $('error').textContent = error.message;
    $('filename').textContent = 'Drop your CSV here';
  }
  loading = false;
  changed();
}
$('choose').onclick = () => $('file').click();
$('file').onchange = event => {
  if (event.target.files.length) load([...event.target.files]);
  event.target.value = '';
};
const drop = $('drop');
window.ondragover = window.ondrop = event => event.preventDefault();
drop.ondragover = event => {
  event.preventDefault();
  drop.classList.add('over');
};
drop.ondragleave = () => drop.classList.remove('over');
drop.ondrop = event => {
  event.preventDefault();
  drop.classList.remove('over');
  if (event.dataTransfer.files.length) load([...event.dataTransfer.files]);
};

$('sample').onclick = () => {
  version++;
  $('filename').textContent = 'Sample · studio-stock.csv';
  report = `Custom label (SKU),Item number,Title,Available quantity
A-001,10001,Brass desk lamp,1
A-002,10002,Stoneware pitcher,1
A-003,10003,Canvas tool roll,2
A-004,10004,Oak letter tray,1
A-005,10005,Metal wall clock,1
B-001,10006,Glass bud vase,1`;
  prefix.value = 'A-';
  scans.value = 'A-001\nA-002\nA-003\nA-004\nA-004\nA-009\nB-001\n';
  changed();
};
$('reset').onclick = () => {
  if (scans.value && !window.confirm('Clear scans, listings and scope from this tab?')) return;
  version++;
  report = null;
  loading = false;
  scans.value = prefix.value = $('error').textContent = '';
  $('filename').textContent = 'Drop your CSV here';
  changed();
};
$('download').onclick = () => {
  if (!result?.rows.length) return;
  const link = document.createElement('a');
  const csv = ShelfEngine.toCSV(result.rows);
  link.href = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  link.download = 'shelf-sweep-results.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
};
changed();
