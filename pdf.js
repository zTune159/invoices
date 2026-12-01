'use strict';
/*
 * Tiny one-page PDF writer for the invoice. No libraries, works offline.
 * Uses the PDF built-in Helvetica fonts; Lithuanian/Latvian/Polish letters
 * (č, ė, ū, ž, ...) are mapped through a custom font encoding.
 */
(function (root) {
  // Helvetica / Helvetica-Bold advance widths for ASCII 32..126 (1/1000 em)
  const W_REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,
    556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,
    667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,
    278,278,278,469,556,333,
    556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,
    334,260,334,584];
  const W_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,
    556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,
    722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,
    333,278,333,584,556,333,
    556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,
    389,280,389,584];
  const W_SPECIAL = { '€': 556, '—': 1000, '–': 556, '…': 1000, '•': 350, '‘': 222, '’': 222, '“': 333, '”': 333,
    '«': 556, '»': 556, '°': 400, '§': 556, '©': 737, '×': 584, ' ': 278, 'ß': 611 };
  const BASE_OVERRIDE = { 'ł': 'l', 'Ł': 'L', 'ø': 'o', 'Ø': 'O', 'æ': 'a', 'Æ': 'E', 'đ': 'd', 'Đ': 'D' };

  // Unicode -> WinAnsiEncoding code (besides ASCII and Latin-1 A0..FF)
  const WINANSI = { '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89,
    'Š': 0x8A, '‹': 0x8B, 'Œ': 0x8C, 'Ž': 0x8E, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96,
    '—': 0x97, '˜': 0x98, '™': 0x99, 'š': 0x9A, '›': 0x9B, 'œ': 0x9C, 'ž': 0x9E, 'Ÿ': 0x9F };
  // Glyphs outside WinAnsi that the built-in fonts have, keyed by character
  const EXTRA = { 'ą': 'aogonek', 'Ą': 'Aogonek', 'č': 'ccaron', 'Č': 'Ccaron', 'ę': 'eogonek', 'Ę': 'Eogonek',
    'ė': 'edotaccent', 'Ė': 'Edotaccent', 'į': 'iogonek', 'Į': 'Iogonek', 'ų': 'uogonek', 'Ų': 'Uogonek',
    'ū': 'umacron', 'Ū': 'Umacron', 'ā': 'amacron', 'Ā': 'Amacron', 'ē': 'emacron', 'Ē': 'Emacron',
    'ī': 'imacron', 'Ī': 'Imacron', 'ģ': 'gcommaaccent', 'Ģ': 'Gcommaaccent', 'ķ': 'kcommaaccent',
    'Ķ': 'Kcommaaccent', 'ļ': 'lcommaaccent', 'Ļ': 'Lcommaaccent', 'ņ': 'ncommaaccent', 'Ņ': 'Ncommaaccent',
    'ł': 'lslash', 'Ł': 'Lslash', 'ń': 'nacute', 'Ń': 'Nacute', 'ś': 'sacute', 'Ś': 'Sacute', 'ź': 'zacute',
    'Ź': 'Zacute', 'ż': 'zdotaccent', 'Ż': 'Zdotaccent', 'ć': 'cacute', 'Ć': 'Cacute', 'ř': 'rcaron',
    'Ř': 'Rcaron', 'ě': 'ecaron', 'Ě': 'Ecaron', 'ő': 'ohungarumlaut', 'ű': 'uhungarumlaut' };
  // WinAnsi slots that are unused or rarely needed; extra glyphs are placed here
  const FREE_SLOTS = [0x81, 0x8D, 0x8F, 0x90, 0x9D, 0x88, 0x98, 0x86, 0x87, 0x89, 0x8B, 0x9B, 0x83, 0x99, 0x95,
    0xA4, 0xA6, 0xA8, 0xAF, 0xB4, 0xB8, 0xAA, 0xBA];

  function winAnsiCode(ch) {
    const c = ch.charCodeAt(0);
    if (c >= 32 && c <= 126) return c;
    if (c >= 0xA0 && c <= 0xFF) return c;
    return WINANSI[ch];
  }

  function charWidth(ch, bold) {
    const table = bold ? W_BOLD : W_REG;
    const c = ch.charCodeAt(0);
    if (c >= 32 && c <= 126) return table[c - 32];
    if (W_SPECIAL[ch]) return W_SPECIAL[ch];
    const base = BASE_OVERRIDE[ch] || ch.normalize('NFD')[0];
    const b = base.charCodeAt(0);
    if (b >= 32 && b <= 126) return table[b - 32];
    return 556;
  }

  function textWidth(str, size, bold) {
    let w = 0;
    for (const ch of String(str).normalize('NFC')) w += charWidth(ch, bold);
    return (w * size) / 1000;
  }

  function wrap(str, maxWidth, size, bold) {
    const out = [];
    for (const para of String(str || '').split('\n')) {
      let line = '';
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const test = line ? `${line} ${word}` : word;
        if (line && textWidth(test, size, bold) > maxWidth) { out.push(line); line = word; }
        else line = test;
      }
      out.push(line);
    }
    return out;
  }

  /* ---------- Document builder ---------- */
  const PAGE_W = 595.28, PAGE_H = 841.89;

  function createDoc() {
    const cmds = [];
    return {
      cmds,
      text(s, x, y, { size = 9, bold = false, align = 'left', gray = 0 } = {}) {
        s = String(s ?? '').normalize('NFC');
        if (!s) return;
        let tx = x;
        if (align !== 'left') { const w = textWidth(s, size, bold); tx = align === 'right' ? x - w : x - w / 2; }
        cmds.push({ t: 'text', s, x: tx, y, size, bold, gray });
      },
      line(x1, y1, x2, y2, w = 0.75) { cmds.push({ t: 'line', x1, y1, x2, y2, w }); },
    };
  }

  function buildEncoding(cmds) {
    const used = new Set();
    const extraChars = new Set();
    for (const c of cmds) if (c.t === 'text') for (const ch of c.s) {
      const code = winAnsiCode(ch);
      if (code != null) used.add(code); else if (EXTRA[ch]) extraChars.add(ch);
    }
    const map = new Map();
    const diffs = [];
    const slots = FREE_SLOTS.filter((s) => !used.has(s));
    for (const ch of extraChars) {
      const slot = slots.shift();
      if (slot == null) break;
      map.set(ch, slot); diffs.push(`${slot} /${EXTRA[ch]}`);
    }
    return { map, diffs };
  }

  function pdfString(str, enc) {
    let out = '(';
    for (const ch of str) {
      let code = winAnsiCode(ch);
      if (code == null) code = enc.map.get(ch);
      if (code == null) code = 63; // '?'
      if (code === 40 || code === 41 || code === 92) out += '\\' + String.fromCharCode(code);
      else if (code < 32 || code > 126) out += '\\' + code.toString(8).padStart(3, '0');
      else out += String.fromCharCode(code);
    }
    return out + ')';
  }

  const n = (v) => (Math.round(v * 100) / 100).toString();

  function serialize(doc, title) {
    const enc = buildEncoding(doc.cmds);
    let content = '';
    for (const c of doc.cmds) {
      if (c.t === 'text') {
        content += `${c.gray ? `${c.gray} g ` : ''}BT /${c.bold ? 'F2' : 'F1'} ${n(c.size)} Tf 1 0 0 1 ${n(c.x)} ${n(PAGE_H - c.y)} Tm ${pdfString(c.s, enc)} Tj ET${c.gray ? ' 0 g' : ''}\n`;
      } else if (c.t === 'line') {
        content += `${n(c.w)} w ${n(c.x1)} ${n(PAGE_H - c.y1)} m ${n(c.x2)} ${n(PAGE_H - c.y2)} l S\n`;
      }
    }
    const encoding = enc.diffs.length
      ? `<< /Type /Encoding /BaseEncoding /WinAnsiEncoding /Differences [${enc.diffs.join(' ')}] >>`
      : '/WinAnsiEncoding';
    const font = (name) => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding ${encoding} >>`;
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
      font('Helvetica'),
      font('Helvetica-Bold'),
      `<< /Length ${content.length} >>\nstream\n${content}endstream`,
      `<< /Title ${pdfString(title, enc)} /Producer (Invoices app) >>`,
    ];
    let pdf = '%PDF-1.4\n';
    const offsets = [];
    objects.forEach((body, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${body}\nendobj\n`; });
    const xref = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const o of offsets) pdf += `${String(o).padStart(10, '0')} 00000 n \n`;
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    // Everything is ASCII, so one char = one byte
    const bytes = new Uint8Array(pdf.length);
    for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i);
    return bytes;
  }

  /* ---------- Invoice layout (matches the original template) ---------- */
  function invoicePdf(inv, h) {
    const d = createDoc();
    const S = 9, LH = 12.3, L = 43, R = 552;
    const sel = inv.seller || {}, buy = inv.buyer || {};

    d.text('VAT INVOICE', PAGE_W / 2, 66, { size: 18, bold: true, align: 'center' });
    [`Invoice number ${inv.number}`, `Invoice date ${inv.date}`, `Payment term ${inv.due}`]
      .forEach((t, i) => d.text(t, PAGE_W / 2, 93 + i * LH, { align: 'center' }));

    const party = (x, width, title, rows) => {
      let y = 162;
      d.text(title, x, y, { bold: true });
      for (const r of rows.filter((v) => String(v || '').trim())) {
        for (const ln of wrap(r, width, S)) { y += LH; d.text(ln, x, y); }
      }
      return y;
    };
    const yS = party(L + 2, 248, 'Seller', [sel.name, sel.activity && `Individual activity ${sel.activity}`,
      sel.vat && `VAT code ${sel.vat}`, sel.address, sel.bank]);
    const yB = party(297, 250, 'Buyer', [buy.name, buy.code && `Company code ${buy.code}`,
      buy.vat && `VAT code ${buy.vat}`, buy.address]);

    // Table header
    const top = Math.max(yS, yB) + 44;
    const H2 = top + LH;
    const col = { qty: 208, unit: 236, price: 336, total: 422, vat: 463, pct: 503, sub: R };
    d.text('Description', L, H2, { bold: true });
    d.text('Quantity', col.qty, H2, { bold: true, align: 'center' });
    d.text('Unit', col.unit, H2, { bold: true });
    d.text('Price without', col.price, top, { bold: true, align: 'right' });
    d.text('VAT', col.price, H2, { bold: true, align: 'right' });
    d.text('Total Price (excl.', col.total, top, { bold: true, align: 'right' });
    d.text('VAT)', col.total, H2, { bold: true, align: 'right' });
    d.text('VAT', col.vat, H2, { bold: true, align: 'right' });
    d.text('VAT %', col.pct, H2, { bold: true, align: 'right' });
    d.text('Subtotal', col.sub, H2, { bold: true, align: 'right' });
    d.line(L, H2 + 7, R, H2 + 7, 0.8);

    // Item row
    const descLines = wrap(inv.description, 150, S);
    const rowTop = H2 + 23;
    descLines.forEach((ln, i) => d.text(ln, L, rowTop + i * 11.6));
    const mid = rowTop + ((descLines.length - 1) * 11.6) / 2;
    d.text(String(inv.qty), col.qty, mid, { align: 'center' });
    d.text(inv.unit, col.unit, mid);
    d.text(h.money(inv.cents), col.price, mid, { align: 'right' });
    d.text(h.money(inv.cents), col.total, mid, { align: 'right' });
    d.text(h.money(0), col.vat, mid, { align: 'right' });
    d.text('-', col.pct, mid, { align: 'right' });
    d.text(h.money(inv.cents), col.sub, mid, { align: 'right' });

    let y = rowTop + (descLines.length - 1) * 11.6 + 17;
    if (inv.period) d.text(`Invoice for services provided in ${inv.period}`, L, y, { gray: 0.42 });

    // Totals
    y += 25;
    const labelX = R - Math.max(44, textWidth(h.money(inv.cents), S) + 12);
    [['Total without VAT (-)', inv.cents], ['VAT amount (-)', 0], ['Total', inv.cents]].forEach(([label, v], i) => {
      d.text(label, labelX, y + i * 19.5, { bold: true, align: 'right' });
      d.text(h.money(v), R, y + i * 19.5, { align: 'right' });
    });
    y += 2 * 19.5 + 43;
    d.text(`Total in words : ${h.amountInWords(inv.cents)}`, L, y);
    y += 39;
    d.text(`Issued by: ${sel.name || ''}`, L, y);
    y += 41;
    d.text('Invoice accepted:', L, y);
    const ux = L + textWidth('Invoice accepted:', S) + 1;
    d.line(ux, y + 2, ux + 227, y + 2, 0.75);

    return serialize(d, `Invoice ${inv.number}`);
  }

  root.InvoicePdf = { invoicePdf, textWidth };
})(typeof window !== 'undefined' ? window : globalThis);
