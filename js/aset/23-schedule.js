/* Modul Aset: Schedule Maintenance (jadwal perawatan aset + kalender bulan/minggu/hari).
   Dimuat setelah 22-sales.js. Dibungkus IIFE supaya tidak bentrok dengan nama global modul lain.
   Tampilannya memakai kelas sch-* dari css/schedule.css.

   Penyimpanan (sama polanya dengan Pengingat Tagihan, tidak menyentuh data registry aset):
   - settings/msched_v1 -> { items: { [id]: jadwal } }   (satu map; ditulis setDoc merge per jadwal)
   - localStorage 'ga_msched_v1' sebagai cadangan lokal / saat offline

   Satu jadwal:
   { id, assetId, name (nama aset), type, date 'YYYY-MM-DD', t1 'HH:MM', t2 'HH:MM', branch, loc (ruangan),
     vendor, pic, cost, recur: once|monthly|quarterly|semiannual|yearly, remind: 1|3|7,
     note, st: sched|doing|done, doneAt, doneCost, doneNote, nextId, deleted, upd }
   Status yang TAMPIL dihitung dari st + tanggal (lihat ds()): Terjadwal, Mendekati Jatuh Tempo (<= 3 hari),
   Dalam Proses, Terlambat, Selesai. Jadwal berulang otomatis membuat jadwal berikutnya saat ditandai selesai. */
(() => {
  const SW = { background: '#22120a', color: '#fcf6f0', confirmButtonColor: '#f4a23a' };
  const SC = window.SCH = { items: {}, loaded: false, view: 'month', anchor: '', sel: '', f: { s: 'all', q: '' }, page: 1 };
  const LSK = 'ga_msched_v1', DOC = 'msched_v1', PAGE = 5;
  const TYPES = ['Preventif (rutin)', 'Korektif (perbaikan)', 'Inspeksi', 'Kalibrasi / Sertifikasi'];
  const TI = { 'Preventif (rutin)': 'fa-gears', 'Korektif (perbaikan)': 'fa-wrench', 'Inspeksi': 'fa-list-check', 'Kalibrasi / Sertifikasi': 'fa-scale-balanced' };
  const RECUR = { once: 'Sekali saja', monthly: 'Bulanan', quarterly: '3 bulanan', semiannual: '6 bulanan', yearly: 'Tahunan' };
  const STEP = { monthly: 1, quarterly: 3, semiannual: 6, yearly: 12 };
  const LBL = { sched: 'Terjadwal', soon: 'Mendekati Jatuh Tempo', doing: 'Dalam Proses', late: 'Terlambat', done: 'Selesai' };
  const DOT = { sched: 'o', soon: 'o', doing: 'b', late: 'r', done: 'g' }; // warna titik di kalender
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const MONF = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const DOW = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
  const DOWF = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
  const pad = n => String(n).padStart(2, '0');
  const fd = d => d ? `${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : '-';
  const lget = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const lset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn('localStorage penuh', e); } };
  const who = () => (user() || {}).name || 'System';
  const live = () => Object.values(SC.items).filter(m => !m.deleted);
  const iso = dt => `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
  const utc = d => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)));
  const addDays = (d, n) => { const t = utc(d); t.setUTCDate(t.getUTCDate() + n); return iso(t); };
  const dowOf = d => (utc(d).getUTCDay() + 6) % 7; // 0 = Senin
  const time = m => m.t1 ? `${m.t1.replace(':', '.')}${m.t2 ? ' – ' + m.t2.replace(':', '.') : ''} WIB` : 'Sepanjang hari';

  /* ---------- tanggal berulang ---------- */
  function addPeriod(due, recur, day) {
    const step = STEP[recur]; if (!step) return due;
    let y = +due.slice(0, 4), idx = +due.slice(5, 7) - 1 + step;
    y += Math.floor(idx / 12); idx %= 12;
    const dim = new Date(Date.UTC(y, idx + 1, 0)).getUTCDate();
    return `${y}-${pad(idx + 1)}-${pad(Math.min(day || +due.slice(8, 10), dim))}`;
  }

  /* ---------- cloud (tidak pernah ditunggu oleh UI) ---------- */
  function cloudSet(data) {
    if (!window.db) return Promise.resolve(false);
    const { setDoc, doc } = window.fbDeps;
    return setDoc(doc(window.db, 'settings', DOC), data, { merge: true }).then(() => true).catch(e => { console.warn('Jadwal maintenance cloud:', e.code || e); return false; });
  }
  function put(m) { m.upd = Date.now(); SC.items[m.id] = m; lset(LSK, SC.items); cloudSet({ items: { [m.id]: m } }); }
  function merge(remote) {
    let ch = false;
    Object.keys(remote || {}).forEach(k => { const c = SC.items[k], r = remote[k]; if (!c || (r.upd || 0) >= (c.upd || 0)) { if (!c || (r.upd || 0) !== (c.upd || 0)) ch = true; SC.items[k] = r; } });
    if (ch) lset(LSK, SC.items);
    return ch;
  }
  function load() { if (!SC.loaded) { SC.items = lget(LSK) || {}; SC.loaded = true; } if (!SC.anchor) SC.anchor = today(); }
  function watch() {
    if (SC.sub || !window.db) return; SC.sub = true;
    try {
      const { onSnapshot, doc } = window.fbDeps;
      onSnapshot(doc(window.db, 'settings', DOC), snap => {
        if (!snap.exists() || (snap.metadata && snap.metadata.hasPendingWrites)) return;
        load(); if (merge((snap.data() || {}).items)) { renderActive(); try { SC.notify(); } catch (e) { console.error(e); } }
      }, () => {});
    } catch (e) { console.warn(e); }
  }
  const renderActive = () => { if (appState.activeTab === 'asch') SC.render(); };

  /* ---------- status ---------- */
  function ds(m) {
    if (m.st === 'done') return 'done';
    if (m.st === 'doing') return 'doing';
    const d = days(m.date); return d < 0 ? 'late' : d <= 3 ? 'soon' : 'sched';
  }
  const isAct = m => m.st !== 'done';
  const FL = { all: 'Semua Status', sched: 'Terjadwal', soon: 'Mendekati Jatuh Tempo', doing: 'Dalam Proses', late: 'Terlambat', done: 'Selesai', d7: 'Dalam 7 hari ke depan' };
  const match = (m, s) => s === 'all' || (s === 'd7' ? isAct(m) && days(m.date) >= 0 && days(m.date) <= 7 : ds(m) === s);
  const where = m => m.loc || m.branch || '-';
  const byTime = (a, b) => String(a.date).localeCompare(String(b.date)) || String(a.t1 || '').localeCompare(String(b.t1 || ''));
  const onDay = d => live().filter(m => m.date === d).sort(byTime);

  /* ---------- kartu ringkasan ---------- */
  const inMonth = (d, ym) => !!d && d.slice(0, 7) === ym;
  const prevYM = ym => { const y = +ym.slice(0, 4), m = +ym.slice(5, 7); return m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`; };
  function trend(cur, prev) {
    if (!cur && !prev) return '';
    if (!prev) return '<span class="sch-tr up">baru</span>';
    const p = Math.round((cur - prev) / prev * 100);
    return `<span class="sch-tr ${p >= 0 ? 'up' : 'down'}" title="dibanding bulan lalu">${p >= 0 ? '↑' : '↓'} ${p >= 0 ? '+' : ''}${p}%</span>`;
  }
  const kcard = (l, v, sub, ic, tone, k) => `<button type="button" class="sch-kpi t-${tone}${SC.f.s === k ? ' is-on' : ''}" onclick="SCH.pick('${k}')" aria-pressed="${SC.f.s === k}" title="Klik untuk menampilkan">
    <span class="sch-kpi-ico"><i class="fa-solid ${ic}"></i></span><span class="sch-kpi-txt"><span class="sch-kpi-lbl">${l}</span><span class="sch-kpi-num">${v}${sub}</span></span></button>`;
  function kpis() {
    const A = live(), act = A.filter(isAct), ym = today().slice(0, 7), pm = prevYM(ym);
    const near = act.filter(m => days(m.date) >= 0 && days(m.date) <= 7).length, soon = act.filter(m => ds(m) === 'soon').length;
    const doneNow = A.filter(m => m.st === 'done' && inMonth(m.doneAt, ym)).length, donePrev = A.filter(m => m.st === 'done' && inMonth(m.doneAt, pm)).length;
    const planNow = A.filter(m => inMonth(m.date, ym)).length, planPrev = A.filter(m => inMonth(m.date, pm)).length;
    return `<div class="sch-kpis">${kcard('Total Jadwal', A.length, trend(planNow, planPrev), 'fa-calendar-check', 'o', 'all')}
      ${kcard('Dalam Waktu Dekat', near, '<small>≤ 7 hari</small>', 'fa-clock', 'b', 'd7')}
      ${kcard('Mendekati Jatuh Tempo', soon, '<small>≤ 3 hari</small>', 'fa-triangle-exclamation', 'r', 'soon')}
      ${kcard('Selesai Bulan Ini', doneNow, trend(doneNow, donePrev), 'fa-circle-check', 'g', 'done')}</div>`;
  }

  /* ---------- kalender ---------- */
  const dots = d => { const s = [...new Set(onDay(d).map(m => DOT[ds(m)]))]; return s.length ? `<span class="sch-dots">${s.slice(0, 3).map(c => `<i class="d-${c}"></i>`).join('')}</span>` : ''; };
  function calTitle() {
    const a = SC.anchor;
    if (SC.view === 'month') return `${MONF[+a.slice(5, 7) - 1]} ${a.slice(0, 4)}`;
    if (SC.view === 'day') return `${DOWF[dowOf(a)]}, ${fd(a)}`;
    const s = addDays(a, -dowOf(a)), e = addDays(s, 6);
    return `${+s.slice(8, 10)} ${MON[+s.slice(5, 7) - 1]} – ${fd(e)}`;
  }
  function calBody() {
    const a = SC.anchor, t = today();
    if (SC.view === 'month') {
      const first = a.slice(0, 7) + '-01', start = addDays(first, -dowOf(first)); let h = DOW.map(d => `<span class="sch-dow">${d}</span>`).join('');
      for (let i = 0; i < 42; i++) {
        const d = addDays(start, i), cls = ['sch-day', d.slice(0, 7) !== a.slice(0, 7) ? 'out' : '', d === t ? 'today' : '', d === SC.sel ? 'sel' : ''].join(' ');
        h += `<button type="button" class="${cls}" onclick="SCH.day('${d}')" aria-label="${fd(d)}"><span class="sch-dn">${+d.slice(8, 10)}</span>${dots(d)}</button>`;
      }
      return `<div class="sch-grid">${h}</div>`;
    }
    const dl = SC.view === 'day' ? [a] : Array.from({ length: 7 }, (_, i) => addDays(addDays(a, -dowOf(a)), i));
    return `<div class="sch-wk">${dl.map(d => {
      const L = onDay(d);
      return `<div class="sch-wk-row${d === t ? ' today' : ''}"><button type="button" class="sch-wk-d" onclick="SCH.day('${d}')"><b>${+d.slice(8, 10)}</b><span>${DOW[dowOf(d)]}</span></button>
        <div class="sch-wk-l">${L.length ? L.map(m => `<button type="button" class="sch-chip s-${ds(m)}" onclick="SCH.detail('${m.id}')"><b>${m.t1 ? m.t1.replace(':', '.') : '•'}</b> ${esc(m.name)}</button>`).join('') : '<em>Tidak ada jadwal</em>'}</div></div>`;
    }).join('')}</div>`;
  }
  const calendar = () => `<section class="sch-panel"><div class="sch-ph"><h3><i class="fa-solid fa-calendar-check"></i> Kalender Maintenance</h3>
    <div class="sch-seg" role="tablist">${[['month', 'Bulan'], ['week', 'Minggu'], ['day', 'Hari']].map(([k, l]) => `<button type="button" role="tab" aria-selected="${SC.view === k}" class="${SC.view === k ? 'on' : ''}" onclick="SCH.setView('${k}')">${l}</button>`).join('')}</div></div>
    <div class="sch-nav"><button type="button" class="sch-ic" onclick="SCH.shift(-1)" aria-label="Sebelumnya"><i class="fa-solid fa-chevron-left"></i></button><b>${calTitle()}</b>
      <button type="button" class="sch-ic" onclick="SCH.shift(1)" aria-label="Berikutnya"><i class="fa-solid fa-chevron-right"></i></button></div>
    ${calBody()}
    <div class="sch-legend"><span><i class="d-o"></i>Terjadwal</span><span><i class="d-b"></i>Dalam Proses</span><span><i class="d-g"></i>Selesai</span><span><i class="d-r"></i>Terlambat</span></div></section>`;

  /* ---------- daftar ---------- */
  function filtered() {
    const f = SC.f, qq = (f.q || '').toLowerCase();
    return live().filter(m => match(m, f.s) && (!SC.sel || m.date === SC.sel) && (!qq || [m.name, m.assetId, m.type, m.branch, m.loc, m.vendor, m.pic].join(' ').toLowerCase().includes(qq)))
      .sort((a, b) => (isAct(a) ? 0 : 1) - (isAct(b) ? 0 : 1) || (isAct(a) ? byTime(a, b) : byTime(b, a)));
  }
  const dots3 = '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true" style="display:block"><circle cx="3" cy="8" r="1.6"/><circle cx="8" cy="8" r="1.6"/><circle cx="13" cy="8" r="1.6"/></svg>';
  function row(m) {
    const s = ds(m), menu = [mi(`SCH.detail('${m.id}')`, 'fa-circle-info', 'Lihat detail')];
    if (m.st === 'sched') menu.push(mi(`SCH.start('${m.id}')`, 'fa-gears', 'Mulai dikerjakan'));
    if (m.st !== 'done') menu.push(mi(`SCH.finish('${m.id}')`, 'fa-circle-check', 'Tandai selesai', 'text-emerald-400'));
    menu.push(mi(`SCH.edit('${m.id}')`, 'fa-pen', 'Edit'), mi(`SCH.del('${m.id}')`, 'fa-trash', 'Hapus', 'text-rose-400'));
    return `<article class="sch-row" onclick="if(!event.target.closest('button,template'))SCH.detail('${m.id}')">
      <span class="sch-thumb"><i class="fa-solid ${TI[m.type] || 'fa-wrench'}"></i></span>
      <div class="sch-info"><h4 title="${esc(m.name)}">${esc(m.name)}${m.assetId ? ` <small>· ${esc(m.assetId)}</small>` : ''}</h4>
        <p><i class="fa-solid fa-calendar"></i> ${DOWF[dowOf(m.date)].slice(0, 3)}, ${fd(m.date)} <span class="sep">|</span> ${time(m)}</p>
        <p><i class="fa-solid fa-location-dot"></i> ${esc(where(m))}${m.type ? ` <span class="sep">|</span> ${esc(m.type)}` : ''}</p></div>
      <span class="sch-badge s-${s}">${LBL[s]}</span>
      <span class="sch-more"><button type="button" class="sch-ic" title="Aksi" aria-haspopup="menu" aria-expanded="false" onclick="AMM.toggle(this,event)">${dots3}</button><template class="am-src">${menu.join('')}</template></span></article>`;
  }
  function listBody() {
    const L = filtered(), pages = Math.max(1, Math.ceil(L.length / PAGE)); if (SC.page > pages) SC.page = pages;
    const from = (SC.page - 1) * PAGE, part = L.slice(from, from + PAGE);
    let pg = '';
    for (let i = 1; i <= pages; i++) if (pages <= 7 || i === 1 || i === pages || Math.abs(i - SC.page) <= 1) pg += `<button type="button" class="${i === SC.page ? 'on' : ''}" onclick="SCH.go(${i})">${i}</button>`; else if (!pg.endsWith('…</span>')) pg += '<span>…</span>';
    return (part.length ? part.map(row).join('') : `<div class="sch-empty"><i class="fa-solid fa-calendar-plus"></i>${SC.sel ? 'Tidak ada jadwal pada tanggal ini.' : 'Belum ada jadwal pada filter ini.'}</div>`)
      + `<div class="sch-pg"><div class="sch-pgn"><button type="button" onclick="SCH.go(${SC.page - 1})" ${SC.page <= 1 ? 'disabled' : ''} aria-label="Sebelumnya"><i class="fa-solid fa-chevron-left"></i></button>${pg}<button type="button" onclick="SCH.go(${SC.page + 1})" ${SC.page >= pages ? 'disabled' : ''} aria-label="Berikutnya"><i class="fa-solid fa-chevron-right"></i></button></div>
        <small>${L.length ? `Menampilkan ${from + 1}-${from + part.length} dari ${L.length} data` : 'Tidak ada data'}</small></div>`;
  }
  function list() {
    const A = live(), cnt = k => A.filter(m => match(m, k)).length;
    return `<section class="sch-panel"><div class="sch-ph"><h3><i class="fa-solid fa-list-check"></i> Daftar Jadwal Maintenance</h3>
      <div class="sch-tools"><select class="sch-select" onchange="SCH.status(this.value)" aria-label="Filter status">${Object.keys(FL).map(k => `<option value="${k}" ${SC.f.s === k ? 'selected' : ''}>${FL[k]} (${cnt(k)})</option>`).join('')}</select>
        <button type="button" class="sch-btn ghost" onclick="SCH.csv()"><i class="fa-solid fa-download"></i> Export</button></div></div>
      <div class="sch-sr"><i class="fa-solid fa-magnifying-glass"></i><input type="search" placeholder="Cari aset / lokasi / vendor..." value="${esc(SC.f.q)}" oninput="SCH.q(this.value)" aria-label="Cari jadwal"></div>
      ${SC.sel ? `<div class="sch-selbar">Tanggal dipilih: <b>${fd(SC.sel)}</b> <button type="button" onclick="SCH.day('${SC.sel}')">Tampilkan semua ✕</button></div>` : ''}
      <div id="schList">${listBody()}</div></section>`;
  }
  SC.render = function () {
    const v = $('view-asch'); if (!v) return; load();
    v.innerHTML = `<div class="sch-hero"><span class="sch-hero-ico"><i class="fa-solid fa-calendar-check"></i><i class="fa-solid fa-wrench"></i></span>
      <div class="sch-hero-t"><h2>Schedule Maintenance Aset</h2><p>Atur jadwal perawatan aset secara terencana untuk menjaga kinerja dan memperpanjang umur aset.</p></div>
      <button type="button" class="sch-btn dark" onclick="SCH.add()"><i class="fa-solid fa-plus"></i> Buat Jadwal Baru</button></div>
      ${kpis()}<div class="sch-cols">${calendar()}${list()}</div>`;
  };
  const redraw = () => { SC.render(); };
  SC.pick = k => { SC.f.s = SC.f.s === k ? 'all' : k; SC.page = 1; redraw(); };
  SC.status = k => { SC.f.s = FL[k] ? k : 'all'; SC.page = 1; redraw(); };
  SC.q = v => { SC.f.q = v; SC.page = 1; const el = $('schList'); if (el) el.innerHTML = listBody(); };
  SC.go = n => { SC.page = Math.max(1, n); const el = $('schList'); if (el) el.innerHTML = listBody(); };
  SC.setView = v => { SC.view = v; redraw(); };
  SC.day = d => { SC.sel = SC.sel === d ? '' : d; SC.anchor = d; SC.page = 1; redraw(); };
  SC.shift = n => {
    const a = SC.anchor;
    if (SC.view === 'month') { const idx = (+a.slice(5, 7) - 1) + n, y = +a.slice(0, 4) + Math.floor(idx / 12); SC.anchor = `${y}-${pad(((idx % 12) + 12) % 12 + 1)}-01`; }
    else SC.anchor = addDays(a, n * (SC.view === 'week' ? 7 : 1));
    redraw();
  };

  /* ---------- detail ---------- */
  SC.detail = function (id) {
    const m = SC.items[id]; if (!m) return; const s = ds(m), dd = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
    const bt = (fn, ic, t, cls) => `<button type="button" class="sch-btn ${cls || 'ghost'}" onclick="Swal.close();${fn}"><i class="fa-solid ${ic}"></i> ${t}</button>`;
    Swal.fire({ title: esc(m.name), width: 520, showConfirmButton: false, showCloseButton: true, ...SW,
      html: `<span class="sch-badge s-${s}">${LBL[s]}</span><dl class="sch-dl">${dd('ID Aset', esc(m.assetId || '-'))}${dd('Jenis pekerjaan', esc(m.type || '-'))}${dd('Tanggal', `${DOWF[dowOf(m.date)]}, ${fd(m.date)}`)}${dd('Jam', time(m))}
        ${dd('Lokasi', esc([m.branch, m.loc].filter(Boolean).join(' · ') || '-'))}${dd('Vendor', esc(m.vendor || 'Dikerjakan internal'))}${dd('PIC', esc(m.pic || '-'))}${dd('Perkiraan biaya', m.cost ? rp(m.cost) : '-')}
        ${dd('Pengulangan', RECUR[m.recur] || RECUR.once)}${m.st === 'done' ? dd('Selesai pada', fd(m.doneAt) + (m.doneCost ? ' · ' + rp(m.doneCost) : '')) + (m.doneNote ? dd('Hasil', esc(m.doneNote)) : '') : dd('Ingatkan', (m.remind || 3) + ' hari sebelumnya')}${m.note ? dd('Catatan', esc(m.note)) : ''}</dl>
        <div class="sch-det-actions">${m.st === 'sched' ? bt(`SCH.start('${m.id}')`, 'fa-gears', 'Mulai dikerjakan') : ''}${m.st !== 'done' ? bt(`SCH.finish('${m.id}')`, 'fa-circle-check', 'Selesai', 'amber') : (m.nextId ? '' : bt(`SCH.reopen('${m.id}')`, 'fa-pen', 'Buka kembali'))}${bt(`SCH.edit('${m.id}')`, 'fa-pen', 'Edit')}${bt(`SCH.del('${m.id}')`, 'fa-trash', 'Hapus', 'ghost danger')}</div>` });
  };

  /* ---------- tambah / ubah ---------- */
  const IN = 'w-full px-3 py-2 text-sm rounded-lg bg-[#150a05] border border-white/10 text-white';
  const fld = (l, h) => `<label class="block text-left text-xs font-bold mb-1 mt-3 text-[#edd5b3]">${l}</label>${h}`;
  const sel = (k, opts, v) => `<select id="sch_${k}" class="${IN}">${opts.map(o => `<option value="${esc(o[0])}" ${String(o[0]) === String(v) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
  const inp = (k, v, t, x) => `<input id="sch_${k}" type="${t || 'text'}" value="${esc(v == null ? '' : v)}" class="${IN}" ${x || ''}>`;
  const assetLabel = a => `${a.id} — ${a.name}`;
  async function form(m, preDate) {
    const cur = m || {}, brs = GAX.branchesAll(), A = (typeof mine === 'function' ? mine() : []).filter(a => !dead(a));
    if (cur.branch && !brs.includes(cur.branch)) brs.unshift(cur.branch);
    const curAsset = cur.assetId ? (A.find(a => a.id === cur.assetId) ? assetLabel(A.find(a => a.id === cur.assetId)) : cur.name) : (cur.name || '');
    const html = `<datalist id="sch_al">${A.map(a => `<option value="${esc(assetLabel(a))}">`).join('')}</datalist>
      ${fld('Aset (pilih dari daftar atau ketik nama sendiri)', inp('asset', curAsset, 'text', 'list="sch_al" autocomplete="off" placeholder="Cari ID / nama aset..."'))}
      ${fld('Jenis pekerjaan', sel('type', TYPES.map(x => [x, x]), cur.type || TYPES[0]))}
      ${fld('Tanggal', inp('date', cur.date || preDate || today(), 'date'))}
      <div class="grid grid-cols-2 gap-3"><div>${fld('Jam mulai', inp('t1', cur.t1 || '09:00', 'time'))}</div><div>${fld('Jam selesai', inp('t2', cur.t2 || '11:00', 'time'))}</div></div>
      ${fld('Cabang', sel('branch', [['', 'Umum / Kantor Pusat']].concat(brs.map(x => [x, x])), cur.branch || ''))}
      ${fld('Ruangan / lokasi detail (opsional)', inp('loc', cur.loc || '', 'text', 'placeholder="mis. Ruang Marketing"'))}
      ${fld('Vendor (opsional)', sel('vendor', [['', 'Dikerjakan internal']].concat(AM.vendors.map(v => [v.name, v.name])), cur.vendor || ''))}
      ${fld('PIC / penanggung jawab (opsional)', inp('pic', cur.pic || ''))}
      ${fld('Perkiraan biaya (Rp, opsional)', inp('cost', cur.cost || '', 'number', 'min="0"'))}
      ${fld('Pengulangan', sel('recur', Object.keys(RECUR).map(k => [k, RECUR[k]]), cur.recur || 'once'))}
      ${fld('Ingatkan', sel('remind', [['1', '1 hari sebelumnya'], ['3', '3 hari sebelumnya'], ['7', '7 hari sebelumnya']], String(cur.remind || 3)))}
      ${fld('Catatan (opsional)', inp('note', cur.note || ''))}`;
    const r = await Swal.fire({ title: m ? 'Edit Jadwal Maintenance' : 'Buat Jadwal Baru', html, width: 520, showCancelButton: true, confirmButtonText: 'Simpan', cancelButtonText: 'Batal', ...SW,
      preConfirm: () => {
        const g = k => $('sch_' + k).value.trim(), o = {}; ['asset', 'type', 'date', 't1', 't2', 'branch', 'loc', 'vendor', 'pic', 'cost', 'recur', 'remind', 'note'].forEach(k => o[k] = g(k));
        if (!o.asset) { Swal.showValidationMessage('Aset wajib diisi'); return false; }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(o.date)) { Swal.showValidationMessage('Tanggal tidak valid'); return false; }
        if (o.t1 && o.t2 && o.t2 <= o.t1) { Swal.showValidationMessage('Jam selesai harus setelah jam mulai'); return false; }
        if (o.cost && Number(o.cost) < 0) { Swal.showValidationMessage('Biaya tidak boleh negatif'); return false; }
        return o;
      } });
    if (!r.isConfirmed) return; const o = r.value;
    const hit = A.find(a => assetLabel(a) === o.asset) || A.find(a => a.id === o.asset); // cocok dengan daftar -> tautkan ke aset
    const nm = Object.assign({ st: 'sched', deleted: false }, cur, {
      id: cur.id || 'MS-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 4).toUpperCase(),
      assetId: hit ? hit.id : '', name: hit ? hit.name : o.asset, type: o.type, date: o.date, t1: o.t1, t2: o.t2, branch: o.branch || (hit ? hit.branch || '' : ''),
      loc: o.loc, vendor: o.vendor, pic: o.pic, cost: Number(o.cost) || 0, recur: o.recur, remind: +o.remind, note: o.note, day: +o.date.slice(8, 10)
    });
    put(nm); SC.anchor = nm.date; renderActive(); try { SC.notify(); } catch (e) { console.error(e); }
  }
  SC.add = () => form(null, SC.sel || '');
  SC.edit = id => { if (SC.items[id]) form(SC.items[id]); };

  /* ---------- mulai / selesai / buka kembali / hapus ---------- */
  SC.start = function (id) { const m = SC.items[id]; if (!m || m.st !== 'sched') return; put(Object.assign({}, m, { st: 'doing', startedAt: today() })); renderActive(); };
  SC.finish = async function (id) {
    const m = SC.items[id]; if (!m || m.st === 'done') return;
    const nxt = m.recur && m.recur !== 'once' ? addPeriod(m.date, m.recur, m.day) : '';
    const r = await Swal.fire({ title: 'Tandai Selesai', width: 480, showCancelButton: true, confirmButtonText: 'Tandai Selesai', cancelButtonText: 'Batal', ...SW,
      html: `${fld('Tanggal selesai', inp('done', today(), 'date'))}${fld('Biaya aktual (Rp, opsional)', inp('dcost', m.cost || '', 'number', 'min="0"'))}${fld('Hasil / catatan (opsional)', inp('dnote', ''))}
        <p class="text-left text-[11px] text-dobah-200/60 mt-3">${esc(m.name)} · ${fd(m.date)}${nxt ? '<br>Jadwal berikutnya otomatis dibuat pada ' + fd(nxt) + '.' : ''}</p>`,
      preConfirm: () => { const d = $('sch_done').value.trim(); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) { Swal.showValidationMessage('Tanggal tidak valid'); return false; } return { d, c: Number($('sch_dcost').value) || 0, n: $('sch_dnote').value.trim() }; } });
    if (!r.isConfirmed) return;
    const nm = Object.assign({}, m, { st: 'done', doneAt: r.value.d, doneCost: r.value.c, doneNote: r.value.n, doneBy: who() });
    if (nxt) { // jadwal berulang -> buat jadwal periode berikutnya
      const nid = 'MS-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 4).toUpperCase();
      put(Object.assign({}, m, { id: nid, date: nxt, st: 'sched', doneAt: '', doneCost: 0, doneNote: '', doneBy: '', startedAt: '', nextId: '', from: m.id }));
      nm.nextId = nid;
    }
    put(nm); renderActive();
    Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Jadwal ditandai selesai', showConfirmButton: false, timer: 2500, ...SW });
  };
  SC.reopen = function (id) { const m = SC.items[id]; if (!m || m.st !== 'done' || m.nextId) return; put(Object.assign({}, m, { st: 'sched', doneAt: '', doneCost: 0, doneNote: '' })); renderActive(); };
  SC.del = async function (id) {
    const m = SC.items[id]; if (!m) return;
    if (!(await confirmBox('Hapus jadwal?', `"${m.name}" pada ${fd(m.date)} tidak akan tampil lagi.`))) return;
    put(Object.assign({}, m, { deleted: true })); renderActive();
  };
  SC.csv = function () {
    const rows = [['Aset', 'ID Aset', 'Jenis', 'Tanggal', 'Jam', 'Cabang', 'Lokasi', 'Vendor', 'PIC', 'Perkiraan Biaya', 'Pengulangan', 'Status', 'Selesai Pada', 'Biaya Aktual']];
    filtered().forEach(m => rows.push([m.name, m.assetId, m.type, m.date, time(m), m.branch || 'Umum', m.loc, m.vendor || 'Internal', m.pic, m.cost || 0, RECUR[m.recur] || '', LBL[ds(m)], m.doneAt || '', m.doneCost || 0]));
    GAX.csv('jadwal-maintenance-' + GAX.stamp() + '.csv', rows);
  };

  /* ---------- notifikasi dalam aplikasi (GA) ---------- */
  SC.notify = function () {
    if (!isGA()) return; load(); const st = nload(); if (!st) return; NC.fresh = [];
    const act = live().filter(isAct), nm = L => L.slice(0, 3).map(m => m.name).join(', ') + (L.length > 3 ? ` +${L.length - 3}` : '');
    const late = act.filter(m => m.st === 'sched' && days(m.date) < 0);
    if (late.length) add({ key: 'ms|late|' + ld(), type: 'msch', level: 'danger', tab: 'asch', title: `${late.length} jadwal maintenance terlambat`, msg: nm(late) });
    act.forEach(m => {
      const d = days(m.date); if (d < 0 || d > (m.remind || 3)) return;
      const bk = d === 0 ? 0 : [1, 3, 7].find(x => x >= d);
      add({ key: `ms|${m.id}|${m.date}|${bk}`, type: 'msch', level: d <= 1 ? 'danger' : 'warn', tab: 'asch',
        title: d === 0 ? 'Maintenance dijadwalkan hari ini' : `Maintenance ${d} hari lagi`, msg: `${m.name} · ${where(m)} (${fd(m.date)})` });
    });
    if (NC.fresh.length) { nsave(); ui(); announce(NC.fresh); }
  };
  try { IC.msch = 'fa-calendar-check'; } catch (e) { /* IC tidak tersedia: ikon lonceng dipakai */ }
  const _scan = NC.scan; NC.scan = function () { _scan.apply(this, arguments); try { SC.notify(); } catch (e) { console.error(e); } };

  GAX.regTab('asch', { title: 'Schedule Maintenance Aset', render: () => SC.render(), gaOnly: true });
  window.addEventListener('profile-ready', () => { load(); watch(); SC.notify(); });
})();
