'use strict';

const APP_VERSION = 4; // keep in sync with VERSION in sw.js

/* ================= Storage ================= */
const STORE_KEY = 'invoiceApp.v1';

const DEFAULT_STATE = {
  settings: {
    seller: { name: '', activity: '', vat: '', address: '', bank: '' },
    buyer: { name: '', code: '', vat: '', address: '' },
    item: { description: '', unit: 'vnt' },
    paymentDays: 7,
  },
  counter: { year: new Date().getFullYear(), last: 0 },
  invoices: [],
};

function clone(o) { return JSON.parse(JSON.stringify(o)); }

function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return normalise(JSON.parse(raw));
  } catch (e) { console.warn('Could not read saved data', e); }
  return clone(DEFAULT_STATE);
}

function normalise(s) {
  const d = clone(DEFAULT_STATE);
  s = s || {};
  const st = s.settings || {};
  return {
    settings: {
      seller: { ...d.settings.seller, ...(st.seller || {}) },
      buyer: { ...d.settings.buyer, ...(st.buyer || {}) },
      item: { ...d.settings.item, ...(st.item || {}) },
      paymentDays: Number.isFinite(+st.paymentDays) ? +st.paymentDays : d.settings.paymentDays,
    },
    counter: { ...d.counter, ...(s.counter || {}) },
    invoices: Array.isArray(s.invoices) ? s.invoices : [],
  };
}

let state = loadState();

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
  catch (e) { toast('Could not save on this device'); console.error(e); }
}

/* ================= Helpers ================= */
const $ = (sel) => document.querySelector(sel);
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function pad(n) { return String(n).padStart(2, '0'); }
function isoDate(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function parseIso(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
function addDays(iso, n) {
  const d = parseIso(iso); if (!d) return '';
  d.setDate(d.getDate() + n); return isoDate(d);
}
function previousMonthLabel(iso) {
  const d = parseIso(iso); if (!d) return '';
  const p = new Date(d.getFullYear(), d.getMonth() - 1, 1);
  return `${MONTHS[p.getMonth()]} ${p.getFullYear()}`;
}
/** Amount as integer cents, or null. Accepts "894", "894.5", "894,50", "1 200,00". */
function parseCents(str) {
  const s = String(str || '').replace(/[\s€]/g, '').replace(',', '.');
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return null;
  return Math.round(parseFloat(s) * 100);
}
function money(cents) {
  const neg = cents < 0; cents = Math.abs(cents);
  const eur = Math.floor(cents / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${neg ? '-' : ''}${eur}.${pad(cents % 100)} €`;
}

/* Number to English words, in the template's style: "eight hundred ninety four" */
const ONES = ['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen'];
const TENS = ['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'];
function under1000(n) {
  const out = [];
  if (n >= 100) { out.push(ONES[Math.floor(n / 100)], 'hundred'); n %= 100; }
  if (n >= 20) { out.push(TENS[Math.floor(n / 10)]); n %= 10; if (n) out.push(ONES[n]); }
  else if (n > 0) out.push(ONES[n]);
  return out.join(' ');
}
function numberWords(n) {
  if (n === 0) return 'zero';
  const scales = [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']];
  const out = [];
  for (const [v, name] of scales) {
    if (n >= v) { out.push(under1000(Math.floor(n / v)), name); n %= v; }
  }
  if (n) out.push(under1000(n));
  return out.join(' ');
}
function amountInWords(cents) {
  const c = cents % 100;
  return `${numberWords(Math.floor(cents / 100))} EUR and ${numberWords(c)} ${c === 1 ? 'cent' : 'cents'}`;
}

/* ================= Numbering ================= */
/** Next sequence for a year. Numbers restart at 1 each January. */
function nextSeq(year) {
  let last = state.counter.year === year ? +state.counter.last || 0 : 0;
  for (const inv of state.invoices) if (inv.year === year && inv.seq > last) last = inv.seq;
  return last + 1;
}
function formatNumber(year, seq) { return `${year} ${seq}`; }
function parseNumber(str) {
  const m = /^\s*(\d{4})\s+(\d+)\s*$/.exec(str || '');
  return m ? { year: +m[1], seq: +m[2] } : null;
}

/** Default invoice date: the 1st of this month, or the 1st of the month after the latest invoice if that is later. */
function defaultInvoiceDate() {
  const now = new Date();
  let d = new Date(now.getFullYear(), now.getMonth(), 1);
  for (const inv of state.invoices) {
    const id = parseIso(inv.date);
    if (!id) continue;
    const next = new Date(id.getFullYear(), id.getMonth() + 1, 1);
    if (next > d) d = next;
  }
  return isoDate(d);
}

/* ================= Invoice rendering ================= */
function buildInvoice() {
  const s = state.settings;
  const cents = parseCents($('#f-amount').value);
  return {
    number: $('#f-number').value.trim(),
    date: $('#f-date').value,
    due: $('#f-due').value,
    period: $('#f-period').value.trim(),
    description: (s.item.description || '').trim(),
    qty: 1,
    unit: s.item.unit || 'vnt',
    cents: cents ?? 0,
    seller: { ...s.seller },
    buyer: { ...s.buyer },
  };
}

function lines(...parts) { return parts.filter((p) => String(p || '').trim()).map(esc).join('<br>'); }

function invoiceHTML(inv) {
  const total = inv.cents; // VAT is 0
  const sel = inv.seller, buy = inv.buyer;
  return `
  <div class="sheet">
    <h1>VAT INVOICE</h1>
    <div class="meta">
      Invoice number ${esc(inv.number)}<br>
      Invoice date ${esc(inv.date)}<br>
      Payment term ${esc(inv.due)}
    </div>
    <div class="parties">
      <div><b>Seller</b>${lines(sel.name,
        sel.activity && `Individual activity ${sel.activity}`,
        sel.vat && `VAT code ${sel.vat}`,
        sel.address, sel.bank)}</div>
      <div><b>Buyer</b>${lines(buy.name,
        buy.code && `Company code ${buy.code}`,
        buy.vat && `VAT code ${buy.vat}`,
        buy.address)}</div>
    </div>
    <table>
      <thead><tr>
        <th>Description</th><th class="c">Quantity</th><th class="l">Unit</th>
        <th>Price without<br>VAT</th><th>Total Price (excl.<br>VAT)</th>
        <th>VAT</th><th>VAT %</th><th>Subtotal</th>
      </tr></thead>
      <tbody><tr>
        <td class="desc">${esc(inv.description).replace(/\n/g, '<br>')}</td>
        <td class="c">${inv.qty}</td><td class="l">${esc(inv.unit)}</td>
        <td>${money(inv.cents)}</td><td>${money(inv.cents)}</td>
        <td>${money(0)}</td><td>-</td><td>${money(total)}</td>
      </tr></tbody>
    </table>
    <div class="period">${inv.period ? `Invoice for services provided in ${esc(inv.period)}` : ''}</div>
    <table class="totals">
      <tr><td>Total without VAT (-)</td><td>${money(inv.cents)}</td></tr>
      <tr><td>VAT amount (-)</td><td>${money(0)}</td></tr>
      <tr><td>Total</td><td>${money(total)}</td></tr>
    </table>
    <div class="inwords">Total in words : ${esc(amountInWords(total))}</div>
    <div class="issued">Issued by: ${esc(sel.name)}</div>
    <div class="accepted">Invoice accepted:<span>&nbsp;</span></div>
  </div>`;
}

function fitPreview() {
  const wrap = $('.preview-wrap'), inner = $('#preview');
  if (!wrap || !inner.firstElementChild) return;
  const sheet = inner.firstElementChild;
  const scale = wrap.clientWidth / sheet.offsetWidth;
  inner.style.transform = `scale(${scale})`;
  wrap.style.height = `${sheet.offsetHeight * scale}px`;
}

function renderPreview() {
  const inv = buildInvoice();
  $('#preview').innerHTML = invoiceHTML(inv);
  fitPreview();
  const cents = parseCents($('#f-amount').value);
  $('#f-words').textContent = cents != null ? `${money(cents)} — ${amountInWords(cents)}` : '';
  validate(false);
}

/* ================= New invoice form ================= */
function fillForm() {
  const date = defaultInvoiceDate();
  const year = +date.slice(0, 4);
  $('#f-date').value = date;
  $('#f-due').value = addDays(date, +state.settings.paymentDays || 0);
  $('#f-number').value = formatNumber(year, nextSeq(year));
  $('#f-period').value = previousMonthLabel(date);
  $('#f-desc').textContent = state.settings.item.description || '— not set —';
  const last = latestInvoice();
  $('#f-amount').value = last ? (last.cents / 100).toFixed(2) : '';
  $('#setup-hint').hidden = !!(state.settings.seller.name && state.settings.buyer.name);
  renderPreview();
}

function latestInvoice() {
  return [...state.invoices].sort((a, b) => (b.year - a.year) || (b.seq - a.seq))[0];
}

function validate(show) {
  const problems = [];
  const cents = parseCents($('#f-amount').value);
  if (cents == null || cents <= 0) problems.push('Enter an amount, e.g. 894.00');
  const num = parseNumber($('#f-number').value);
  if (!num) problems.push('Invoice number should look like "2026 4"');
  else if (state.invoices.some((i) => i.year === num.year && i.seq === num.seq)) problems.push(`Invoice ${formatNumber(num.year, num.seq)} already exists`);
  if (!parseIso($('#f-date').value) || !parseIso($('#f-due').value)) problems.push('Check the dates');
  if (!state.settings.seller.name || !state.settings.buyer.name) problems.push('Fill in seller and buyer in Settings first');
  const w = $('#f-warn');
  // Show the duplicate-number problem right away; others only on submit
  const visible = show ? problems : problems.filter((p) => p.includes('already exists'));
  w.hidden = !visible.length;
  w.textContent = visible.join(' · ');
  return problems.length === 0;
}

$('#f-date').addEventListener('change', () => {
  const date = $('#f-date').value;
  if (!parseIso(date)) return;
  const year = +date.slice(0, 4);
  $('#f-due').value = addDays(date, +state.settings.paymentDays || 0);
  $('#f-period').value = previousMonthLabel(date);
  const cur = parseNumber($('#f-number').value);
  if (!cur || cur.year !== year) $('#f-number').value = formatNumber(year, nextSeq(year));
  renderPreview();
});
['#f-amount', '#f-number', '#f-due', '#f-period'].forEach((id) => $(id).addEventListener('input', renderPreview));

$('#invoice-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!validate(true)) return;
  const inv = buildInvoice();
  const num = parseNumber(inv.number);
  inv.year = num.year; inv.seq = num.seq;
  inv.number = formatNumber(num.year, num.seq);
  inv.id = `${inv.year}-${inv.seq}`;
  inv.createdAt = new Date().toISOString();
  state.invoices.push(inv);
  if (inv.year > state.counter.year || (inv.year === state.counter.year && inv.seq > state.counter.last)) {
    state.counter = { year: inv.year, last: inv.seq };
  }
  save();
  savePdf(inv); // called right away so iOS still counts it as part of the tap
  renderHistory();
  fillForm();
  toast(`Invoice ${inv.number} saved`);
});

/* ================= PDF file ================= */
function pdfFileFor(inv) {
  const bytes = window.InvoicePdf.invoicePdf(inv, { money, amountInWords });
  const name = `Invoice ${inv.number.replace(/\s+/g, '-')}.pdf`;
  return new File([bytes], name, { type: 'application/pdf' });
}

/** Hands the PDF to the iPhone share sheet (Save to Files, Mail, ...). Falls back to a download. */
async function savePdf(inv) {
  let file;
  try { file = pdfFileFor(inv); }
  catch (err) { console.error(err); toast('Could not create the PDF'); return; }
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file] });
      return;
    }
  } catch (err) {
    if (err.name === 'AbortError') return; // user closed the share sheet
    console.warn('Share failed, falling back to download', err);
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/* ================= History ================= */
function renderHistory() {
  const list = $('#history-list');
  const items = [...state.invoices].sort((a, b) => (b.year - a.year) || (b.seq - a.seq));
  $('#history-empty').hidden = items.length > 0;
  list.innerHTML = items.map((i) => `
    <li data-id="${esc(i.id)}">
      <div class="meta">
        <div class="num">${esc(i.number)}</div>
        <div class="sub">${esc(i.date)} · ${esc(i.period)}</div>
      </div>
      <div class="amt">${money(i.cents)}</div>
      <div class="acts">
        <button type="button" data-act="pdf">PDF</button>
        <button type="button" data-act="del" class="del" aria-label="Delete">✕</button>
      </div>
    </li>`).join('');
}

$('#history-list').addEventListener('click', (e) => {
  const btn = e.target.closest('button'); if (!btn) return;
  const id = btn.closest('li').dataset.id;
  const inv = state.invoices.find((i) => i.id === id); if (!inv) return;
  if (btn.dataset.act === 'pdf') savePdf(inv);
  if (btn.dataset.act === 'del' && confirm(`Delete invoice ${inv.number} from history? This can't be undone.`)) {
    state.invoices = state.invoices.filter((i) => i.id !== id);
    save(); renderHistory(); fillForm(); toast(`Deleted ${inv.number}`);
  }
});

/* ================= Settings ================= */
function getPath(obj, path) { return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj); }
function setPath(obj, path, v) {
  const ks = path.split('.'); const last = ks.pop();
  ks.reduce((o, k) => (o[k] ??= {}), obj)[last] = v;
}
function settingsRoot(path) { return path.startsWith('counter.') ? state : state.settings; }

function fillSettings() {
  document.querySelectorAll('#settings-form [data-k]').forEach((el) => {
    const k = el.dataset.k; el.value = getPath(settingsRoot(k), k) ?? '';
  });
}

$('#settings-form').addEventListener('submit', (e) => {
  e.preventDefault();
  document.querySelectorAll('#settings-form [data-k]').forEach((el) => {
    const k = el.dataset.k;
    const v = el.type === 'number' ? (el.value === '' ? 0 : +el.value) : el.value.trim();
    setPath(settingsRoot(k), k, v);
  });
  save(); fillForm(); toast('Settings saved');
});

/* ================= Backup ================= */
$('#btn-export').addEventListener('click', async () => {
  const data = JSON.stringify({ app: 'invoices', version: 1, exportedAt: new Date().toISOString(), ...state }, null, 2);
  const name = `invoices-backup-${isoDate(new Date())}.json`;
  const file = new File([data], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
      return;
    }
  } catch (err) { if (err.name === 'AbortError') return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});

$('#file-import').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!data.settings) throw new Error('Not an invoices backup');
    const n = (data.invoices || []).length;
    if (!confirm(`Replace the settings and history on this phone with the backup (${n} invoice${n === 1 ? '' : 's'})?`)) return;
    state = normalise(data);
    save(); fillSettings(); renderHistory(); fillForm(); toast('Backup imported');
  } catch (err) {
    toast(`Import failed: ${err.message}`);
  }
});

/* ================= Navigation & misc ================= */
const TITLES = { new: 'New invoice', history: 'History', settings: 'Settings' };
document.querySelectorAll('.tabbar button').forEach((b) => b.addEventListener('click', () => {
  const name = b.dataset.screen;
  document.querySelectorAll('.tabbar button').forEach((x) => x.classList.toggle('active', x === b));
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === `screen-${name}`));
  $('#screen-title').textContent = TITLES[name];
  if (name === 'settings') fillSettings();
  if (name === 'new') requestAnimationFrame(fitPreview);
  window.scrollTo(0, 0);
}));

let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

window.addEventListener('resize', fitPreview);

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  // When a new version takes over, reload once so the new files are used right away
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded) { reloaded = true; location.reload(); }
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      // Check for updates each time the app comes back to the foreground
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    })
    .catch((e) => console.warn('SW failed', e));
}
$('#app-version').textContent = `App version ${APP_VERSION}`;

fillForm();
renderHistory();
