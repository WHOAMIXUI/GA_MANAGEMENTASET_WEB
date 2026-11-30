/* Modul Aset: Dashboard Hasil Penjualan Aset (khusus GA Manager).
   Dimuat setelah 21-today.js. Tidak menyimpan apa pun dan tidak menambah koleksi/aturan Firestore:
   semuanya dihitung dari data yang SUDAH dimuat aplikasi. Gaya ada di css/sales.css (kelas sl-*).

   Dua sumber penjualan:
   1. Jual beli antar toko   -> AM.trades  (tanggal, dari, ke, qty, harga/unit, total)
   2. Dijual keluar          -> aset berstatus Disposed dengan disposal.method === 'Dijual'
                                (hasil jual = disposal.proceeds, tanggal = disposal.date)

   Laba/rugi = hasil jual dikurangi nilai buku pada tanggal jual (penyusutan garis lurus, sama dengan dep() di 01-core.js).
   Bila harga perolehan aset belum diisi, laba/rugi baris itu tidak dihitung (ditampilkan "—"). */
(() => {
  const SL = window.SL = { f: { per: 'all', cat: '', br: '', ch: 'all', q: '', sk: 'date', sd: -1, page: 1 }, charts: [] };
  const PAGE = 10;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const PER = { all: 'Semua waktu', '30': '30 hari terakhir', '90': '90 hari terakhir', '365': '12 bulan terakhir', ytd: 'Tahun ini' };
  const CH = { all: 'Semua jenis', trade: 'Antar toko', out: 'Dijual keluar' };
  const PAL = ['#e2ae60', '#8d7556', '#b7843c', '#5f4b3a', '#d8c19b', '#a0643a'], OTHER = '#6e5c4c';
  const fd = d => d ? `${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : '-';
  const tv = (n, d) => { try { return themeVar(n, d); } catch (e) { return d; } };
  const isLight = () => document.documentElement.getAttribute('data-theme') === 'light';
  const short = n => { const a = Math.abs(n), s = n < 0 ? '−' : ''; return s + (a >= 1e9 ? (a / 1e9).toFixed(1) + ' M' : a >= 1e6 ? (a / 1e6).toFixed(a % 1e6 ? 1 : 0) + ' Jt' : a >= 1e3 ? Math.round(a / 1e3) + ' Rb' : a); };
  const ym = d => String(d).slice(0, 7);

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
  const filt = all => all.filter(r => inPeriod(r) && (SL.f.ch === 'all' || r.ch === SL.f.ch) && (!SL.f.br || r.br === SL.f.br) && (!SL.f.cat || (r.cat || '') === SL.f.cat));
  const sumBy = (L, kf, vf) => { const g = {}; L.forEach(r => { const k = kf(r); g[k] = (g[k] || 0) + vf(r); }); return g; };
  const lum = h => { const n = parseInt(h.slice(1), 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255; return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };

  // 5 kategori terbesar + "Lainnya"; warna konsisten di grafik batang dan donat
  function groups(L) {
    const t = sumBy(L, r => r.cat || '(Tanpa kategori)', r => r.total), names = Object.keys(t).sort((a, b) => t[b] - t[a]), top = names.slice(0, 5);
    const g = n => top.includes(n) ? n : 'Lainnya', list = names.length > 5 ? [...top, 'Lainnya'] : top;
    return { g, list, color: n => n === 'Lainnya' ? OTHER : PAL[top.indexOf(n) % PAL.length] };
  }

  const spark = arr => {
    if (!arr || !arr.length) return '';
    const w = 68, h = 24, mx = Math.max(...arr), mn = Math.min(...arr);
    const pts = arr.map((v, i) => `${arr.length > 1 ? (i / (arr.length - 1)) * w : w / 2},${mx === mn ? h / 2 : h - 2 - ((v - mn) / (mx - mn)) * (h - 4)}`).join(' ');
    return `<svg class="sl-spark" viewBox="0 0 ${w} ${h}" style="color:var(--sl-gold-2)" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  };
  const kp = (lbl, val, ic, foot, sp) => `<div class="sl-card sl-kpi"><div class="sl-kpi-top"><div class="sl-ico"><i class="fa-solid ${ic}"></i></div><span class="sl-kpi-lbl">${lbl}</span></div><div class="sl-kpi-val sl-num">${val}</div><div class="sl-kpi-foot"><span class="sl-kpi-note">${foot}</span>${sp || ''}</div></div>`;
  const fld = (label, id, map, cur, key) => `<label class="sl-field"><span>${label}</span><select id="${id}" class="sl-sel" onchange="SL.set('${key}',this.value)">${Object.keys(map).map(k => `<option value="${esc(k)}"${k === cur ? ' selected' : ''}>${esc(map[k])}</option>`).join('')}</select></label>`;
  const badge = c => c === 'trade' ? '<span class="sl-badge sl-b-trade">Antar toko</span>' : '<span class="sl-badge sl-b-out">Dijual keluar</span>';
  const gainCell = r => {
    if (r.gain == null) return '<span style="color:var(--sl-mut)">—</span>';
    const up = r.gain >= 0, pc = r.book > 0 ? (r.gain / r.book * 100).toFixed(1) : null;
    return `<span class="sl-strong ${up ? 'sl-up' : 'sl-dn'}">${up ? '+' : '−'}${rp(Math.abs(Math.round(r.gain)))}</span>${pc != null ? `<small class="${up ? 'sl-up' : 'sl-dn'}">${up ? '+' : '−'}${Math.abs(pc)}%</small>` : ''}`;
  };

  SL.render = function () {
    const v = $('view-asls'); if (!v) return;
    if (!isGA()) { v.innerHTML = ''; return; }
    SL.charts.forEach(c => { try { c.destroy(); } catch (e) {} }); SL.charts = [];
    const ALL = rows(), L = filt(ALL);
    const brs = [...new Set(ALL.map(r => r.br).filter(Boolean))].sort(), cats = [...new Set(ALL.map(r => r.cat).filter(Boolean))].sort();
    const brMap = Object.assign({ '': 'Semua cabang' }, Object.fromEntries(brs.map(b => [b, b])));
    const catMap = Object.assign({ '': 'Semua kategori' }, Object.fromEntries(cats.map(c => [c, c])));

    // angka ringkasan
    const rev = L.reduce((n, r) => n + r.total, 0), units = L.reduce((n, r) => n + r.qty, 0);
    const known = L.filter(r => r.gain != null), gain = known.reduce((n, r) => n + r.gain, 0), kBook = known.reduce((n, r) => n + r.book, 0);
    const ms = [...new Set(L.map(r => ym(r.date)))].sort().slice(-12);
    const msum = (f, m) => L.filter(r => ym(r.date) === m).reduce((n, r) => n + f(r), 0);
    const cm = today().slice(0, 7), pd = new Date(); pd.setDate(1); pd.setMonth(pd.getMonth() - 1);
    const pm = pd.getFullYear() + '-' + String(pd.getMonth() + 1).padStart(2, '0'), cur = msum(r => r.total, cm), prv = msum(r => r.total, pm);
    const mom = prv > 0 ? `<span class="${cur >= prv ? 'sl-up' : 'sl-dn'}">${cur >= prv ? '+' : '−'}${(Math.abs(cur - prv) / prv * 100).toFixed(1)}% MoM</span>` : `${L.length} transaksi`;
    const margin = kBook > 0 ? gain / kBook * 100 : null;
    const bt = sumBy(L, r => r.br || '(Tanpa cabang)', r => r.total), topBr = Object.keys(bt).sort((a, b) => bt[b] - bt[a])[0];
    const sp = f => spark(ms.slice(-8).map(m => f(m)));

    const kpis = kp('Total Hasil Penjualan', rp(rev), 'fa-wallet', mom, sp(m => msum(r => r.total, m)))
      + kp('Laba / Rugi vs Nilai Buku', known.length ? (gain >= 0 ? '+' : '−') + rp(Math.abs(Math.round(gain))) : '—', 'fa-scale-balanced',
        margin == null ? 'Harga perolehan belum diisi' : `<span class="${margin >= 0 ? 'sl-up' : 'sl-dn'}">${margin >= 0 ? '+' : '−'}${Math.abs(margin).toFixed(1)}% margin</span>`,
        sp(m => L.filter(r => ym(r.date) === m && r.gain != null).reduce((n, r) => n + r.gain, 0)))
      + kp('Unit Terjual', units, 'fa-boxes-stacked', `${L.length} transaksi`, sp(m => msum(r => r.qty, m)))
      + kp('Cabang Teratas', topBr ? esc(topBr) : '—', 'fa-location-dot', topBr ? rp(bt[topBr]) : 'Belum ada penjualan');

    const hasChart = !!window.Chart && L.length;
    const emptyMsg = !L.length ? 'Belum ada penjualan pada filter ini.' : 'Grafik belum termuat (cek koneksi internet).';
    const G = groups(L), tot = L.reduce((n, r) => n + r.total, 0), gt = sumBy(L, r => G.g(r.cat || '(Tanpa kategori)'), r => r.total);
    const legend = G.list.map(n => `<div class="sl-lg"><i style="background:${G.color(n)}"></i><b title="${esc(n)}">${esc(n)}</b><em>${tot ? Math.round((gt[n] || 0) / tot * 100) : 0}%</em></div>`).join('');

    v.innerHTML = `<div class="sl">
      <div class="sl-card sl-filters">
        ${fld('Periode', 'slPer', PER, SL.f.per, 'per')}${fld('Kategori', 'slCat', catMap, SL.f.cat, 'cat')}${fld('Cabang', 'slBrF', brMap, SL.f.br, 'br')}${fld('Jenis', 'slCh', CH, SL.f.ch, 'ch')}
        <div class="sl-actions"><button type="button" class="sl-btn" onclick="SL.csv()"><i class="fa-solid fa-file-csv"></i>.CSV</button><button type="button" class="sl-btn sl-pri" onclick="switchTab('amkt')"><i class="fa-solid fa-store"></i>Buka Jual Beli</button></div>
      </div>
      <div class="sl-kpis">${kpis}</div>
      <div class="sl-charts">
        <div class="sl-card sl-pad"><div class="sl-chart-h"><div><h3 class="sl-title">Hasil Penjualan &amp; Laba/Rugi per Bulan</h3><p class="sl-sub">Batang: hasil jual per kategori · Garis: laba/rugi (sumbu kanan)</p></div></div>
          <div class="sl-canvas">${hasChart ? '<canvas id="slMon"></canvas>' : `<div class="sl-empty">${emptyMsg}</div>`}</div></div>
        <div class="sl-card sl-pad"><div class="sl-chart-h"><div><h3 class="sl-title">Penjualan per Kategori</h3><p class="sl-sub">Porsi dari total hasil jual</p></div></div>
          ${hasChart ? `<div class="sl-donut"><div class="sl-dwrap"><canvas id="slDon"></canvas></div><div class="sl-legend">${legend}</div></div>` : `<div class="sl-canvas"><div class="sl-empty">${emptyMsg}</div></div>`}</div>
      </div>
      <div class="sl-card">
        <div class="sl-thead"><div><h3 class="sl-title">Transaksi Penjualan Terbaru</h3><p class="sl-sub">Klik judul kolom untuk mengurutkan</p></div>
          <input type="search" id="slQ" class="sl-search" placeholder="Cari aset, cabang, pembeli…" value="${esc(SL.f.q)}" oninput="SL.search(this.value)" aria-label="Cari transaksi"></div>
        <div id="slTbl"></div>
      </div></div>`;
    SL.renderTable();
    if (hasChart) draw(L, G, ms);
  };

  // daftar tabel = filter + kotak cari + urutan
  SL.list = function () {
    const q = SL.f.q.trim().toLowerCase(), k = SL.f.sk, d = SL.f.sd;
    const S = { id: r => r.id, name: r => r.name, cat: r => r.cat, br: r => r.br, date: r => r.date, book: r => r.book, total: r => r.total, gain: r => r.gain, ch: r => r.ch };
    let T = filt(rows());
    if (q) T = T.filter(r => [r.id, r.name, r.cat, r.br, r.to, r.by, r.ch === 'trade' ? 'antar toko' : 'dijual keluar'].some(x => String(x || '').toLowerCase().includes(q)));
    return T.sort((a, b) => {
      const x = S[k](a), y = S[k](b);
      if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
      return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'id')) * d;
    });
  };

  SL.renderTable = function () {
    const box = $('slTbl'); if (!box) return;
    const T = SL.list(), pages = Math.max(1, Math.ceil(T.length / PAGE)); SL.f.page = Math.min(Math.max(1, SL.f.page), pages);
    const p = SL.f.page, from = (p - 1) * PAGE, S = T.slice(from, from + PAGE);
    const cols = [['id', 'ID Aset'], ['name', 'Nama Aset'], ['cat', 'Kategori'], ['br', 'Cabang'], ['date', 'Tgl Jual'], ['book', 'Nilai Buku'], ['total', 'Harga Jual'], ['gain', 'Laba / Rugi'], ['ch', 'Jenis']];
    const head = cols.map(([k, l]) => { const on = SL.f.sk === k; return `<th scope="col" aria-sort="${on ? (SL.f.sd > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" class="${on ? 'on' : ''}" onclick="SL.sort('${k}')">${l}<i class="fa-solid ${on ? (SL.f.sd > 0 ? 'fa-sort-up' : 'fa-sort-down') : 'fa-sort'}"></i></button></th>`; }).join('');
    const body = S.map(r => `<tr><td class="sl-num">${esc(r.id)}</td><td class="sl-strong">${esc(r.name)}<small>${r.qty} unit · ke ${esc(r.to)}</small></td><td>${esc(r.cat) || '—'}</td><td>${esc(r.br || '—')}</td><td class="sl-num" style="white-space:nowrap">${esc(fd(r.date))}</td><td class="sl-num">${r.book != null ? rp(Math.round(r.book)) : '—'}</td><td class="sl-num sl-strong">${rp(r.total)}</td><td class="sl-num">${gainCell(r)}</td><td>${badge(r.ch)}</td></tr>`).join('');
    const nums = []; for (let i = Math.max(1, p - 2); i <= Math.min(pages, Math.max(p + 2, 5)); i++) nums.push(i);
    const pager = `<button type="button" class="sl-pg" onclick="SL.page(${p - 1})" ${p <= 1 ? 'disabled' : ''} aria-label="Halaman sebelumnya"><i class="fa-solid fa-chevron-left"></i></button>${nums.map(n => `<button type="button" class="sl-pg ${n === p ? 'on' : ''}" onclick="SL.page(${n})">${n}</button>`).join('')}<button type="button" class="sl-pg" onclick="SL.page(${p + 1})" ${p >= pages ? 'disabled' : ''} aria-label="Halaman berikutnya"><i class="fa-solid fa-chevron-right"></i></button>`;
    const unk = T.some(r => r.gain == null);
    box.innerHTML = T.length
      ? `<div class="sl-scroll"><table class="sl-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>
         <div class="sl-tfoot"><span>Menampilkan ${from + 1}–${from + S.length} dari ${T.length} transaksi${unk ? '<br>Laba/rugi “—” = harga perolehan aset belum diisi.' : ''}</span><div class="sl-pager">${pager}</div></div>`
      : `<div class="sl-none">${SL.f.q ? 'Tidak ada transaksi yang cocok dengan pencarian.' : 'Belum ada penjualan pada filter ini. Penjualan antar toko dicatat di menu Jual Beli; penjualan keluar dicatat lewat Pemusnahan dengan metode “Dijual”.'}</div>`;
  };

  function draw(L, G, ms) {
    const txt = tv('--chart-text', '#edd5b3'), grid = tv('--chart-grid', 'rgba(255,255,255,0.05)'), bd = tv('--chart-border', '#22120a');
    const tick = { color: txt, font: { size: 10 } }, lineC = isLight() ? '#b45f06' : '#f6d79b';
    const lab = ms.map(m => MON[+m.slice(5, 7) - 1] + ' ' + m.slice(2, 4));
    const bars = G.list.map(n => ({ type: 'bar', label: n, backgroundColor: G.color(n), borderRadius: 3, stack: 's', yAxisID: 'y', order: 2,
      data: ms.map(m => L.filter(r => ym(r.date) === m && G.g(r.cat || '(Tanpa kategori)') === n).reduce((a, r) => a + r.total, 0)) }));
    const line = { type: 'line', label: 'Laba/Rugi', yAxisID: 'y1', order: 1, borderColor: lineC, backgroundColor: lineC, borderWidth: 2, tension: .35, pointRadius: 3, pointBackgroundColor: lineC, spanGaps: true,
      data: ms.map(m => { const k = L.filter(r => ym(r.date) === m && r.gain != null); return k.length ? Math.round(k.reduce((a, r) => a + r.gain, 0)) : null; }) };
    SL.charts.push(new Chart($('slMon'), { data: { labels: lab, datasets: [...bars, line] },
      options: { maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { align: 'start', labels: { color: txt, usePointStyle: true, boxWidth: 8, font: { size: 10 } } }, tooltip: { callbacks: { label: c => ` ${c.dataset.label}: ${c.parsed.y < 0 ? '−' : ''}${rp(Math.abs(c.parsed.y))}` } } },
        scales: { x: { stacked: true, grid: { display: false }, ticks: tick },
          y: { stacked: true, grid: { color: grid }, ticks: Object.assign({ callback: v => short(v) }, tick) },
          y1: { position: 'right', grid: { drawOnChartArea: false }, ticks: Object.assign({ callback: v => short(v) }, tick) } } } }));

    const ds = G.list.map(n => L.filter(r => G.g(r.cat || '(Tanpa kategori)') === n).reduce((a, r) => a + r.total, 0)), tot = ds.reduce((a, b) => a + b, 0);
    const label = { id: 'slLab', afterDatasetsDraw(ch) {
      const { ctx } = ch, arcs = ch.getDatasetMeta(0).data; if (!tot || !arcs.length) return;
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      arcs.forEach((a, i) => { const p = ds[i] / tot; if (p < .06) return; const pos = a.tooltipPosition(); ctx.fillStyle = lum(G.color(G.list[i])) > .5 ? '#1d0f09' : '#fff8ec'; ctx.font = '800 10px "JetBrains Mono",monospace'; ctx.fillText(Math.round(p * 100) + '%', pos.x, pos.y); });
      ctx.fillStyle = txt; ctx.font = '600 9px "Plus Jakarta Sans",sans-serif'; ctx.fillText('Total', arcs[0].x, arcs[0].y - 9);
      ctx.font = '800 13px "JetBrains Mono",monospace'; ctx.fillText(short(tot), arcs[0].x, arcs[0].y + 7); ctx.restore(); } };
    SL.charts.push(new Chart($('slDon'), { type: 'doughnut', plugins: [label], data: { labels: G.list, datasets: [{ data: ds, backgroundColor: G.list.map(G.color), borderColor: bd, borderWidth: 2 }] },
      options: { maintainAspectRatio: false, animation: false, cutout: '60%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ` ${c.label}: ${rp(c.parsed)}` } } } } }));
  }

  SL.set = function (k, val) { SL.f[k] = val; SL.f.page = 1; SL.render(); };
  SL.sort = function (k) { if (SL.f.sk === k) SL.f.sd *= -1; else { SL.f.sk = k; SL.f.sd = ['id', 'name', 'cat', 'br', 'ch'].includes(k) ? 1 : -1; } SL.f.page = 1; SL.renderTable(); };
  SL.page = function (n) { SL.f.page = n; SL.renderTable(); };
  SL.search = function (q) { clearTimeout(SL._t); SL._t = setTimeout(() => { SL.f.q = q; SL.f.page = 1; SL.renderTable(); }, 150); };
  SL.csv = function () {
    if (!isGA()) return;
    const L = SL.list(); // sama dengan yang tampil di tabel (filter + pencarian)
    GAX.csv(`hasil_penjualan_aset_${GAX.stamp()}.csv`, [['Tanggal', 'ID', 'Aset', 'Kategori', 'Jenis', 'Cabang Penjual', 'Pembeli / Tujuan', 'Qty', 'Harga per Unit', 'Total', 'Nilai Buku', 'Laba/Rugi', 'Dicatat Oleh'],
      ...L.map(r => [r.date, r.id, r.name, r.cat, r.ch === 'trade' ? 'Antar toko' : 'Dijual keluar', r.br, r.to, r.qty, r.unit, r.total, r.book == null ? '' : Math.round(r.book), r.gain == null ? '' : Math.round(r.gain), r.by])]);
  };

  // daftar menu + judul halaman + hak akses (mengikuti pola 19-bills.js)
  GAX.regTab('asls', { title: 'Dashboard Hasil Penjualan Aset', render: () => SL.render(), gaOnly: true });
})();
