/* Modul Aset: incidents  (dimuat berurutan setelah file sebelumnya; berbagi scope global dengan modul aset lainnya) */
/* --- klasifikasi aset rusak / hilang --- */
const dead=a=>a.status==='Disposed'||a.status==='Lost';
const KIND={dmg_emp:['amber','Rusak — kelalaian karyawan'],dmg_use:['orange','Rusak — pemakaian wajar'],lost:['violet','Hilang'],mtc:['sky','Maintenance']};
const KEFF={dmg_emp:'Broken',dmg_use:'Broken',lost:'Lost',mtc:'Maintenance'}; // dampak tiap klasifikasi ke status aset
/* klasifikasi tambahan buatan GA (disimpan di appState.incidentKinds = [{id,label,effect:'Broken'|'Lost'}]) */
const KIND0={};Object.keys(KIND).forEach(k=>KIND0[k]=KIND[k].slice()); // label & warna asli klasifikasi bawaan
function syncKinds(){Object.keys(KIND).forEach(k=>{if(k.startsWith('ik_')){delete KIND[k];delete KEFF[k]}else if(KIND0[k])KIND[k]=KIND0[k].slice()});
 (appState.incidentKinds||[]).forEach(x=>{if(!x||!x.id||!x.label)return;
  if(KIND0[x.id]){KIND[x.id][1]=x.label} // bawaan: hanya nama yang bisa diganti, warna & dampak tetap
  else{KIND[x.id]=[x.effect==='Lost'?'violet':'rose',x.label];KEFF[x.id]=x.effect==='Lost'?'Lost':'Broken'}})}
const isHid=k=>(appState.hiddenKinds||[]).includes(k);window.syncKinds=syncKinds;syncKinds();
const kbadge=k=>{const[c,l]=KIND[k]||['slate',k];return `<span class="px-2.5 py-1 text-[10px] uppercase font-bold rounded border bg-${c}-500/10 text-${c}-400 border-${c}-500/20">${l}</span>`};
AM.report=async function(pre){syncKinds();const E=mine().filter(a=>!dead(a)&&freeQty(a)>=1);
 if(!E.length)return Swal.fire({title:'Tidak ada aset yang bisa dilaporkan',text:'Semua unit sedang dipinjam / dijual atau sudah dihapuskan.',icon:'info',...WN});
 const r=await ask('Lapor Rusak / Hilang',[
  {k:'a',l:'Aset',v:pre,opts:E.map(a=>[a.id,`${a.name} — ${a.branch||'-'} (${freeQty(a)} unit tersedia)`])},
  {k:'kind',l:'Klasifikasi',opts:[...Object.keys(KIND).filter(k=>!isHid(k)).map(k=>[k,KIND[k][1]]),...(isGA()?[['__new','➕ Tambah klasifikasi baru…']]:[])]},
  {k:'qty',l:'Jumlah unit',t:'number',v:1},
  {k:'who',l:'Karyawan terkait / penanggung jawab'},
  {k:'date',l:'Tanggal kejadian',t:'date',v:today()},
  ...(isGA()?[{k:'comp',l:'Ganti rugi dibebankan ke karyawan (Rp, opsional)',t:'number',v:0}]:[]),
  {k:'note',l:'Kronologi / catatan'}],'Simpan Laporan',{
  open:()=>{const s=$('sw_kind'),box=$('swNewKind');if(s&&box)s.onchange=()=>{box.style.display=s.value==='__new'?'block':'none';if(s.value==='__new')setTimeout(()=>$('swNkName').focus(),0)}},
  html:'<div id="swNewKind" style="display:none" class="text-left mt-3 p-3 rounded-lg border border-white/10 bg-[#150a05]"><label class="block text-xs font-bold mb-1 text-[#edd5b3]">Nama klasifikasi baru</label><input id="swNkName" type="text" maxlength="40" placeholder="mis. Rusak — bencana / force majeure" class="w-full px-3 py-2 text-sm rounded-lg bg-[#22120a] border border-white/10 text-white"><label class="block text-xs font-bold mb-1 mt-3 text-[#edd5b3]">Dampak ke status aset</label><select id="swNkEff" class="w-full px-3 py-2 text-sm rounded-lg bg-[#22120a] border border-white/10 text-white"><option value="Broken">Rusak (status aset menjadi Rusak)</option><option value="Lost">Hilang (status aset menjadi Hilang)</option></select></div>'
   +'<p class="text-left text-[11px] mt-3" style="color:#e1b782">Contoh: piring 16 unit → laporkan 6 unit “Rusak”, lalu laporkan lagi 7 unit “Hilang”. Sisa 3 unit tetap Baik. Pilih “Maintenance” bila aset hanya perlu servis/perawatan (bukan rusak atau hilang): status berubah ke Maintenance, tanpa nilai kerugian.</p>',
  check:o=>{if(o.kind==='__new'){const nm=($('swNkName').value||'').trim().replace(/\s+/g,' ');if(!nm)return 'Nama klasifikasi baru wajib diisi';if(Object.values(KIND).some(v=>v[1].toLowerCase()===nm.toLowerCase()))return 'Klasifikasi dengan nama itu sudah ada';o._nk={id:'ik_'+Date.now().toString(36),label:nm,effect:$('swNkEff').value==='Lost'?'Lost':'Broken'}}
   const ek=o._nk?o._nk.effect:KEFF[o.kind];
   const a=find(o.a);if(!a)return 'Aset tidak ditemukan';const n=parseInt(o.qty),mx=freeQty(a);
   if(!(n>=1&&n<=mx))return `Jumlah harus antara 1 dan ${mx}`;
   if(o.kind==='mtc'&&a.status==='Maintenance')return 'Aset ini sudah berstatus Maintenance';
   if(ek==='Broken'&&a.status==='Broken')return 'Aset ini sudah berstatus Rusak';
   if(o.kind==='dmg_emp'&&!o.who)return 'Nama karyawan wajib diisi untuk kerusakan karena kelalaian';
   if(o.comp!==undefined&&o.comp!==''&&!(Number(o.comp)>=0))return 'Nominal ganti rugi tidak valid';
   if(o.kind==='mtc'&&Number(o.comp)>0)return 'Ganti rugi tidak berlaku untuk Maintenance (aset tidak rusak/hilang)';return ''}});
 if(!r){syncKinds();return}
 if(r._nk){(appState.incidentKinds=appState.incidentKinds||[]).push(r._nk);r.kind=r._nk.id;syncKinds();try{await saveMasterSettings()}catch(e){console.error(e)}}
 const a=find(r.a),n=parseInt(r.qty),k=r.kind,st=KEFF[k]==='Lost'?'Lost':KEFF[k]==='Maintenance'?'Maintenance':'Broken',lab=KIND[k][1],who=r.who?' · '+r.who:'';
 let tgt;const mtcInfo=x=>{if(k==='mtc'){x.mtcDate=r.date||today();x.mtcNote=(r.who?r.who+' — ':'')+(r.note||'')}};
 if(n===q(a)){a.status=st;tgt=a;mtcInfo(a);hist(a,`${lab}: ${n} unit${who}. ${r.note||''}`)}
 else{let id,x=2;do{id=`${a.id}-R${x++}`}while(find(id));
  tgt={...a,id,qty:n,status:st,assigned:null,history:[],mtcDate:'',mtcNote:'',vendorId:'',mtcCost:0};a.qty=q(a)-n;
  mtcInfo(tgt);hist(a,`${n} unit dipisah (${lab}${who}) menjadi ${id}`);hist(tgt,`Dari ${a.id}: ${lab}, ${n} unit${who}. ${r.note||''}`);AM.assets.push(tgt)}
 if(k!=='mtc')AM.incidents.push({id:'INC-'+Date.now().toString(36).toUpperCase()+Math.random().toString(36).slice(2,4).toUpperCase(),assetId:a.id,newAssetId:tgt.id,name:a.name,category:a.category,branch:a.branch,division:a.division||'',qty:n,kind:k,who:r.who,date:r.date||today(),note:r.note,unit:a.price||0,loss:k==='mtc'?0:(a.price||0)*n,comp:k==='mtc'?0:(Number(r.comp)||0),by:(user()||{}).name||'-',ts:Date.now(),found:''});
 await save();
 if(k==='mtc'){switchTab('amtc');return Swal.fire({title:'Masuk ke menu Maintenance',text:`${n} unit “${a.name}” berstatus Maintenance. Jadwalkan vendor/servisnya dari menu ini.`,icon:'success',...WN})}
 Swal.fire({title:'Laporan tersimpan',text:`${n} unit “${a.name}” dicatat: ${lab}. Sisa unit Baik di baris asal: ${q(a)===n&&tgt===a?0:q(a)}.`,icon:'success',...WN})};
/* ---- tampilan halaman Aset Rusak & Hilang (gaya di css/sales.css, kelas sl-* / inc-*) ---- */
const INC_C={amber:'#f59e0b',orange:'#f97316',violet:'#8b5cf6',rose:'#f43f5e',sky:'#0ea5e9',slate:'#94a3b8',emerald:'#10b981'},INC_PAGE=15;
const INC_RES={buy:'Dibelikan yang baru',emp:'Diganti oleh karyawan',found:'Ditemukan kembali',mtc:'Diservis'};
const incFd=d=>{const M=['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];return d&&/^\d{4}-\d{2}-\d{2}/.test(d)?`${+d.slice(8,10)} ${M[+d.slice(5,7)-1]} ${d.slice(0,4)}`:(d||'-')};
const incBadge=k=>{const[c,l]=KIND[k]||['slate',k];return `<span class="inc-badge" style="--c:${INC_C[c]||INC_C.slate}">${esc(l)}</span>`};
/* status tindak lanjut sebuah laporan: 'open' (belum ditangani) | 'mtc' (sedang diservis) | 'done' (unit sudah kembali ke registry) */
const incState=i=>(i.res&&i.res.done)||i.found?'done':(i.res&&i.res.type==='mtc'?'mtc':'open');
function incData(){const all=canAll(),mb=myBranches(),f=AM.incF||'all',st=AM.incS||'',br=AM.incB||'',qq=(AM.incQs||'').trim().toLowerCase();
 const base=AM.incidents.filter(i=>i.kind!=='mtc'&&(all||mb.includes(i.branch))),brs=[...new Set(base.map(i=>i.branch).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'id'));
 const L=base.filter(i=>!br||i.branch===br).sort((a,b)=>(b.ts||0)-(a.ts||0));
 const V=L.filter(i=>(f==='all'||i.kind===f)&&(!st||incState(i)===st)&&(!qq||[i.name,i.id,i.branch,i.division,i.who,i.note,i.by,(KIND[i.kind]||[])[1]].some(x=>String(x||'').toLowerCase().includes(qq))));
 return{L,V,f,brs}}
function incStatus(i){const s=incState(i),r=i.res||{};
 if(s==='done'){const t=r.type||'found',d=r.doneDate||r.date||i.found;return `<span class="inc-badge" style="--c:#10b981">Selesai</span><small>${esc(INC_RES[t]||'Ditemukan kembali')} · ${esc(incFd(d))}</small>`}
 if(s==='mtc'){const v=r.vendorId&&(AM.vendors.find(x=>x.id===r.vendorId)||{}).name;return `<span class="inc-badge" style="--c:${INC_C.sky}">Dalam maintenance</span><small>${v?esc(v)+' · ':''}${esc(incFd(r.date))}</small>`}
 return `<span class="inc-badge" style="--c:${INC_C.amber}">Belum ditangani</span>`}
function incTable(){const box=$('incTbl');if(!box)return;const ga=isGA(),{V}=incData(),pages=Math.max(1,Math.ceil(V.length/INC_PAGE));
 AM.incP=Math.min(Math.max(1,AM.incP||1),pages);const p=AM.incP,from=(p-1)*INC_PAGE,S=V.slice(from,from+INC_PAGE);
 if(!V.length){box.innerHTML=`<div class="inc-none"><i class="fa-solid fa-box-open"></i><span>${AM.incQs||AM.incS?'Tidak ada laporan yang cocok dengan filter/pencarian.':'Belum ada laporan aset rusak atau hilang.'}</span></div>`;return}
 const rows=S.map(i=>{const c=INC_C[(KIND[i.kind]||['slate'])[0]]||INC_C.slate,done=incState(i)==='done';
  return `<tr><td>${esc(incFd(i.date))}<small>${esc(i.id)}</small></td>
  <td><div class="inc-name"><span class="inc-av" style="--c:${c}"><i class="fa-solid fa-box-open"></i></span><div class="sl-strong">${esc(i.name)}<small><i class="fa-solid fa-store" style="margin-right:.3rem"></i>${esc(i.branch)||'-'}${i.division?' · '+esc(i.division):''}</small></div></div></td>
  <td>${incBadge(i.kind)}</td>
  <td style="text-align:center"><span class="inc-qty sl-num">${i.qty}</span></td>
  <td>${i.who?esc(i.who):'<span class="inc-zero">—</span>'}</td>
  ${ga?`<td class="sl-num">${i.loss?`<span class="sl-strong sl-dn">${rp(i.loss)}</span>`:`<span class="inc-zero">${rp(0)}</span>`}${i.comp?`<small class="sl-up">Ganti rugi ${rp(i.comp)}</small>`:''}</td>`:''}
  <td><div class="inc-note">${esc(i.note)||'<span class="inc-zero">—</span>'}</div><small>Pelapor: ${esc(i.by)}</small></td>
  <td>${incStatus(i)}</td>
  ${ga?`<td><div class="inc-acts">${done?'<span class="inc-act inc-done" title="Sudah selesai — unit kembali ke registry"><i class="fa-solid fa-circle-check"></i></span>':`<button type="button" class="inc-act inc-edit" onclick="AM.incEdit('${i.id}')" title="Tindak lanjut / edit" aria-label="Tindak lanjut ${esc(i.id)}"><i class="fa-solid fa-pen-to-square"></i></button>`}<button type="button" class="inc-act" onclick="AM.incDel('${i.id}')" title="Hapus catatan (aset tidak berubah)" aria-label="Hapus catatan ${esc(i.id)}"><i class="fa-solid fa-trash"></i></button></div></td>`:''}</tr>`}).join('');
 const W=ga?[10,17,12,5,9,12,12,13,10]:[12,22,15,7,14,17,13];
 const nums=[];for(let n=Math.max(1,p-2);n<=Math.min(pages,Math.max(p+2,5));n++)nums.push(n);
 const pager=pages>1?`<div class="sl-pager"><button type="button" class="sl-pg" onclick="AM.incPage(${p-1})" ${p<=1?'disabled':''} aria-label="Halaman sebelumnya"><i class="fa-solid fa-chevron-left"></i></button>${nums.map(n=>`<button type="button" class="sl-pg ${n===p?'on':''}" onclick="AM.incPage(${n})">${n}</button>`).join('')}<button type="button" class="sl-pg" onclick="AM.incPage(${p+1})" ${p>=pages?'disabled':''} aria-label="Halaman berikutnya"><i class="fa-solid fa-chevron-right"></i></button></div>`:'';
 box.innerHTML=`<div class="sl-scroll"><table class="sl-table inc-table"><colgroup>${W.map(w=>`<col style="width:${w}%">`).join('')}</colgroup><thead><tr><th>Tanggal</th><th>Aset</th><th>Klasifikasi</th><th style="text-align:center">Qty</th><th>Karyawan Terkait</th>${ga?'<th>Nilai Kerugian</th>':''}<th>Catatan</th><th>Status</th>${ga?'<th style="text-align:center">Aksi</th>':''}</tr></thead><tbody>${rows}</tbody></table></div>
 <div class="sl-tfoot"><span>Menampilkan ${from+1}–${from+S.length} dari ${V.length} laporan</span>${pager}</div>`}
function incView(){syncKinds();const ga=isGA(),{L,f,brs}=incData();
 if(AM.incB&&!brs.includes(AM.incB))AM.incB='';
 const sq2=k=>L.filter(i=>i.kind===k).reduce((n,i)=>n+i.qty,0),loss=L.reduce((n,i)=>n+(i.loss||0),0),comp=L.reduce((n,i)=>n+(i.comp||0),0),units=L.reduce((n,i)=>n+i.qty,0);
 const ik=(lbl,val,ic,c,foot,pct)=>`<div class="sl-card inc-kpi" style="--ac:${INC_C[c]}"><div class="inc-kpi-top"><span class="inc-ico"><i class="fa-solid ${ic}"></i></span><span class="sl-kpi-lbl">${lbl}</span></div><div class="sl-kpi-val sl-num">${val}</div>${pct!=null?`<div class="inc-bar"><i style="width:${pct}%"></i></div>`:''}<div class="sl-kpi-note">${foot}</div></div>`;
 const share=n=>units?Math.round(n/units*100):0;
 /* kartu dibuat dari daftar klasifikasi yang SAMA dengan chip/daftar (termasuk klasifikasi buatan GA), jadi angkanya selalu sinkron */
 const kinds=Object.keys(KIND).filter(k=>k!=='mtc'&&(!isHid(k)||AM.incidents.some(i=>i.kind===k)));
 const kIco=k=>k==='dmg_emp'?'fa-user-xmark':k==='lost'||KEFF[k]==='Lost'?'fa-magnifying-glass':'fa-wrench';
 const uk=k=>{const n=sq2(k),c=L.filter(i=>i.kind===k).length;return ik(KIND[k][1],c+' laporan',kIco(k),KIND[k][0],`${n} unit · ${share(n)}% dari semua unit`,share(n))};
 const kpis=kinds.map(uk).join('')
  +(ga?ik('Total Kerugian',rp(loss),'fa-money-bill-trend-up','rose',`dari ${units} unit dilaporkan`)+ik('Ganti Rugi Dibebankan',rp(comp),'fa-hand-holding-dollar','emerald',loss?`${Math.round(comp/loss*100)}% dari total kerugian`:'Belum ada kerugian'):'');
 const chip=(k,l,n,c)=>`<button type="button" onclick="AM.incTab('${k}')" class="inc-chip ${f===k?'on':''}"${c?` style="--c:${c}"`:''}>${c?'<i></i>':''}${esc(l)}<b>${n}</b></button>`;
 const chips=chip('all','Semua',L.length)+kinds.map(k=>chip(k,KIND[k][1],L.filter(i=>i.kind===k).length,INC_C[KIND[k][0]]||INC_C.slate)).join('');
 const stSel=`<label class="sl-field"><span>Status</span><select class="sl-sel" onchange="AM.incStat(this.value)">${[['','Semua'],['open','Belum ditangani ('+L.filter(i=>incState(i)==='open').length+')'],['mtc','Dalam maintenance ('+L.filter(i=>incState(i)==='mtc').length+')'],['done','Selesai ('+L.filter(i=>incState(i)==='done').length+')']].map(([v,l])=>`<option value="${v}"${(AM.incS||'')===v?' selected':''}>${l}</option>`).join('')}</select></label>`;
 const brSel=brs.length>1?`<label class="sl-field"><span>Cabang</span><select class="sl-sel" onchange="AM.incBranch(this.value)"><option value="">Semua cabang</option>${brs.map(b=>`<option value="${esc(b)}"${AM.incB===b?' selected':''}>${esc(b)}</option>`).join('')}</select></label>`:'';
 $('view-ainc').innerHTML=`<div class="sl"><div class="inc-kpis">${kpis}</div>
  <div class="inc-toolbar"><div class="inc-chips">${chips}</div><div class="inc-tools">${brSel}${stSel}<input type="search" class="sl-search" placeholder="Cari aset, cabang, karyawan…" value="${esc(AM.incQs||'')}" oninput="AM.incSearch(this.value)" aria-label="Cari laporan"><button type="button" class="sl-btn sl-pri" onclick="AM.report()"><i class="fa-solid fa-flag"></i>Lapor Rusak / Hilang</button></div></div>
  <div class="sl-card"><div id="incTbl"></div></div></div>`;
 incTable()}

/* ---- tindak lanjut laporan: unit kembali ke registry ----
   Laporan menunjuk ke unit di registry: i.assetId = baris asal, i.newAssetId = baris unit yang rusak/hilang
   (sama dengan baris asal bila seluruh unit terdampak, atau baris pecahan "-R2" bila hanya sebagian).
   incReturn() mengembalikan unit itu: digabung lagi ke baris asal dan berstatus Baik. Mengembalikan {msg} atau {err}. */
function incReturn(i,type){const tg=find(i.newAssetId||i.assetId),src=find(i.assetId),n=i.qty,rep=type==='buy'||type==='emp';
 const lbl={buy:'dibelikan yang baru',emp:'diganti oleh karyawan',found:'ditemukan kembali',mtc:'selesai diservis'}[type]||type,clr=a=>{a.vendorId='';a.mtcDate='';a.mtcNote=''};
 if(!tg){if(!rep||!src)return{err:'Data unit di Registry Aset tidak ditemukan (mungkin sudah dihapus).'};
  src.qty=q(src)+n;hist(src,`+${n} unit kembali ke registry (${lbl}), dari laporan ${i.id}`);return{msg:`${n} unit ditambahkan kembali ke “${src.name}” (kini ${q(src)} unit).`}}
 if(tg.status==='Disposed'){if(!rep||!src)return{err:'Unit ini sudah dimusnahkan. Batalkan pemusnahan di Registry Aset dulu, atau pilih “Dibelikan yang baru” / “Diganti oleh karyawan”.'};
  src.qty=q(src)+n;hist(src,`+${n} unit kembali ke registry (${lbl}), dari laporan ${i.id}. Unit lama ${tg.id} sudah dimusnahkan`);return{msg:`${n} unit pengganti ditambahkan ke “${src.name}” (kini ${q(src)} unit).`}}
 if(!src||tg.id===src.id){tg.status='Good';clr(tg);hist(tg,`Kembali berstatus Baik (${lbl}), dari laporan ${i.id}`);return{msg:`“${tg.name}” kembali berstatus Baik di registry.`}}
 const loaned=AM.loans.some(l=>l.assetId===tg.id&&!l.returnedAt);
 if(src.status==='Good'&&!loaned){const m=q(tg);src.qty=q(src)+m;src.mtcCost=(src.mtcCost||0)+(tg.mtcCost||0);hist(src,`+${m} unit kembali dari ${tg.id} (${lbl}), laporan ${i.id}`);AM.assets=AM.assets.filter(x=>x.id!==tg.id);
  return{msg:`${m} unit kembali ke baris asal ${src.id} (kini ${q(src)} unit, berstatus Baik).`}}
 tg.status='Good';clr(tg);hist(tg,`Kembali berstatus Baik (${lbl}), dari laporan ${i.id}`);
 return{msg:`${tg.id} kembali berstatus Baik sebagai baris tersendiri, karena baris asal ${src.id} sedang berstatus ${(ST[src.status]||[0,src.status])[1]}.`}}
/* Catatan: nominal rupiah tidak disimpan di i.res (dokumen umum). Ganti rugi masuk i.comp, biaya servis masuk mtcCost aset — keduanya sudah di brankas nilai. */
/* servis selesai (dari menu Maintenance atau dari sini): unit kembali ke registry dan laporan ditandai selesai */
AM.incAfterFin=function(a,cost,note){const i=AM.incidents.find(x=>x.newAssetId===a.id&&x.res&&x.res.type==='mtc'&&!x.res.done);if(!i)return null;
 const r=incReturn(i,'mtc');if(r.err)return r;i.res=Object.assign({},i.res,{done:true,doneDate:today(),finNote:note||''});return r};
AM.incEdit=async function(id){if(!isGA())return deny();const i=AM.incidents.find(x=>x.id===id);if(!i)return;
 const W={background:'#22120a',color:'#fcf6f0',confirmButtonColor:'#f4a23a'};
 if(incState(i)==='done')return Swal.fire({title:'Laporan sudah selesai',text:'Unit sudah dikembalikan ke registry.',icon:'info',...W});
 const lost=KEFF[i.kind]==='Lost',inM=incState(i)==='mtc',n=i.qty;
 const opts=[...(inM?[['fin','Servis selesai — unit kembali ke registry']]:[]),...(lost?[['found','Ditemukan kembali']]:[['mtc',inM?'Ubah jadwal / vendor servis':'Dikirim ke maintenance / servis']]),['buy','Dibelikan yang baru'],['emp','Diganti oleh karyawan']];
 const r=await ask(`Tindak lanjut: ${i.name}`,[
  {k:'t',l:`Tindak lanjut untuk ${n} unit`,opts,v:opts[0][0]},
  {k:'date',l:'Tanggal',t:'date',v:today()},
  {k:'cost',l:'Nominal (Rp, opsional) — ganti rugi karyawan / biaya servis',t:'number',v:i.comp||0},
  {k:'who',l:'Karyawan yang mengganti (untuk “Diganti oleh karyawan”)',v:i.who||''},
  {k:'v',l:'Vendor servis (untuk Maintenance)',opts:[['','— Tanpa vendor —'],...vOpts()],v:(i.res&&i.res.vendorId)||''},
  {k:'note',l:'Catatan',v:''}],'Terapkan',{
  html:'<p class="text-left text-[11px] mt-3" style="color:#e1b782">Setelah selesai, unit kembali ke baris asalnya di Registry Aset dan berstatus Baik. Untuk Maintenance, unit kembali setelah servis dinyatakan selesai.</p>',
  check:o=>{if(o.t==='emp'&&!o.who)return 'Nama karyawan yang mengganti wajib diisi';if(o.cost!==''&&!(Number(o.cost)>=0))return 'Nominal tidak valid';return ''}});
 if(!r)return;const d=r.date||today(),cost=Number(r.cost)||0,by=(user()||{}).name||'-',T=r.t;let out;
 if(T==='mtc'){const tg=find(i.newAssetId||i.assetId);if(!tg||tg.status==='Disposed')return Swal.fire({title:'Unit tidak bisa diservis',text:'Data unit di registry tidak ditemukan atau sudah dimusnahkan.',icon:'error',...W});
  tg.status='Maintenance';tg.vendorId=r.v||'';tg.mtcDate=d;tg.mtcNote=r.note||'';hist(tg,`Dikirim ke maintenance dari laporan ${i.id}, jadwal ${d}${r.v?' (vendor '+((AM.vendors.find(v=>v.id===r.v)||{}).name||'-')+')':''}. ${r.note||''}`);
  i.res={type:'mtc',date:d,vendorId:r.v||'',note:r.note||'',by,ts:Date.now(),done:false};out={msg:`“${i.name}” masuk ke menu Maintenance. Setelah servis selesai, unit otomatis kembali ke registry.`}}
 else if(T==='fin'){const tg=find(i.newAssetId||i.assetId);if(tg)tg.mtcCost=(tg.mtcCost||0)+cost;out=incReturn(i,'mtc');if(!out.err)i.res=Object.assign({},i.res,{done:true,doneDate:d,finNote:r.note||''})}
 else{out=incReturn(i,T);if(!out.err){i.res={type:T,date:d,doneDate:d,who:T==='emp'?r.who:'',note:r.note||'',by,ts:Date.now(),done:true};
   if(T==='emp'&&cost>0)i.comp=cost;if(T==='found')i.found=d}}
 if(out.err)return Swal.fire({title:'Tidak bisa diproses',text:out.err,icon:'error',...W});
 await save();incView();Swal.fire({title:'Tindak lanjut tersimpan',text:out.msg,icon:'success',...W})};
/* kelola klasifikasi — tampil di tab Master Data & Akun (kartu "Klasifikasi rusak / hilang").
   Hapus klasifikasi bawaan / yang sudah dipakai laporan = disembunyikan dari pilihan (laporan lama tetap menampilkan namanya, bisa dipulihkan).
   Klasifikasi buatan GA yang belum pernah dipakai dihapus permanen. */
const kUsed=id=>AM.incidents.some(i=>i.kind===id),kCustom=id=>String(id).startsWith('ik_'),kOver=id=>(appState.incidentKinds||[]).find(x=>x.id===id&&KIND0[id]);
const kDup=(nm,self)=>Object.entries(KIND).some(([k,v])=>k!==self&&v[1].toLowerCase()===String(nm).toLowerCase());
const kSave=async()=>{syncKinds();await saveMasterSettings();if(typeof renderMasterDataView==='function')renderMasterDataView()};
AM.kindsRender=function(){const el=$('masterListIncKinds');if(!el)return;syncKinds();
 el.innerHTML=Object.keys(KIND).map(id=>{const h=isHid(id),bi=!kCustom(id),meta=(bi?'Bawaan'+(kOver(id)?` · nama asli: ${esc(KIND0[id][1])}`:''):'Tambahan')+(kUsed(id)?' · dipakai laporan':'')+(h?' · dihapus dari pilihan':'');
  const btns=h?`<button onclick="AM.kindAct('res','${id}')" class="text-emerald-400 hover:text-emerald-300 px-1 text-[11px] font-bold">Pulihkan</button>`
   :`<button onclick="AM.kindAct('ren','${id}')" title="Ubah nama" class="text-dobah-300 hover:text-white px-1"><i class="fa-solid fa-pen text-[11px]"></i></button>`+`<button onclick="AM.kindAct('del','${id}')" title="Hapus" class="text-rose-400 hover:text-rose-300 px-1 font-black">&times;</button>`;
  return `<div class="flex items-center justify-between bg-cocoa-900/60 p-3 rounded-xl border border-white/10 text-xs font-semibold text-dobah-100 ${h?'opacity-60':''}"><span>${esc(KIND[id][1])}<br><span class="text-[10px] font-normal opacity-60">${meta}</span></span><span class="flex items-center gap-1">${btns}</span></div>`}).join('')};
/* isi kartu Master Data tanpa bergantung pada app.js: bungkus renderMasterDataView + render sekali saat dimuat */
(function(){const w=window,o=w.renderMasterDataView;if(typeof o==='function'&&!o.__kinds){const n=function(){const r=o.apply(this,arguments);try{AM.kindsRender()}catch(e){console.error('kindsRender',e)}return r};n.__kinds=1;w.renderMasterDataView=n}
 const go=()=>{try{AM.kindsRender()}catch(e){}};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',go);else go();setTimeout(go,1500)})();
AM.kindAdd=async function(){if(!isGA())return deny();
 const n=await ask('Klasifikasi baru',[{k:'l',l:'Nama klasifikasi',req:1},{k:'e',l:'Dampak ke status aset',opts:[['Broken','Rusak (status aset menjadi Rusak)'],['Lost','Hilang (status aset menjadi Hilang)']]}],'Tambah',{check:o=>kDup(o.l)?'Klasifikasi dengan nama itu sudah ada':''});
 if(!n)return;(appState.incidentKinds=appState.incidentKinds||[]).push({id:'ik_'+Date.now().toString(36),label:n.l,effect:n.e==='Lost'?'Lost':'Broken'});await kSave()};
AM.kindAct=async function(act,id){if(!isGA())return deny();syncKinds();
 const x=(appState.incidentKinds||[]).find(z=>z.id===id);
 if(act==='res'){appState.hiddenKinds=(appState.hiddenKinds||[]).filter(k=>k!==id);return kSave()}
 if(act==='ren'&&KIND[id]){const n=await ask('Ubah nama klasifikasi',[{k:'l',l:'Nama',v:KIND[id][1],req:1}],'Simpan',{check:o=>kDup(o.l,id)?'Nama itu sudah dipakai':''});if(!n)return;
  const lst=appState.incidentKinds=appState.incidentKinds||[];
  if(KIND0[id]){const i=lst.findIndex(z=>z.id===id);if(n.l===KIND0[id][1]){if(i>=0)lst.splice(i,1)}else if(i>=0)lst[i].label=n.l;else lst.push({id,label:n.l,builtin:true})}
  else if(x)x.label=n.l;
  return kSave()}
 if(act==='del'){
  if(Object.keys(KIND).filter(k=>!isHid(k)&&k!==id).length<1)return Swal.fire({title:'Tidak bisa dihapus',text:'Minimal harus ada satu klasifikasi yang tersisa.',icon:'info',background:'#22120a',color:'#fcf6f0'});
  const perm=kCustom(id)&&x&&!kUsed(id);
  if(!(await confirmBox('Hapus klasifikasi?',perm?`“${KIND[id][1]}” akan dihapus permanen (belum pernah dipakai laporan).`:`“${KIND[id][1]}” dihapus dari pilihan. Laporan lama tetap tampil dan bisa dipulihkan.`)))return;
  if(perm)appState.incidentKinds=appState.incidentKinds.filter(z=>z.id!==id);else{appState.hiddenKinds=appState.hiddenKinds||[];if(!appState.hiddenKinds.includes(id))appState.hiddenKinds.push(id)}
  await kSave()}};
AM.incTab=function(k){AM.incF=k;AM.incP=1;incView()};
AM.incPage=function(n){AM.incP=n;incTable()};
AM.incStat=function(v){AM.incS=v;AM.incP=1;incTable()};
AM.incBranch=function(v){AM.incB=v;AM.incP=1;incView()}; // KPI & tab ikut berubah, jadi render ulang penuh
AM.incSearch=function(v){clearTimeout(AM._incT);AM._incT=setTimeout(()=>{AM.incQs=v;AM.incP=1;incTable()},150)};
AM.incDel=async function(id){if(!isGA())return deny();if(!(await confirmBox('Hapus catatan?','Hanya catatan laporan yang dihapus, status unit aset tidak berubah.')))return;AM.incidents=AM.incidents.filter(i=>i.id!==id);save()};

function divBlock(){const L=mine().filter(a=>!dead(a)),g={};L.forEach(a=>{const k=a.division||'(Belum dialokasikan)';const x=g[k]=g[k]||{u:0,v:0,b:0};x.u+=q(a);x.v+=tot(a);x.b+=dep(a).book});
 AM._dk=Object.keys(g).sort((a,b)=>g[b].u-g[a].u);
 const rows=AM._dk.map((k,i)=>`<tr class="hover:bg-white/[0.02]"><td class="p-4 font-bold text-white">${esc(k)}</td><td class="p-4 font-mono">${g[k].u}</td>${isGA()?`<td class="p-4 font-mono">${rp(g[k].v)}</td><td class="p-4 font-mono text-emerald-300">${rp(g[k].b)}</td>`:''}<td class="p-4">${btn(`AM.goDiv(${i})`,'fa-list','Lihat aset divisi ini')}</td></tr>`).join('');
 return `<h3 class="text-sm font-bold text-white mt-2"><i class="fa-solid fa-sitemap text-dobah-400 mr-2"></i>Alokasi per Divisi</h3>`+tbl(th('Divisi','Unit',...(isGA()?['Nilai Perolehan','Nilai Buku']:[]),'Aksi'),rows,'Belum ada aset.')}
function mapAll(){map();$('view-amap').insertAdjacentHTML('beforeend',divBlock())}
AM.goDiv=function(i){const k=AM._dk[i];AM.f.div=k==='(Belum dialokasikan)'?'__NONE':k;AM.f.page=1;switchTab('areg')};
const R={adash:dash,areg:reg,amap:mapAll,amtc:mtc,ainc:incView,adep:depr,aasg:loanView,amkt:mkt,aven:ven,acon:()=>con()}; // con() ada di 07-contacts.js (dimuat setelah file ini), jadi dipanggil lewat pembungkus
function renderActive(){const t=appState.activeTab;if(R[t])R[t]()}
