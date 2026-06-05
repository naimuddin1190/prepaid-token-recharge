// ── STATE ──────────────────────────────────────────────────
let state = { tokens: [], current: 0, done: new Set(), bill: null, txId: null };
let histFilter = 'all';

// ── HELPERS ────────────────────────────────────────────────
const $ = id => document.getElementById(id);
const digits = s => s.replace(/\D/g,'');
const fmt = raw => raw.match(/.{1,4}/g).join('-');

function pick(str, key) {
  const re = new RegExp(key + '\\s*:?\\s*([^,\\.]+)', 'i');
  const m = str.match(re);
  return m ? m[1].trim() : null;
}

function genTxId() {
  return 'TX' + Date.now().toString(36).toUpperCase();
}

// ── QR CODE ────────────────────────────────────────────────
let qrInstance = null;

function renderQR(tokens, txId) {
  const box = $('qrBox');
  box.innerHTML = '';
  // Build a data URL that encodes all tokens + txId for the secure page
  const data = encodeURIComponent(JSON.stringify({ txId, tokens }));
  const url = window.location.href.split('#')[0] + '#tokens=' + data;
  qrInstance = new QRCode(box, {
    text: url,
    width: 80, height: 80,
    colorDark: '#0a1628',
    colorLight: '#ffffff',
    correctLevel: QRCode.CorrectLevel.M
  });
}

// ── PARSE & PROCESS ────────────────────────────────────────
function processAll() {
  const raw = $('inputArea').value.trim();
  if (!raw) { showWarn('কিছু input করুন!'); return; }
  hideWarn();

  const isPrepaid = /token\s+is\s+/i.test(raw) || /SquNo/i.test(raw) || /Vending\s*Amt/i.test(raw);
  let tokenDigits = '';
  let bill = null;

  if (isPrepaid) {
    const tokMatch = raw.match(/[Tt]oken\s+is\s+([\d\-,\s]+?)(?=\s*,?SquNo|$)/);
    tokenDigits = tokMatch ? digits(tokMatch[1]) : digits(raw.split(/SquNo/i)[0]);

    bill = {
      meterNo:      pick(raw, 'Meter No'),
      sqnRange:     (raw.match(/SquNo\s*:\s*([^\s,]+)/i)||[])[1] || null,
      vendingAmt:   pick(raw, 'Vending Amt'),
      energyCost:   pick(raw, 'Enrg Cost'),
      totalCharge:  pick(raw, 'Total Charge'),
      meterRent:    pick(raw, 'Meter Rent[^,]*'),
      demandCharge: pick(raw, 'Demand Charge'),
      vat:          pick(raw, 'VAT'),
      rebate:       pick(raw, 'Rebate'),
    };
  } else {
    tokenDigits = digits(raw);
  }

  if (!tokenDigits) { showWarn('Token digits পাওয়া যায়নি।'); return; }

  const tokens = [];
  for (let i = 0; i + 20 <= tokenDigits.length; i += 20) tokens.push(tokenDigits.slice(i, i+20));

  if (!tokens.length) { showWarn(`মাত্র ${tokenDigits.length} digit — ২০ digit দরকার।`); return; }

  const txId = genTxId();
  state = { tokens, current: 0, done: new Set(), bill, txId };

  if (bill) renderBill(bill, tokens.length);
  else $('billSection').classList.remove('show');

  renderNav();
  buildPrintReceipt();
  saveToHistory();

  $('statusPill').textContent = tokens.length + ' Tokens';
  $('statusPill').style.background = '#e3fcef';
  $('statusPill').style.color = '#006644';
}

// ── BILL ───────────────────────────────────────────────────
function renderBill(b, count) {
  const rows = [
    { lbl:'Meter No',      val: b.meterNo || '—',                           cls:'blue',  full:true },
    { lbl:'Token Count',   val: count + ' tokens',                           cls:'blue'            },
    { lbl:'SQN Range',     val: b.sqnRange || '—',                           cls:''                },
    { lbl:'Vending Amt',   val: b.vendingAmt   ? '৳ '+b.vendingAmt   : '—', cls:'green', full:true },
    { lbl:'Energy Cost',   val: b.energyCost   ? '৳ '+b.energyCost   : '—', cls:''                },
    { lbl:'Total Charge',  val: b.totalCharge  ? '৳ '+b.totalCharge  : '—', cls:'warn'            },
    { lbl:'Demand Charge', val: b.demandCharge ? '৳ '+b.demandCharge : '—', cls:''                },
    { lbl:'VAT',           val: b.vat          ? '৳ '+b.vat          : '—', cls:''                },
    { lbl:'Meter Rent',    val: b.meterRent    ? '৳ '+b.meterRent    : '—', cls:''                },
    { lbl:'Rebate',        val: b.rebate       ? '৳ '+b.rebate       : '—', cls:'red'             },
  ].filter(r => r.val !== '—' || r.lbl === 'Meter No' || r.lbl === 'Token Count');

  const grid = $('billGrid');
  grid.innerHTML = '';
  rows.forEach(r => {
    const d = document.createElement('div');
    d.className = 'bill-cell' + (r.full ? ' full' : '');
    d.innerHTML = `<div class="lbl">${r.lbl}</div><div class="val ${r.cls}">${r.val}</div>`;
    grid.appendChild(d);
  });

  const cells = grid.querySelectorAll('.bill-cell');
  const last = cells.length - 1;
  cells[last].classList.add('no-bot');
  if (last > 0 && !cells[last].classList.contains('full')) cells[last-1].classList.add('no-bot');

  $('meterBadge').textContent = b.meterNo ? 'Meter: ' + b.meterNo : '';
  $('billSection').classList.add('show');
}

// ── TOKEN NAV ──────────────────────────────────────────────
function renderNav() {
  const { tokens, current } = state;
  $('tokenNav').classList.add('show');
  $('allDone').classList.remove('show');
  $('tokenStage').style.display = 'block';

  const pct = (state.done.size / tokens.length) * 100;
  $('progressFill').style.width = pct + '%';
  $('doneNum').textContent = state.done.size;
  $('totalNum').textContent = tokens.length;
  $('navBadge').textContent = `${current+1} / ${tokens.length}`;

  const formatted = fmt(tokens[current]);
  const parts = formatted.split('-');
  $('tokenNumber').innerHTML = parts.map((p,i) =>
    `<span class="seg">${p}</span>${i<parts.length-1?'<span class="dash">-</span>':''}`
  ).join('');
  $('tokenIdxBadge').textContent = `TOKEN ${current+1} OF ${tokens.length}`;

  renderQR(tokens, state.txId);

  $('prevBtn').disabled = current === 0;
  $('nextBtn').textContent = current === tokens.length-1 ? 'Finish ✓' : 'Next ▶';
  $('nextBtn').disabled = false;

  const cb = $('copyTokBtn');
  cb.textContent = '⎘ Copy';
  cb.className = 'copy-token-btn';
}

function navigate(dir) {
  const { tokens, current } = state;

  if (dir === 1) {
    state.done.add(current);
    addLog(current);
    if (current === tokens.length - 1) {
      state.done.add(current);
      $('progressFill').style.width = '100%';
      $('doneNum').textContent = tokens.length;
      $('navBadge').textContent = `${tokens.length} / ${tokens.length}`;
      $('tokenStage').style.display = 'none';
      $('allDone').classList.add('show');
      $('statusPill').textContent = 'All Done ✓';
      $('statusPill').style.background = '#e3fcef';
      $('statusPill').style.color = '#006644';
      return;
    }
    state.current++;
  } else {
    state.current = Math.max(0, current - 1);
  }
  renderNav();
}

function addLog(idx) {
  const log = $('doneLog');
  if (!log.querySelector('.log-title')) {
    const t = document.createElement('div');
    t.className = 'log-title';
    t.textContent = 'Completed Tokens';
    log.insertBefore(t, log.firstChild);
  }
  const item = document.createElement('div');
  item.className = 'log-item';
  item.innerHTML = `
    <span class="li-num">#${idx+1}</span>
    <span class="li-tok">${fmt(state.tokens[idx])}</span>
    <span class="li-done">✓ Done</span>
  `;
  log.appendChild(item);
}

function copyCurrentToken() {
  const formatted = fmt(state.tokens[state.current]);
  copyText(formatted);
  const btn = $('copyTokBtn');
  btn.textContent = '✓ Copied!';
  btn.className = 'copy-token-btn copied';
  setTimeout(() => { btn.textContent = '⎘ Copy'; btn.className = 'copy-token-btn'; }, 2000);
}

// ── PRINT ──────────────────────────────────────────────────
const TOKEN_COLORS = [
  'rtb-0','rtb-1','rtb-2','rtb-3','rtb-4','rtb-5',
  'rtb-6','rtb-7','rtb-8','rtb-9','rtb-10','rtb-11'
];

function buildPrintReceipt() {
  const { tokens, bill, txId } = state;
  const now = new Date().toLocaleString('en-BD');
  let html = `
    <div class="receipt-header">
      <h2>⚡ Prepaid Token Receipt</h2>
      <p>Transaction: ${txId || '—'} &nbsp;|&nbsp; Generated: ${now}</p>
    </div>`;

  if (bill) {
    const rows = [
      ['Meter No', bill.meterNo], ['SQN Range', bill.sqnRange],
      ['Vending Amount', bill.vendingAmt ? '৳ '+bill.vendingAmt : null],
      ['Energy Cost', bill.energyCost ? '৳ '+bill.energyCost : null],
      ['Total Charge', bill.totalCharge ? '৳ '+bill.totalCharge : null],
      ['Demand Charge', bill.demandCharge ? '৳ '+bill.demandCharge : null],
      ['VAT', bill.vat ? '৳ '+bill.vat : null],
      ['Meter Rent', bill.meterRent ? '৳ '+bill.meterRent : null],
      ['Rebate', bill.rebate ? '৳ '+bill.rebate : null],
    ].filter(r => r[1]);
    rows.forEach(([l,v]) => {
      html += `<div class="receipt-row"><span>${l}</span><strong>${v}</strong></div>`;
    });
  }

  html += `<div class="receipt-tokens"><h3>Tokens (${tokens.length})</h3>`;
  tokens.forEach((t, i) => {
    const cls = TOKEN_COLORS[i % TOKEN_COLORS.length];
    html += `
      <div class="receipt-tok-box ${cls}">
        <div class="rtb-serial">Token ${String(i+1).padStart(2,'0')}</div>
        <div class="rtb-num">${fmt(t)}</div>
      </div>`;
  });
  html += `</div>
    <div class="receipt-footer">Prepaid Token Manager • Keep this receipt safe</div>`;

  $('printReceipt').innerHTML = html;
}

function doPrint() {
  buildPrintReceipt();
  window.print();
}

// ── WHATSAPP PDF/JPG ───────────────────────────────────────
function buildReceiptHTML(forShare) {
  const { tokens, bill, txId } = state;
  const now = new Date().toLocaleString('en-BD');
  const colors = [
    '#e8f0fe','#e3fcef','#fff4e5','#ffebe6','#f0e8ff','#e1f5fe',
    '#f1f8e9','#fce4ec','#e8eaf6','#fff9c4','#e0f7fa','#fce4ec'
  ];
  const textColors = [
    '#0052cc','#006644','#974f00','#bf2600','#5b21b6','#01579b',
    '#33691e','#880e4f','#283593','#f57f17','#006064','#880e4f'
  ];

  let billRows = '';
  if (bill) {
    const rows = [
      ['Meter No', bill.meterNo], ['Vending Amount', bill.vendingAmt ? '৳ '+bill.vendingAmt : null],
      ['Energy Cost', bill.energyCost ? '৳ '+bill.energyCost : null],
      ['Total Charge', bill.totalCharge ? '৳ '+bill.totalCharge : null],
      ['VAT', bill.vat ? '৳ '+bill.vat : null],
    ].filter(r => r[1]);
    billRows = rows.map(([l,v]) => `
      <div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px dashed #ddd;font-size:13px;">
        <span style="color:#5e6c84;">${l}</span>
        <strong style="font-family:monospace;">${v}</strong>
      </div>`).join('');
  }

  const tokBoxes = tokens.map((t, i) => {
    const bg = colors[i % colors.length];
    const tc = textColors[i % textColors.length];
    return `
      <div style="background:${bg};border-radius:10px;padding:14px 18px;margin-bottom:10px;">
        <div style="font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:${tc};opacity:0.7;margin-bottom:6px;">Token ${String(i+1).padStart(2,'0')}</div>
        <div style="font-family:monospace;font-size:22px;font-weight:700;letter-spacing:4px;color:${tc};">${fmt(t)}</div>
      </div>`;
  }).join('');

  return `
    <div style="font-family:'Syne',sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#fff;border-radius:14px;">
      <div style="text-align:center;border-bottom:2px solid #172b4d;padding-bottom:14px;margin-bottom:16px;">
        <div style="font-size:22px;">⚡</div>
        <h2 style="font-size:18px;font-weight:800;color:#172b4d;margin:4px 0;">Prepaid Token Receipt</h2>
        <p style="font-size:11px;color:#97a0af;font-family:monospace;">${txId || ''} &nbsp;|&nbsp; ${now}</p>
      </div>
      ${billRows}
      <h3 style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:1px;margin:16px 0 10px;color:#172b4d;">Tokens (${tokens.length})</h3>
      ${tokBoxes}
      <p style="text-align:center;font-size:11px;color:#97a0af;margin-top:14px;font-family:monospace;border-top:1px dashed #ddd;padding-top:10px;">Prepaid Token Manager • Keep this receipt safe</p>
    </div>`;
}

async function shareWhatsAppPDF() {
  if (!state.tokens.length) { alert('No tokens to share.'); return; }
  const html = buildReceiptHTML(true);

  // Open a new window with printable version for user to save as PDF then share
  const win = window.open('', '_blank', 'width=540,height=800');
  win.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8">
    <link href="https://fonts.googleapis.com/css2?family=Syne:wght@700;800&display=swap" rel="stylesheet">
    <style>
      body{margin:0;padding:20px;background:#f0f2f5;}
      @media print{body{padding:0;background:#fff;}}
      .actions{text-align:center;margin-bottom:16px;}
      .actions button{font-family:sans-serif;font-size:13px;font-weight:700;padding:10px 22px;margin:4px;
        border-radius:8px;border:none;cursor:pointer;background:#0052cc;color:#fff;}
      .actions button.wa{background:#25d366;color:#fff;}
      @media print{.actions{display:none;}}
    </style></head><body>
    <div class="actions">
      <button onclick="window.print()">🖨️ Save as PDF / Print</button>
      <button class="wa" onclick="alert('1. Save as PDF using Print dialog\\n2. Then attach the PDF in WhatsApp')">📱 WhatsApp Guide</button>
    </div>
    ${html}</body></html>`);
  win.document.close();
}

async function shareWhatsAppJPG() {
  if (!state.tokens.length) { alert('No tokens to share.'); return; }

  // Build canvas-based image and open share dialog
  const canvas = document.createElement('canvas');
  const { tokens, bill, txId } = state;
  const now = new Date().toLocaleString('en-BD');
  const scale = 2;
  const W = 480, lineH = 28, padding = 24;

  // Calculate height
  let rows = 4; // header
  if (bill) rows += 5;
  rows += 2; // section title
  rows += tokens.length * 3; // each token box
  rows += 2; // footer
  const H = rows * lineH + padding * 4;

  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);

  const colors = ['#e8f0fe','#e3fcef','#fff4e5','#ffebe6','#f0e8ff','#e1f5fe','#f1f8e9'];
  const tColors = ['#0052cc','#006644','#974f00','#bf2600','#5b21b6','#01579b','#33691e'];

  // Background
  ctx.fillStyle = '#ffffff';
  ctx.roundRect(0, 0, W, H, 12);
  ctx.fill();

  let y = padding;

  // Header
  ctx.fillStyle = '#172b4d';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('⚡ Prepaid Token Receipt', W/2, y + 20);
  y += 30;
  ctx.fillStyle = '#97a0af';
  ctx.font = '11px monospace';
  ctx.fillText((txId||'') + ' | ' + now, W/2, y);
  y += 24;

  // Divider
  ctx.strokeStyle = '#172b4d';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(padding, y); ctx.lineTo(W-padding, y); ctx.stroke();
  y += 16;

  // Bill
  if (bill) {
    const brows = [
      ['Meter No', bill.meterNo],
      ['Vending Amt', bill.vendingAmt ? '৳'+bill.vendingAmt : null],
      ['Total Charge', bill.totalCharge ? '৳'+bill.totalCharge : null],
    ].filter(r => r[1]);
    ctx.font = '12px sans-serif'; ctx.textAlign = 'left';
    brows.forEach(([l,v]) => {
      ctx.fillStyle = '#5e6c84'; ctx.fillText(l, padding, y);
      ctx.fillStyle = '#172b4d'; ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'right'; ctx.fillText(v, W-padding, y);
      ctx.textAlign = 'left'; ctx.font = '12px sans-serif';
      y += lineH;
    });
    y += 6;
  }

  // Tokens label
  ctx.fillStyle = '#172b4d'; ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'left'; ctx.fillText(`Tokens (${tokens.length})`, padding, y);
  y += lineH;

  // Token boxes
  tokens.forEach((t, i) => {
    const bg = colors[i % colors.length];
    const tc = tColors[i % tColors.length];
    const boxH = 54;
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.roundRect(padding, y, W-padding*2, boxH, 8); ctx.fill();
    ctx.fillStyle = tc;
    ctx.font = 'bold 10px monospace'; ctx.textAlign = 'left';
    ctx.globalAlpha = 0.65;
    ctx.fillText('TOKEN ' + String(i+1).padStart(2,'0'), padding+12, y+16);
    ctx.globalAlpha = 1;
    ctx.font = 'bold 18px monospace';
    ctx.fillText(fmt(t), padding+12, y+36);
    y += boxH + 8;
  });

  y += 8;
  // Footer
  ctx.strokeStyle = '#ddd'; ctx.lineWidth = 1;
  ctx.setLineDash([4,4]);
  ctx.beginPath(); ctx.moveTo(padding, y); ctx.lineTo(W-padding, y); ctx.stroke();
  ctx.setLineDash([]);
  y += 12;
  ctx.fillStyle = '#97a0af'; ctx.font = '10px monospace'; ctx.textAlign = 'center';
  ctx.fillText('Prepaid Token Manager', W/2, y);

  const imgData = canvas.toDataURL('image/jpeg', 0.95);

  // Try Web Share API first (mobile), else open in new tab
  if (navigator.share && navigator.canShare) {
    try {
      const blob = await (await fetch(imgData)).blob();
      const file = new File([blob], 'Prepaid_Tokens.jpg', { type: 'image/jpeg' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Prepaid Token Receipt', text: 'Prepaid Token Receipt' });
        return;
      }
    } catch(e) {}
  }
  // Fallback: open image in new tab
  const win = window.open('', '_blank');
  win.document.write(`<!DOCTYPE html><html><head><title>Prepaid Token Receipt</title>
    <style>body{margin:0;background:#f0f2f5;display:flex;flex-direction:column;align-items:center;padding:20px;gap:12px;}
      img{max-width:480px;width:100%;border-radius:14px;box-shadow:0 4px 24px rgba(0,0,0,0.15);}
      .btns{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;}
      button{font-family:sans-serif;font-size:13px;font-weight:700;padding:10px 22px;border-radius:8px;border:none;cursor:pointer;}
      .dl{background:#0052cc;color:#fff;} .wa{background:#25d366;color:#fff;}
    </style></head><body>
    <div class="btns">
      <a href="${imgData}" download="Prepaid_Tokens.jpg"><button class="dl">⬇️ Download JPG</button></a>
      <button class="wa" onclick="alert('1. Download the image using the button above\\n2. Open WhatsApp\\n3. Attach the downloaded image')">📱 Share on WhatsApp</button>
    </div>
    <img src="${imgData}" alt="Token Receipt">
  </body></html>`);
  win.document.close();
}

// ── HISTORY ────────────────────────────────────────────────
function saveToHistory() {
  const { tokens, bill, txId } = state;
  if (!tokens.length) return;
  const rec = {
    txId: txId || genTxId(),
    meterNo: bill?.meterNo || '—',
    vendingAmt: bill?.vendingAmt || null,
    tokens: tokens,
    bill: bill,
    timestamp: Date.now(),
    dateStr: new Date().toLocaleString('en-BD'),
  };
  const hist = getHistory();
  hist.unshift(rec);
  localStorage.setItem('prepaid_history', JSON.stringify(hist));
  renderHistory();
}

function getHistory() {
  try { return JSON.parse(localStorage.getItem('prepaid_history') || '[]'); }
  catch { return []; }
}

function setHistFilter(f, btn) {
  histFilter = f;
  document.querySelectorAll('.hist-filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderHistory();
}

function renderHistory() {
  const hist = getHistory();
  const q = $('histSearch').value.toLowerCase().trim();
  const now = Date.now();
  const day = 86400000, week = 7*day, month = 30*day;

  let filtered = hist.filter(r => {
    if (q && !r.meterNo.toLowerCase().includes(q) && !r.txId.toLowerCase().includes(q)) return false;
    if (histFilter === 'today' && now - r.timestamp > day) return false;
    if (histFilter === 'week'  && now - r.timestamp > week) return false;
    if (histFilter === 'month' && now - r.timestamp > month) return false;
    return true;
  });

  $('histCountBadge').textContent = hist.length + ' record' + (hist.length !== 1 ? 's' : '');

  const list = $('histList');
  if (!filtered.length) {
    list.innerHTML = `<div class="hist-empty"><div class="he-icon">📭</div><div>No history records found.</div></div>`;
    return;
  }

  list.innerHTML = filtered.map(r => `
    <div class="hist-item">
      <div class="hist-item-top">
        <span class="hist-item-id">${r.txId}</span>
        <span class="hist-item-date">${r.dateStr}</span>
      </div>
      <div class="hist-item-meter">🔌 Meter: ${r.meterNo}</div>
      <div class="hist-item-meta">${r.tokens.length} token${r.tokens.length!==1?'s':''}${r.vendingAmt ? ' &nbsp;•&nbsp; ৳'+r.vendingAmt : ''}</div>
      <div class="hist-item-actions">
        <button class="hist-action-btn hab-view" onclick="viewHistDetail('${r.txId}')">👁 View</button>
        <button class="hist-action-btn hab-print" onclick="reprintHistory('${r.txId}')">🖨️ Reprint</button>
        <button class="hist-action-btn hab-pdf" onclick="downloadHistJPG('${r.txId}')">🖼️ JPG</button>
        <button class="hist-action-btn hab-del" onclick="deleteHistory('${r.txId}')">🗑 Delete</button>
      </div>
    </div>`).join('');
}

function toggleHistory() {
  const sec = $('historySection');
  sec.classList.toggle('show');
  if (sec.classList.contains('show')) {
    renderHistory();
    setTimeout(() => sec.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }
}

function viewHistDetail(txId) {
  const rec = getHistory().find(r => r.txId === txId);
  if (!rec) return;
  let html = '';
  if (rec.bill) {
    const fields = [
      ['Meter No', rec.bill.meterNo],
      ['SQN Range', rec.bill.sqnRange],
      ['Vending Amount', rec.bill.vendingAmt ? '৳ '+rec.bill.vendingAmt : null],
      ['Total Charge', rec.bill.totalCharge ? '৳ '+rec.bill.totalCharge : null],
      ['VAT', rec.bill.vat ? '৳ '+rec.bill.vat : null],
    ].filter(f => f[1]);
    html += fields.map(([l,v]) => `<div class="modal-bill-row"><span class="mbl">${l}</span><span class="mbv">${v}</span></div>`).join('');
    html += '<div style="margin:12px 0 8px;font-size:11px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:var(--text3);">Tokens</div>';
  }
  rec.tokens.forEach((t,i) => {
    html += `<div class="modal-token-box">
      <div class="modal-tok-serial">Token ${String(i+1).padStart(2,'0')}</div>
      <div class="modal-tok-num">${fmt(t)}</div>
    </div>`;
  });
  $('histModalTitle').textContent = rec.txId + ' — ' + rec.dateStr;
  $('histModalBody').innerHTML = html;
  $('histModal').classList.add('show');
}

function closeModal() { $('histModal').classList.remove('show'); }

function reprintHistory(txId) {
  const rec = getHistory().find(r => r.txId === txId);
  if (!rec) return;
  // Temporarily set state for printing
  const old = state;
  state = { tokens: rec.tokens, bill: rec.bill, txId: rec.txId, done: new Set(), current: 0 };
  buildPrintReceipt();
  window.print();
  state = old;
  buildPrintReceipt();
}

async function downloadHistJPG(txId) {
  const rec = getHistory().find(r => r.txId === txId);
  if (!rec) return;
  const old = state;
  state = { tokens: rec.tokens, bill: rec.bill, txId: rec.txId, done: new Set(), current: 0 };
  await shareWhatsAppJPG();
  state = old;
}

function deleteHistory(txId) {
  if (!confirm('Delete this record?')) return;
  const hist = getHistory().filter(r => r.txId !== txId);
  localStorage.setItem('prepaid_history', JSON.stringify(hist));
  renderHistory();
}

function clearAllHistory() {
  if (!confirm('Clear ALL history? This cannot be undone.')) return;
  localStorage.removeItem('prepaid_history');
  renderHistory();
}

// ── QR TOKEN PAGE (hash routing) ───────────────────────────
function checkHashRoute() {
  const hash = decodeURIComponent(window.location.hash);
  if (!hash.startsWith('#tokens=')) return;
  try {
    const data = JSON.parse(hash.replace('#tokens=', ''));
    showQRTokenPage(data);
  } catch(e) { console.warn('Invalid QR data'); }
}

function showQRTokenPage(data) {
  // Hide main app, show token page
  document.querySelector('.page').style.display = 'none';
  $('printReceipt').style.display = 'none';
  const page = $('qrTokenPage');
  page.classList.add('show');

  $('qtpMeta').textContent = `Transaction: ${data.txId || '—'} • View-Only`;
  const container = $('qtpTokens');
  const colors = [
    '#e8f0fe','#e3fcef','#fff4e5','#ffebe6','#f0e8ff','#e1f5fe',
    '#f1f8e9','#fce4ec','#e8eaf6','#fff9c4','#e0f7fa','#fce4ec'
  ];
  const tColors = [
    '#0052cc','#006644','#974f00','#bf2600','#5b21b6','#01579b',
    '#33691e','#880e4f','#283593','#f57f17','#006064','#880e4f'
  ];
  container.innerHTML = (data.tokens||[]).map((t,i) => `
    <div style="background:${colors[i%colors.length]};border-radius:10px;padding:16px 18px;margin-bottom:10px;">
      <div style="font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:${tColors[i%tColors.length]};opacity:0.7;margin-bottom:6px;">Token ${String(i+1).padStart(2,'0')}</div>
      <div style="font-family:monospace;font-size:22px;font-weight:700;letter-spacing:3px;color:${tColors[i%tColors.length]};word-break:break-all;">${fmt(t)}</div>
    </div>`).join('');
}

// ── UTILS ──────────────────────────────────────────────────
function copyText(t) {
  if (navigator.clipboard) navigator.clipboard.writeText(t).catch(()=>fbCopy(t));
  else fbCopy(t);
}

function fbCopy(t) {
  const ta = document.createElement('textarea');
  ta.value = t; ta.style.cssText='position:fixed;opacity:0';
  document.body.appendChild(ta); ta.select();
  document.execCommand('copy'); document.body.removeChild(ta);
}

function showWarn(msg) { $('warnBox').textContent = '⚠ '+msg; $('warnBox').classList.add('show'); }
function hideWarn() { $('warnBox').classList.remove('show'); }

function clearAll() {
  $('inputArea').value = '';
  $('billSection').classList.remove('show');
  $('tokenNav').classList.remove('show');
  $('doneLog').innerHTML = '';
  $('allDone').classList.remove('show');
  hideWarn();
  state = { tokens:[], current:0, done:new Set(), bill:null, txId:null };
  $('statusPill').textContent = 'Ready';
  $('statusPill').style.background = '';
  $('statusPill').style.color = '';
}

function loadSample() {
  $('inputArea').value = `Successful!Your BPDBprepaid Prepaid Token is 2281-1518-2229-8686-1313,2476-0195-1002-7274-9154,4169-2496-8739-0397-5228,1578-6069-1516-9410-8931,1328-8534-3115-9031-9638,5440-4355-8655-1137-0202,7343-3933-4490-6109-9673,0896-6368-9762-4000-8348,3846-1549-2040-7320-1894,5285-9996-0575-2579-6120,5625-9912-9824-0106-0145,6716-9791-1048-1399-5059,SquNo:-2~9 for offline Meter No:010510032953,Vending Amt:980.0,Enrg Cost: 811.95,Total Charge:168.05,Meter Rent 1P:0,Demand Charge:126,VAT:46.67,Rebate:-4.62.`;
  processAll();
}

$('inputArea').addEventListener('keydown', e => { if (e.ctrlKey && e.key==='Enter') processAll(); });
window.addEventListener('load', checkHashRoute);
window.addEventListener('hashchange', checkHashRoute);

// Close modal on overlay click
$('histModal').addEventListener('click', e => { if (e.target === $('histModal')) closeModal(); });