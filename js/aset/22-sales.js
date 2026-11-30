/* Modul Aset: Dashboard Hasil Penjualan Aset (khusus GA Manager).
   Dimuat setelah 21-today.js. Tidak menyimpan apa pun dan tidak menambah koleksi/aturan Firestore:
   semuanya dihitung dari data yang SUDAH dimuat aplikasi.

   Dua sumber penjualan:
   1. Jual beli antar toko   -> AM.trades  (tanggal, dari, ke, qty, harga/unit, total)
   2. Dijual keluar          -> aset berstatus Disposed dengan disposal.method === 'Dijual'
                                (hasil jual = disposal.proceeds, tanggal = disposal.date)

   Laba/rugi = hasil jual dikurangi nilai buku pada tanggal jual (penyusutan garis lurus, sama dengan dep() di 01-core.js).
   Bila harga perolehan aset belum diisi, laba/rugi baris itu tidak dihitung (ditampilkan "—"). */
(() => {
  const SL = window.SL = { f: { per: 'all', ch: 'all', br: '' }, charts: [] };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const PER = { all: 'Semua waktu', '30': '30 hari terakhir', '90': '90 hari terakhir', ytd: 'Tahun ini' };
  const CH = { all: 'Semua jenis penjualan', trade: 'Antar toko', out: 'Dijual keluar' };
  const fd = d => d ? `${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : '-';
  const tv = (n, d) => { try { return themeVar(n, d); } catch (e) { return d; } };

  // nilai buku pada tanggal jual (garis lurus); null bila harga perolehan belum diisi
  function bookAt(a, date, qty) {
    if (!a || !(Number(a.price) > 0)) return null;
    const life = Number(AM.life && AM.life[a.category]) || 5, P = Number(a.price) * qty;
    const yrs = Math.max(0, (new Date(date) - new Date(a.date)) / 31557600000);
    return Math.max(0, P - (P / life) * yrs);
  }

  // gabungkan kedua sumber menjadi satu daftar baris seragam
  function rows() {
    const out = [];
    (AM.trades || []).forEach(x => {
      const a = AM.assets.find(z => z.id === (x.newAssetId || x.assetId)) || AM.assets.find(z => z.id === x.assetId);
      const bk = bookAt(a, x.date, x.qty);
      out.push({ id: x.id, ch: 'trade', date: x.date, name: x.name, cat: x.category || '', br: x.from, to: x.to, qty: x.qty, unit: x.price, total: x.total, book: bk, gain: bk == null ? null : x.total - bk, by: x.seller || '' });
    });
    AM.assets.forEach(a => {
      const d = a.disposal; if (!d || d.method !== 'Dijual') return;
      const n = Number(d.qty) || (parseInt(a.qty) || 1), tot = Number(d.proceeds) || 0, bk = bookAt(a, d.date, n);
      out.push({ id: a.id, ch: 'out', date: d.date, name: a.name, cat: a.category || '', br: a.branch, to: 'Pembeli luar', qty: n, unit: n ? Math.round(tot / n) : 0, total: tot, book: bk, gain: bk == null ? null : tot - bk, by: d.by || '' });
    });
    return out.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }

  function inPeriod(r) {
    const p = SL.f.per; if (p === 'all') return true;
    if (p === 'ytd') return String(r.date).slice(0, 4) === today().slice(0, 4);
    return (Date.now() - new Date(r.date)) / 864e5 <= Number(p);
  }
  const filt = all => all.filter(r => inPeriod(r) && (SL.f.ch === 'all' || r.ch === SL.f.ch) && (!SL.f.br || r.br === SL.f.br));
  const sumBy = (L, kf, vf) => { const g = {}; L.forEach(r => { const k = kf(r); g[k] = (g[k] || 0) + vf(r); }); return g; };
  const gainTxt = g => g == null ? '<span class="text-dobah-200/40">—</span>' : `<span class="font-bold ${g >= 0 ? 'text-emerald-400' : 'text-rose-400'}">${g >= 0 ? '+' : '−'}${rp(Math.abs(g))}</span>`;
  const chBadge = c => c === 'trade'
    ? '<span class="px-2.5 py-1 text-[10px] uppercase font-bold rounded border bg-blue-500/10 text-blue-400 border-blue-500/20">Antar toko</span>'
    : '<span class="px-2.5 py-1 text-[10px] uppercase font-bold rounded border bg-amber-500/10 text-amber-400 border-amber-500/20">Dijual keluar</span>';
  const sel = (id, map, cur, fn) => `<select id="${id}" onchange="${fn}(this.value)" class="glass-input px-3.5 py-2 text-xs sm:text-sm font-semibold">${Object.keys(map).map(k => `<option value="${esc(k)}"${k === cur ? ' selected' : ''}>${esc(map[k])}</option>`).join('')}</select>`;

  SL.render = function () {
    const v = $('view-asls'); if (!v) return;
    if (!isGA()) { v.innerHTML = ''; return; }
    SL.charts.forEach(c => { try { c.destroy(); } catch (e) {} }); SL.charts = [];
    const ALL = rows(), L = filt(ALL), brs = [...new Set(ALL.map(r => r.br).filter(Boolean))].sort();
    const brMap = Object.assign({ '': 'Semua cabang penjual' }, Object.fromEntries(brs.map(b => [b, b])));
    const rev = L.reduce((n, r) => n + r.total, 0), units = L.reduce((n, r) => n + r.qty, 0),
      known = L.filter(r => r.gain != null), gain = known.reduce((n, r) => n + r.gain, 0),
      avg = L.length ? Math.round(rev / L.length) : 0;
    const tr = L.filter(r => r.ch === 'trade'), ou = L.filter(r => r.ch === 'out');
    const body = L.slice(0, 50).map(r => `<tr class="hover:bg-white/[0.02]"><td class="p-4 whitespace-nowrap">${esc(fd(r.date))}${sub(esc(r.id))}</td><td class="p-4 font-bold text-white">${esc(r.name)}${sub(esc(r.cat) || '—')}</td><td class="p-4">${chBadge(r.ch)}</td><td class="p-4 text-xs">${esc(r.br || '—')} <i class="fa-solid fa-arrow-right mx-1 text-dobah-400"></i> ${esc(r.to)}</td><td class="p-4 font-mono font-bold text-white">${r.qty}</td><td class="p-4 font-mono">${rp(r.unit)}</td><td class="p-4 font-mono font-bold text-white">${rp(r.total)}</td><td class="p-4 font-mono text-xs">${gainTxt(r.gain)}${r.book != null ? sub('Nilai buku ' + rp(Math.round(r.book))) : ''}</td></tr>`).join('');
    v.innerHTML = `<div class="glass-panel p-4 flex flex-wrap items-center gap-3">
        ${sel('slPer', PER, SL.f.per, 'SL.set.bind(null,\'per\')')}${sel('slCh', CH, SL.f.ch, 'SL.set.bind(null,\'ch\')')}${sel('slBr', brMap, SL.f.br, 'SL.set.bind(null,\'br\')')}
        <div class="ml-auto flex gap-2 flex-wrap"><button onclick="SL.csv()" class="modern-button bg-cocoa-800 text-dobah-200 border border-white/10 text-xs font-bold px-4 py-2"><i class="fa-solid fa-file-csv mr-1"></i>.CSV</button><button onclick="switchTab('amkt')" class="modern-button bg-dobah-400 text-cocoa-950 text-xs font-bold px-4 py-2"><i class="fa-solid fa-store mr-1"></i>Buka Jual Beli</button></div></div>
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">${kpi('Total Hasil Penjualan', rp(rev), 'fa-wallet')}${kpi('Jumlah Transaksi', L.length, 'fa-handshake', 'blue')}${kpi('Unit Terjual', units, 'fa-boxes-stacked', 'emerald')}${kpi('Laba / Rugi vs Nilai Buku', known.length ? (gain >= 0 ? '+' : '−') + rp(Math.abs(gain)) : '—', 'fa-scale-balanced', gain >= 0 ? 'emerald' : 'rose')}</div>
      <div class="grid grid-cols-1 md:grid-cols-3 gap-4"><div class="glass-panel p-4"><p class="text-[11px] font-extrabold uppercase tracking-wide text-dobah-200/70">Antar toko</p><p class="text-lg font-bold text-white mt-1">${rp(tr.reduce((n, r) => n + r.total, 0))}</p><p class="text-[11px] text-dobah-200/60">${tr.length} transaksi</p></div>
        <div class="glass-panel p-4"><p class="text-[11px] font-extrabold uppercase tracking-wide text-dobah-200/70">Dijual keluar</p><p class="text-lg font-bold text-white mt-1">${rp(ou.reduce((n, r) => n + r.total, 0))}</p><p class="text-[11px] text-dobah-200/60">${ou.length} transaksi</p></div>
        <div class="glass-panel p-4"><p class="text-[11px] font-extrabold uppercase tracking-wide text-dobah-200/70">Rata-rata per transaksi</p><p class="text-lg font-bold text-white mt-1">${rp(avg)}</p><p class="text-[11px] text-dobah-200/60">${esc(PER[SL.f.per])}</p></div></div>
      <div class="glass-panel p-5"><h3 class="text-sm font-bold text-white mb-3"><i class="fa-solid fa-chart-line text-dobah-400 mr-2"></i>Hasil Penjualan per Bulan</h3><div class="h-64"><canvas id="slMon"></canvas></div></div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4"><div class="glass-panel p-5"><h3 class="text-sm font-bold text-white mb-3"><i class="fa-solid fa-chart-pie text-dobah-400 mr-2"></i>Per Kategori Aset</h3><div class="h-64"><canvas id="slCat"></canvas></div></div>
        <div class="glass-panel p-5"><h3 class="text-sm font-bold text-white mb-3"><i class="fa-solid fa-store text-dobah-400 mr-2"></i>Per Cabang Penjual</h3><div class="h-64"><canvas id="slBr"></canvas></div></div></div>
      <h3 class="text-sm font-bold text-white mt-2"><i class="fa-solid fa-list text-dobah-400 mr-2"></i>Transaksi Terbaru${L.length > 50 ? ' <span class="font-normal text-dobah-200/60">(50 dari ' + L.length + ', selebihnya di .CSV)</span>' : ''}</h3>
      ${tbl(th('Tanggal', 'Aset', 'Jenis', 'Dari → Ke', 'Qty', 'Harga / Unit', 'Total', 'Laba / Rugi'), body, 'Belum ada penjualan pada filter ini. Penjualan antar toko dicatat di menu Jual Beli; penjualan keluar dicatat lewat Pemusnahan dengan metode “Dijual”.')}`;
    if (window.Chart && L.length) draw(L);
  };

  function draw(L) {
    const txt = tv('--chart-text', '#edd5b3'), grid = tv('--chart-grid', 'rgba(255,255,255,0.05)'), bd = tv('--chart-border', '#22120a'), C = window.COL || ['#f4a23a', '#60a5fa', '#34d399', '#fb7185', '#a78bfa'];
    const tick = { color: txt, font: { size: 10 } }, short = n => n >= 1e9 ? (n / 1e9).toFixed(1) + ' M' : n >= 1e6 ? (n / 1e6).toFixed(n % 1e6 ? 1 : 0) + ' Jt' : n >= 1e3 ? Math.round(n / 1e3) + ' Rb' : n;
    const tip = { callbacks: { label: c => ` ${c.dataset.label ? c.dataset.label + ': ' : ''}${rp(c.parsed.y != null && c.chart.config.options.indexAxis !== 'y' ? c.parsed.y : c.parsed.x != null ? c.parsed.x : c.parsed)}` } };
    // per bulan (maks 12 bulan terakhir pada data), dipisah per jenis
    const ms = [...new Set(L.map(r => String(r.date).slice(0, 7)))].sort().slice(-12), lab = ms.map(m => MON[+m.slice(5, 7) - 1] + ' ' + m.slice(2, 4));
    const per = c => ms.map(m => L.filter(r => r.ch === c && String(r.date).slice(0, 7) === m).reduce((n, r) => n + r.total, 0));
    SL.charts.push(new Chart($('slMon'), { type: 'bar', data: { labels: lab, datasets: [{ label: 'Antar toko', data: per('trade'), backgroundColor: '#60a5fa' }, { label: 'Dijual keluar', data: per('out'), backgroundColor: '#f4a23a' }] },
      options: { maintainAspectRatio: false, animation: false, plugins: { legend: { labels: { color: txt } }, tooltip: tip }, scales: { x: { stacked: true, grid: { color: grid }, ticks: tick }, y: { stacked: true, grid: { color: grid }, ticks: Object.assign({ callback: v => short(v) }, tick) } } } }));
    const cat = sumBy(L, r => r.cat || '(Tanpa kategori)', r => r.total);
    SL.charts.push(new Chart($('slCat'), { type: 'doughnut', data: { labels: Object.keys(cat), datasets: [{ data: Object.values(cat), backgroundColor: C, borderColor: bd }] },
      options: { maintainAspectRatio: false, animation: false, plugins: { legend: { position: 'right', labels: { color: txt } }, tooltip: { callbacks: { label: c => ` ${c.label}: ${rp(c.parsed)}` } } } } }));
    const br = sumBy(L, r => r.br || '(Tanpa cabang)', r => r.total), bk = Object.keys(br).sort((a, b) => br[b] - br[a]).slice(0, 8);
    SL.charts.push(new Chart($('slBr'), { type: 'bar', data: { labels: bk, datasets: [{ label: 'Hasil jual', data: bk.map(k => br[k]), backgroundColor: '#f4a23a' }] },
      options: { indexAxis: 'y', maintainAspectRatio: false, animation: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ` ${rp(c.parsed.x)}` } } }, scales: { x: { grid: { color: grid }, ticks: Object.assign({ callback: v => short(v) }, tick) }, y: { grid: { display: false }, ticks: tick } } } }));
  }

  SL.set = function (k, val) { SL.f[k] = val; SL.render(); };
  SL.csv = function () {
    if (!isGA()) return;
    const L = filt(rows());
    GAX.csv(`hasil_penjualan_aset_${GAX.stamp()}.csv`, [['Tanggal', 'ID', 'Aset', 'Kategori', 'Jenis', 'Cabang Penjual', 'Pembeli / Tujuan', 'Qty', 'Harga per Unit', 'Total', 'Nilai Buku', 'Laba/Rugi', 'Dicatat Oleh'],
      ...L.map(r => [r.date, r.id, r.name, r.cat, r.ch === 'trade' ? 'Antar toko' : 'Dijual keluar', r.br, r.to, r.qty, r.unit, r.total, r.book == null ? '' : Math.round(r.book), r.gain == null ? '' : Math.round(r.gain), r.by])]);
  };

  // daftar menu + judul halaman + hak akses (mengikuti pola 19-bills.js)
  GAX.regTab('asls', { title: 'Dashboard Hasil Penjualan Aset', render: () => SL.render(), gaOnly: true });
})();
