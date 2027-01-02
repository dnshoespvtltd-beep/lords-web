'use strict';
// Lords Foot Wear billing. Screens are drawn from S (what is on screen) and the live Firebase data (P, bills, days).
{
const CATS = window.CATS, DB = window.DNB, db = () => DB.db;
const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
const rs = n => '₹' + (n = Math.round(n * 100) / 100).toLocaleString('en-IN', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const r2 = n => Math.round(n * 100) / 100;

// ---- India date, whatever the computer's time zone is
const ist = (t = Date.now()) => new Date(t + 19800000);
const dayNo = d => d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
const today = () => dayNo(ist());
const tick = () => new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fyKey = () => { const d = ist(), y = d.getUTCFullYear() - (d.getUTCMonth() < 3); return (y % 100) * 100 + (y + 1) % 100; };
const fyTxt = k => String(k).padStart(4, '0').replace(/(..)(..)/, '$1-$2');
const billNo = (k, n) => `LRD/${fyTxt(k)}/${String(n).padStart(5, '0')}`;
const billId = (k, n) => `${9999 - k}-${999999 - n}`; // newest first, without a paid index
const mName = m => new Date(Date.UTC(Math.floor(m / 100), m % 100 - 1, 1)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dName = d => new Date(Date.UTC(Math.floor(d / 10000), Math.floor(d / 100) % 100 - 1, d % 100)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', weekday: 'short', timeZone: 'UTC' });

// ---- screen state
let role = null, myName = '', P = new Map(), SKU = [], BY = new Map(), DAY = null, BILLS = [], RETS = [], CNT = {}, HIST = {}, STAFF = [], MOVES = null, ready = { products: 0, bills: 0 }, stops = [], subDay = 0;
let S = {}, busy = false, dirty = false;
const fresh = () => ({ tab: '', cart: [], cid: '', pay: '', mob: '', cname: '', q: '', show: null, rq: '', ri: null, rb: null, found: null, pop: 0, pf: null, pq: '', ed: null, labs: [], f: { b: '', d: '', c: '', s: '', size: '', q: '' }, vb: null, can: null, med: null, mo: 0, dy: 0, dyb: null });
S = fresh();
const TABS = { bill: 'New bill', ret: 'Return / exchange', prod: 'Products', stock: 'Stock', sales: 'Daily sales', mast: 'Master list', month: 'Monthly sales', gstr: 'GST report', moves: 'Stock changes', des: 'Label and bill design', team: 'Settings' };
const see = () => role == 'owner' ? ['month', 'sales', 'gstr', 'ret', 'prod', 'stock', 'moves', 'mast', 'des', 'team'] : ['bill', 'ret', 'prod', 'stock', 'sales', 'mast'];
let tm; const say = (t, ms = 5000) => { const m = $('msg'); m.textContent = t; m.style.display = 'block'; clearTimeout(tm); tm = setTimeout(() => m.style.display = 'none', ms); };
const why = e => { const c = e?.code || '', t = e?.message || String(e); return e?.own ? t : /invalid-credential|wrong-password|user-not-found|invalid-email/.test(c) ? 'The login ID or password is wrong.' : /too-many/.test(c) ? 'Too many tries. Wait some minutes and try again.' : /weak-password/.test(c) ? 'The password needs at least 6 letters or numbers.' : /email-already/.test(c) ? 'This login ID is already used. Choose another.' : /permission-denied/.test(c) ? 'Not allowed. If this is wrong, check that the date and time of this computer are correct.' : /unavailable|network|offline|deadline/i.test(c + t) || /No internet/.test(t) ? 'No internet. Check it and try again.' : /resource-exhausted/.test(c) ? 'The free limit of today is finished. Tell the owner.' : 'It did not work: ' + t; };
const stop = t => { const e = Error(t); e.own = 1; throw e; };
// One save at a time, so a double tap never saves twice.
async function run(fn, wait) { if (busy) return; busy = true; document.body.classList.add('busy'); if (wait) say(wait, 60000); try { await fn(); } catch (e) { console.warn(e); say(why(e), 8000); } finally { busy = false; document.body.classList.remove('busy'); if (dirty) refresh(); } }

// ---- items, prices, GST
const ean = n => { const d = '2' + String(n).padStart(11, '0'); let s = 0; [...d].forEach((x, i) => s += x * (i % 2 ? 3 : 1)); return d + (10 - s % 10) % 10; };
const SUB = {}; for (const d in CATS) for (const c in CATS[d]) CATS[d][c].forEach(s => SUB[s] ??= [d, c]);
const catOf = sub => SUB[sub] || ['', ''];
const nm = k => ((k.brand || '') + ' ' + k.a).trim();
const sku = id => BY.get(id);
const sizeNo = s => (s.startsWith('Kids') ? 1000 : 0) + (parseFloat(s.replace(/[^\d.]/g, '')) || 0);
function index() {
  SKU = []; BY = new Map();
  for (const [pid, p] of P) Object.entries(p.z || {}).sort((a, b) => sizeNo(a[1].s) - sizeNo(b[1].s)).forEach(([z, v]) => { const k = { id: v.b, pid, z, brand: p.brand, a: p.a, col: p.col, sub: p.sub, grp: p.grp, mrp: p.mrp, price: p.price, size: v.s, q: v.q || 0, nw: p.nw || '' }; SKU.push(k); BY.set(k.id, k); });
}
// A changed price makes a new barcode; the old one points to it.
const cur = id => { let k = sku(id), n = 0; while (k?.nw && n++ < 50) { const p = P.get(k.nw), v = p?.z?.[k.z]; if (!v) break; k = sku(v.b); } return k; };
const GST0 = {}; for (const d in CATS) for (const c in CATS[d]) GST0[c] = d == 'Footwear' ? { h: '64', r: 'auto' } : d == 'Bags' || /Wallets|Belts/.test(c) ? { h: '42', r: '18' } : c == 'Socks' ? { h: '61', r: '5' } : c == 'Shoe Care' ? { h: '34', r: '18' } : { h: '', r: '18' };
let GST = structuredClone(GST0);
// "auto" is the footwear rule: 5% while the price without GST is up to 2,500, else 18%.
const rate = k => { const r = GST[catOf(k.sub)[1]]?.r || '18'; return r == 'auto' ? (k.price <= 2625 ? 5 : 18) : +r; };
const line = (k, q) => ({ b: k.id, p: k.pid, z: k.z, brand: k.brand || '', a: k.a, col: k.col, size: k.size, sub: k.sub, mrp: k.mrp, price: k.price, r: rate(k), h: GST[catOf(k.sub)[1]]?.h || '', q, back: 0 });
// The manager can type any price for one pair, but not above MRP: selling above MRP is against the law. np = what is typed. lp = the label price, only on a bargained line.
const cartLines = () => S.cart.map(l => {
  const k = cur(l.id); if (!k) return; const t = (l.np || '').trim(), n = int(t);
  if (!t || n == k.price) return line(k, l.q);
  if (!(n > 0 && n <= k.mrp)) return { ...line(k, l.q), no: n > k.mrp ? `Cannot be more than MRP ${rs(k.mrp)}` : 'Type a price, or leave the box empty' };
  return { ...line({ ...k, price: n }, l.q), lp: k.price };
}).filter(Boolean);
const bargain = L => L.reduce((a, l) => a + (l.lp ? Math.max(0, l.lp - l.price) * l.q : 0), 0);
const sum = L => { let t = 0, q = 0, g = {}; L.forEach(l => { const a = l.price * l.q; t += a; q += l.q; (g[l.r] ??= [0, 0]); g[l.r][0] += a * 100 / (100 + l.r); g[l.r][1] += a - a * 100 / (100 + l.r); }); return { t, q, g }; };
const gstTxt = L => Object.entries(sum(L).g).map(([r, [b, g]]) => `GST ${r}%: value ${rs(b)}, CGST ${rs(g / 2)}, SGST ${rs(g / 2)}`).join('<br>');
// What a set of lines adds to the day's totals. s = 1 to add, -1 to take away.
function dayPart(L, s) {
  const I = db().inc, c = {}, g = {};
  L.forEach(l => { const a = l.price * l.q, v = r2(a * 100 / (100 + l.r)), cat = catOf(l.sub)[1] || 'Other', key = l.r + '|' + (l.h || '-'); c[cat] = (c[cat] || 0) + a; const x = g[key] ??= { v: 0, t: 0, q: 0 }; x.v += v; x.t += a - v; x.q += l.q; });
  return { cat: Object.fromEntries(Object.entries(c).map(([k, v]) => [k, I(s * v)])), g: Object.fromEntries(Object.entries(g).map(([k, x]) => [k, { v: I(s * r2(x.v)), t: I(s * r2(x.t)), q: I(s * x.q) }])) };
}
const D0 = { n: 0, can: 0, Cash: 0, UPI: 0, Card: 0, ret: {}, cat: {}, g: {} };
const tot = d => (d.Cash || 0) + (d.UPI || 0) + (d.Card || 0) - (d.ret?.m || 0);
const cash = d => (d.Cash || 0) - (d.ret?.m || 0);

// ---- label and bill
function code(v){ // EAN-13 bars, first digit is always 2
 const L=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'],inv=s=>[...s].map(x=>1-x).join(''),rev=s=>[...s].reverse().join('');
 let b='101';[...'LLGGLG'].forEach((p,i)=>{const l=L[v[i+1]];b+=p=='L'?l:rev(inv(l))});b+='01010';for(let i=7;i<13;i++)b+=inv(L[v[i]]);b+='101';
 return`<svg viewBox="-9 0 113 40" preserveAspectRatio="none" role="img" aria-label="Barcode ${v}">${[...b.matchAll(/1+/g)].map(m=>`<rect x="${m.index}" width="${m[0].length}" height="40"/>`).join('')}</svg>`}
const LD0={d:'4',w:50,h:25,shop:'LORDS FOOT WEAR',s_shop:0,s_brand:1,s_art:1,s_col:1,s_cat:0,s_num:1,s_mrp:1,s_save:0,s_tax:0,fs:'M',fp:'M'},BD0={w:'80',name:'LORDS FOOT WEAR',addr:'Opp. SBI Main Branch, Manvi - 584123',gst:'29DVUPS5829B1ZU',tag:'Since 1984',tel:'8296299668',top:'',foot:'Thank you. Visit again.',terms:'1) Goods once sold will not be taken back but exchanged.\n2) Subject to Manvi jurisdiction.',fn:'L',s_mrp:1,s_save:1,s_cust:1,s_hsn:0,s_gst:1,s_cnt:1,s_pay:1,s_tm:1,pg:'1',len:'s',upi:'',s_qr:1};
let DS = { l: { ...LD0, n: '1', gap: 2, mx: -1, my: 2.5 }, b: { ...BD0 } };
const label=(k,mm=5)=>{const d=DS.l,fz={S:2.6,M:3.6,L:5},z=(x,n,b=1)=>`<span style="font-size:calc(var(--u)*${n});font-weight:${b?700:500}">${x}</span>`,shop=d.s_shop?`<div class="c">${z(esc(d.shop),2.5)}</div>`:'',nmx=[d.s_brand?esc(k.brand||''):'',d.s_art?esc(k.a):''].filter(Boolean).join(' '),
 name=nmx||d.s_col?`<div class="e">${z(nmx,2.9)}${d.s_col?z(esc(k.col),2.5,0):''}</div>`:'',cat=d.s_cat?`<div>${z(esc(k.sub),2.1,0)}</div>`:'',mod=Math.max(.25,Math.floor((d.w-5.5)/113*8)/8),bar=`<div class="bx">${d.d=='2'?code(k.id):code(k.id).replace('<svg ',`<svg style="width:calc(var(--u)*${mod*113});align-self:center" `)}${d.s_num?z(k.id,d.d=='4'?1.95:2.1,0):''}</div>`,
 price=`${d.s_mrp&&k.mrp>k.price?z('MRP '+rs(k.mrp)+' ',2.2,0):''}${z(rs(k.price),fz[d.fp])}`,ex=(d.s_save&&k.mrp>k.price)||d.s_tax?`<div class="e">${d.s_save&&k.mrp>k.price?z('You save '+rs(k.mrp-k.price),2.1,0):''}${d.s_tax?z('Incl. of all taxes',1.9,0):''}</div>`:'',size=z(esc(k.size),fz[d.fs]*(d.d=='4'?.95:1.15));
 const fit=Math.max(.6,Math.min(1,20/(nmx.length+(d.s_col?k.col.length*.85+1:0)))),off=k.mrp>k.price,q=k.mrp>9999?.8:1,sale=`<div class="e" style="align-items:center;white-space:nowrap;line-height:1"><span>${z(rs(k.price),{S:4.2,M:5,L:5.6}[d.fp]*q)}${off?` <s style="font-size:calc(var(--u)*${3*q});font-weight:600">${rs(k.mrp)}</s>`:''}</span><span style="font-size:calc(var(--u)*1.95);font-weight:600;text-align:right">(Inclusive of<br>all taxes)</span></div>${off?`<div class="sv">Save ${rs(k.mrp-k.price)} (${Math.floor((k.mrp-k.price)*100/k.mrp)}% off)</div>`:''}`;
 const body=d.d=='4'?shop+`<div class="e" style="line-height:1;white-space:nowrap"><span style="overflow:hidden">${z(nmx,2.9*fit)} ${d.s_col?z(esc(k.col),2.4*fit,0):''}</span><span style="white-space:nowrap">${z('Size ',2.2,0)}${size}</span></div>`+cat+bar+sale:d.d=='1'?shop+name+cat+bar+`<div class="e"><span>${z('Size ',2.2,0)}${size}</span><span>${price}</span></div>`+ex:d.d=='2'?shop+name+cat+`<div class="mid"><div class="big">${z('SIZE',1.8,0)}${z(esc(k.size),fz[d.fs]*1.6)}</div>${bar}</div><div class="e" style="justify-content:flex-end">${price}</div>`+ex:bar+name+cat+`<div class="e"><span>${z('Size ',2.2,0)}${size}</span><span>${price}</span></div>`+ex+shop;
 return`<div class="lb" style="--w:${d.w};--h:${d.h};--c:${mm}px;--mv:${+d.mx||0};--md:${+d.my||0}">${body}</div>`};
const slip = (b, dup) => DS.b.len == 'n' ? longSlip(b, dup) : shortSlip(b, dup);
// The short bill: the same details side by side, to save paper.
function shortSlip(b, dup) {
  const d = DS.b, T = sum(b.L), sv = b.L.reduce((a, l) => a + (l.mrp - l.price) * l.q, 0), ln = '<div class="ln"></div>', two = (x, y) => `<div class="row sp"><span>${x}</span><span>${y}</span></div>`, small = d.w == '58';
  const qrOn = d.s_qr && b.pay != 'Card' && !b.can && T.t > 0 && upiOk(d.upi), terms = d.terms ? `<div class="tc">${esc(d.terms)}</div>` : '';
  return `<div class="slip sh" style="max-width:${small ? 235 : 330}px"><p style="font-weight:700;font-size:${{ S: 16, M: 20, L: 25 }[d.fn]}px;line-height:1.1">${esc(d.name)}</p><p>${[d.tag && `<b>${esc(d.tag)}</b>`, d.tel && 'Ph: ' + esc(d.tel)].filter(Boolean).join(small ? '<br>' : ', ')}</p><p style="white-space:pre-line">${esc(d.addr)}\nGSTIN: ${esc(d.gst)}</p>${d.top ? `<p style="white-space:pre-line">${esc(d.top)}</p>` : ''}${ln}
 ${two(`Bill no: <b>${esc(b.no)}</b>`, `<b>TAX INVOICE</b>${dup ? ' (copy)' : ''}`)}${b.can ? '<p><b>CANCELLED</b></p>' : ''}${two(esc(b.at), d.s_pay ? `Paid by ${esc(b.pay)}` : '')}${d.s_cust && (b.cn || b.mob) ? `<div>Customer: ${esc(((b.cn || '') + ' ' + (b.mob || '')).trim())}</div>` : ''}
 <table><tr><th>Item</th><th class="n">Qty</th><th class="n">Amount</th></tr>${b.L.map(l => `<tr><td>${esc(nm(l))} ${esc(l.col)}, <span style="white-space:nowrap">size ${esc(l.size)}</span><br>${d.s_mrp && l.mrp > l.price ? `<span style="white-space:nowrap">MRP ${rs(l.mrp)},</span> ` : ''}<span style="white-space:nowrap">Rate ${rs(l.price)}</span>${d.s_hsn && l.h ? `<span style="white-space:nowrap">, HSN ${esc(l.h)}</span>` : ''}</td><td class="n">${l.q}</td><td class="n">${rs(l.price * l.q)}</td></tr>`).join('')}</table>${ln}
 ${d.s_tm || d.s_cnt ? two(d.s_cnt ? `Total items: ${T.q}` : '', d.s_tm ? `Total MRP ${rs(T.t + sv)}` : '') : ''}<div class="row sp" style="font-size:18px;line-height:1.2"><b>TOTAL</b><b>${rs(T.t)}</b></div>${d.s_save && sv > 0 ? `<p><b>You saved ${rs(sv)}</b></p>` : ''}${ln}
 ${d.s_gst ? `<table class="gt"><tr><th>GST</th><th class="n">Value</th><th class="n">CGST</th><th class="n">SGST</th></tr>${Object.entries(T.g).map(([x, [v, g]]) => `<tr><td>${x}%</td><td class="n">${v.toFixed(2)}</td><td class="n">${(g / 2).toFixed(2)}</td><td class="n">${(g / 2).toFixed(2)}</td></tr>`).join('')}</table>` : `<div>GST included: ${rs(Object.values(T.g).reduce((a, x) => a + x[1], 0))}</div>`}
 ${qrOn ? `${ln}<div class="qt${small ? ' one' : ''}"><div class="qr">${qrSvg(upiLink(T.t, 'Bill ' + b.no.split('/').pop()), 0, 2)}</div><div><b>Scan to pay ${rs(T.t)}</b><div class="tc" style="overflow-wrap:anywhere">${esc(d.upi.trim())}</div>${terms && '<div class="tc" style="margin-top:4px"><b>Terms</b></div>' + terms}</div></div>` : terms && ln + terms}${d.foot ? `${ln}<p style="white-space:pre-line;font-weight:700">${esc(d.foot)}</p>` : ''}</div>`;
}
const longSlip = (b, dup) => { const d = DS.b, T = sum(b.L), sv = b.L.reduce((a, l) => a + (l.mrp - l.price) * l.q, 0), C = 'text-align:center'; return `<div class="slip" style="max-width:${d.w == '58' ? 235 : 330}px;${d.w == '58' ? 'font-size:13px' : ''}"><p style="${C};font-weight:700;font-size:${{ S: 16, M: 20, L: 25 }[d.fn]}px;line-height:1.15">${esc(d.name)}</p>${d.tag ? `<p style="${C};font-weight:700">${esc(d.tag)}</p>` : ''}<p style="${C};white-space:pre-line">${esc(d.addr)}${d.tel ? '\nPh: ' + esc(d.tel) : ''}\nGSTIN: ${esc(d.gst)}</p>${d.top ? `<p style="${C};white-space:pre-line">${esc(d.top)}</p>` : ''}<div class="ln"></div><p style="${C}"><b>TAX INVOICE</b>${dup ? ' (copy)' : ''}${b.can ? '<br><b>CANCELLED</b>' : ''}</p><p style="text-align:left">Bill no: <b>${esc(b.no)}</b><br>Date: ${esc(b.at)}${d.s_cust && (b.cn || b.mob) ? '<br>Customer: ' + esc(((b.cn || '') + ' ' + (b.mob || '')).trim()) : ''}</p>
 <table><tr><th>Item</th><th class="n">Qty</th><th class="n">Amount</th></tr>${b.L.map(l => `<tr><td>${esc(nm(l))} ${esc(l.col)}, <span style="white-space:nowrap">size ${esc(l.size)}</span><br>${d.s_mrp && l.mrp > l.price ? `<span style="white-space:nowrap">MRP ${rs(l.mrp)},</span> ` : ''}<span style="white-space:nowrap">Rate ${rs(l.price)}</span>${d.s_hsn && l.h ? `<br>HSN ${esc(l.h)}` : ''}</td><td class="n">${l.q}</td><td class="n">${rs(l.price * l.q)}</td></tr>`).join('')}</table>
 <div class="ln" style="margin:0"></div>${d.s_tm ? `<div class="row sp" style="padding-top:6px"><span>Total MRP</span><span>${rs(T.t + sv)}</span></div>` : ''}<div class="row sp" style="font-size:18px;padding-top:${d.s_tm ? 1 : 6}px"><b>TOTAL</b><b>${rs(T.t)}</b></div><div class="ln"></div>${d.s_cnt ? `<p style="text-align:left">Total items: ${T.q}</p>` : ''}${d.s_save && sv > 0 ? `<p style="${C};padding:4px 0"><b>You saved ${rs(sv)}</b></p>` : ''}${d.s_pay ? `<p style="text-align:left">Paid by ${esc(b.pay)}</p>` : ''}
 ${d.s_gst ? `<div class="ln"></div><table style="font-size:13px"><tr><th>GST</th><th class="n">Value</th><th class="n">CGST</th><th class="n">SGST</th></tr>${Object.entries(T.g).map(([x, [v, g]]) => `<tr><td>${x}%</td><td class="n">${v.toFixed(2)}</td><td class="n">${(g / 2).toFixed(2)}</td><td class="n">${(g / 2).toFixed(2)}</td></tr>`).join('')}</table>` : `<p style="text-align:left">GST included: ${rs(Object.values(T.g).reduce((a, x) => a + x[1], 0))}</p>`}${d.s_qr && b.pay != 'Card' && !b.can && T.t > 0 && upiOk(d.upi) ? `<div class="ln"></div><div class="qr"><p style="${C}"><b>Scan to pay ${rs(T.t)}</b></p>${qrSvg(upiLink(T.t, 'Bill ' + b.no.split('/').pop()))}<p style="${C};font-size:12px">${esc(d.upi.trim())}</p></div>` : ''}<div class="ln"></div>${d.terms ? `<p style="text-align:left;white-space:pre-line;font-size:13px"><b>Terms and conditions</b>
${esc(d.terms)}</p><div class="ln"></div>` : ''}${d.foot ? `<p style="${C};white-space:pre-line;font-weight:700">${esc(d.foot)}</p>` : ''}</div>`; };
const L0 = (brand, a, col, size, sub, mrp, price, r, h, q) => ({ b: ean(10001), brand, a, col, size, sub, mrp, price, r, h, q, back: 0 });
const demoBill = () => ({ no: billNo(fyKey(), 125), at: tick(), pay: 'UPI', cn: 'Customer name', mob: '98xxxxxx10', L: [L0('Brand', '2210', 'White', '8', 'Sneakers (Low-Top)', 1999, 1599, 5, '64', 1), L0('Brand', '5077', 'Gold', '5', 'Flat Sandals/CHAPALS', 699, 549, 5, '64', 2), L0('Brand', '7002', 'Beige', 'Free', 'Tote Bag', 1199, 899, 18, '42', 1)] });
const demoItem = () => ({ id: ean(10001), brand: 'Brand', a: '2210', col: 'White', size: '8', sub: 'Sneakers (Low-Top)', mrp: 1049, price: 818 });
const pv = () => { $('pl').innerHTML = label(demoItem(), 6); $('pb').innerHTML = slip(demoBill()); const e = $('pl').firstChild; $('plw').textContent = e.scrollHeight > e.clientHeight + 3 || [...e.querySelectorAll('.e')].some(x => x.scrollWidth > x.clientWidth + 2) ? 'Too much for this label size. Untick something, or use a bigger label.' : ''; };

// ---- UPI payment QR (QR code, error level M, up to version 10)
function qr(text) {
  const D = [...new TextEncoder().encode(text)], E = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26], B = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
  const raw = v => { let r = (16 * v + 128) * v + 64; if (v > 1) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v > 6) r -= 36; } return r >> 3; }, cap = v => raw(v) - E[v] * B[v];
  let v = 1; while (v <= 10 && 4 + (v < 10 ? 8 : 16) + 8 * D.length > cap(v) * 8) v++; if (v > 10) return null;
  const bits = [], put = (x, n) => { while (n--) bits.push(x >> n & 1); }; put(4, 4); put(D.length, v < 10 ? 8 : 16); D.forEach(x => put(x, 8)); put(0, Math.min(4, cap(v) * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const cw = []; for (let i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i + 8).join(''), 2)); for (let p = 0xEC; cw.length < cap(v); p ^= 0xEC ^ 0x11) cw.push(p);
  const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >> 7) * 0x11D); z ^= (y >> i & 1) * x; } return z; };
  const el = E[v], nb = B[v], g = Array(el).fill(0); g[el - 1] = 1; for (let i = 0, root = 1; i < el; i++, root = mul(root, 2)) for (let j = 0; j < el; j++) g[j] = mul(g[j], root) ^ (j + 1 < el ? g[j + 1] : 0);
  const ecc = d => { const o = Array(el).fill(0); d.forEach(b => { const f = b ^ o.shift(); o.push(0); g.forEach((c, i) => o[i] ^= mul(c, f)); }); return o; };
  const sh = nb - raw(v) % nb, len = Math.floor(raw(v) / nb) - el, db = [], eb = []; for (let i = 0, k = 0; i < nb; i++) { const n = len + (i < sh ? 0 : 1), d = cw.slice(k, k += n); db.push(d); eb.push(ecc(d)); }
  const all = []; for (let i = 0; i <= len; i++) db.forEach(d => i < d.length && all.push(d[i])); for (let i = 0; i < el; i++) eb.forEach(d => all.push(d[i]));
  const N = 4 * v + 17, M = Array.from({ length: N }, () => Array(N).fill(0)), K = M.map(r => r.slice()), set = (x, y, b) => { M[y][x] = b ? 1 : 0; K[y][x] = 1; };
  for (let i = 0; i < N; i++) { set(6, i, i % 2 == 0); set(i, 6, i % 2 == 0); }
  for (const [cx, cy] of [[3, 3], [N - 4, 3], [3, N - 4]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.max(Math.abs(x), Math.abs(y)), a = cx + x, b = cy + y; if (a >= 0 && a < N && b >= 0 && b < N) set(a, b, d != 2 && d != 4); }
  if (v > 1) { const n = Math.floor(v / 7) + 2, st = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, P = [6]; for (let p = N - 7; P.length < n; p -= st) P.splice(1, 0, p); P.forEach((a, i) => P.forEach((b, j) => { if ((i || j) && !(i == 0 && j == n - 1) && !(i == n - 1 && j == 0)) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(a + x, b + y, Math.max(Math.abs(x), Math.abs(y)) != 1); })); }
  const fmt = m => { let q = m; for (let i = 0; i < 10; i++) q = (q << 1) ^ ((q >> 9) * 0x537); const t = (m << 10 | q) ^ 0x5412, b = i => t >> i & 1; for (let i = 0; i < 6; i++) set(8, i, b(i)); set(8, 7, b(6)); set(8, 8, b(7)); set(7, 8, b(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, b(i)); for (let i = 0; i < 8; i++) set(N - 1 - i, 8, b(i)); for (let i = 8; i < 15; i++) set(8, N - 15 + i, b(i)); set(8, N - 8, 1); };
  fmt(0); if (v > 6) { let q = v; for (let i = 0; i < 12; i++) q = (q << 1) ^ ((q >> 11) * 0x1F25); const t = v << 12 | q; for (let i = 0; i < 18; i++) { const a = N - 11 + i % 3, b = Math.floor(i / 3); set(a, b, t >> i & 1); set(b, a, t >> i & 1); } }
  for (let x0 = N - 1, i = 0; x0 > 0; x0 -= 2) { if (x0 == 6) x0 = 5; for (let k = 0; k < N; k++) for (let j = 0; j < 2; j++) { const x = x0 - j, y = (x0 + 1 & 2) ? k : N - 1 - k; if (!K[y][x] && i < all.length * 8) { M[y][x] = all[i >> 3] >> (7 - (i & 7)) & 1; i++; } } }
  const MK = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x, y) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => x * y % 2 + x * y % 3, (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2];
  const flip = m => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!K[y][x] && MK[m](x, y) == 0) M[y][x] ^= 1; };
  const bad = () => { let p = 0, dark = 0; for (let y = 0; y < N; y++) for (const at of [x => M[y][x], x => M[x][y]]) for (let x = 1, n = 1; x < N; x++) { n = at(x) == at(x - 1) ? n + 1 : 1; if (n == 5) p += 3; else if (n > 5) p++; } for (let y = 1; y < N; y++) for (let x = 1; x < N; x++) if (M[y][x] == M[y - 1][x] && M[y][x] == M[y][x - 1] && M[y][x] == M[y - 1][x - 1]) p += 3; M.forEach(r => r.forEach(b => dark += b)); return p + Math.floor(Math.abs(dark / N / N - .5) * 20) * 10; };
  let best = 0, low = 1e9; for (let m = 0; m < 8; m++) { flip(m); fmt(m); const p = bad(); if (p < low) { low = p; best = m; } flip(m); } flip(best); fmt(best); return M;
}
const upiOk = u => /^[a-z0-9._-]{2,}@[a-z][a-z0-9]{1,}$/i.test((u || '').trim());
const upiLink = (amt, note) => `upi://pay?pa=${DS.b.upi.trim()}&pn=${encodeURIComponent(DS.b.name)}&am=${amt.toFixed(2)}&cu=INR${note ? '&tn=' + encodeURIComponent(note) : ''}`;
// w = size on screen or paper. Without w each square is 0.75 mm, which is 6 whole printer dots.
function qrSvg(text, w, e = 4) { const M = qr(text); if (!M) return ''; const n = M.length + 2 * e; return `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" style="width:${w || n * .75 + 'mm'};max-width:100%;height:auto;display:block;margin:auto;background:#fff" role="img" aria-label="UPI payment QR code"><path d="${M.map((r, y) => r.map((b, x) => { if (!b || r[x - 1]) return ''; let z = x; while (r[z]) z++; return `M${x + e} ${y + e}h${z - x}v1h${x - z}z`; }).join('')).join('')}"/></svg>`; }

// ---- printing: the page is given the exact paper size
function print(html, w, h, cls) {
  if (window.DN) return say('Printing works on the shop computer.');
  $('prn').className = cls; $('prn').innerHTML = html;
  const mm = h || Math.ceil($('prn').firstElementChild.getBoundingClientRect().height / 96 * 25.4) + 8;
  // Without a size the browser uses the printer's own paper and starts at its top, so a bill gets no empty space above it.
  $('pgs').textContent = h || DS.b.pg == '2' ? `@page{size:${w}mm ${mm}mm;margin:0}` : '@page{margin:0}';
  requestAnimationFrame(() => setTimeout(() => window.print(), 60));
}
const printBill = (b, dup) => print(slip(b, dup), +DS.b.w, 0, 'pbill p' + DS.b.w);
function printLabels() {
  const d = DS.l, two = d.n == '2', all = S.labs.flatMap(([id, n]) => { const k = sku(id); return k && n > 0 ? Array(n).fill(label(k)) : []; }), rows = [];
  if (!all.length) return say('Type how many labels to print.');
  for (let i = 0; i < all.length; i += two ? 2 : 1) rows.push(`<div class="lrow" style="height:${d.h}mm;gap:${two ? d.gap : 0}mm">${all[i]}${two ? all[i + 1] || '' : ''}</div>`);
  print(rows.join(''), two ? d.w * 2 + +d.gap : d.w, d.h, 'plab');
}
function save(name, text) {
  const t = '\ufeff' + text;
  if (window.DN) return DN.save(name, 'text/csv', b64(t));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/csv' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000);
}
const b64 = t => { let s = ''; new TextEncoder().encode(t).forEach(c => s += String.fromCharCode(c)); return btoa(s); };
// A cell that starts with = + - @ could run as a formula in Excel, so text gets an apostrophe.
const csv = R => R.map(r => r.map(c => { c = c ?? ''; if (typeof c == 'string' && /^[=+\-@]/.test(c)) c = "'" + c; c = String(c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(',')).join('\r\n');

// ---- live data
const col = p => db().collection(p), doc = p => db().doc(p);
const bad = e => { console.warn(e); if (role) say(why(e), 8000); };
function subscribe() {
  stops.forEach(f => f()); stops = [];
  ready = { products: 0, bills: 0 };
  stops.push(col('products').onSnapshot(s => { P = new Map(s.docs.map(d => [d.id, d.data()])); index(); ready.products = 1; refresh(); }, bad));
  stops.push(doc('settings/design').onSnapshot(s => { if (s.exists) { const x = s.data(); DS = { l: { ...DS.l, ...x.l }, b: { ...DS.b, ...x.b } }; } if (S.tab != 'des') refresh(); }, bad));
  stops.push(doc('settings/gst').onSnapshot(s => { GST = { ...structuredClone(GST0), ...(s.exists ? s.data().c : {}) }; refresh(); }, bad));
  stops.push(doc('counters/main').onSnapshot(s => { CNT = s.exists ? s.data() : {}; if ($('nx')) $('nx').textContent = nextNo(); }, bad));
  if (role == 'owner') stops.push(col('staff').onSnapshot(s => { STAFF = s.docs.map(d => ({ id: d.id, ...d.data() })); refresh(); }, bad));
  subToday();
}
let dayStops = [];
function subToday() {
  dayStops.forEach(f => f()); subDay = today(); DAY = null; BILLS = []; RETS = [];
  dayStops = [
    doc('days/' + subDay).onSnapshot(s => { DAY = s.exists ? s.data() : null; refresh(); }, bad),
    col('bills').where('day', '==', subDay).onSnapshot(s => { BILLS = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.n - a.n); ready.bills = 1; refresh(); }, bad),
    col('returns').where('day', '==', subDay).onSnapshot(s => { RETS = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.t - a.t); refresh(); }, bad)];
}
setInterval(() => { if (role && subDay != today()) { HIST = {}; subToday(); } }, 20000);
// New data must not wipe what is being typed.
function refresh() { const e = document.activeElement, typing = e && $('app').contains(e) && /INPUT|SELECT|TEXTAREA/.test(e.tagName); if (S.tab == 'bill' && !S.show && typing) { dirty = true; hits(); } else if (typing || S.pop || S.ed || S.can || S.med || S.tab == 'des' || busy) dirty = true; else draw(); }
const nextNo = () => billNo(fyKey(), (CNT['b' + fyKey()] || 0) + 1);
const keepCart = () => { try { localStorage.setItem('lords-cart', JSON.stringify({ c: S.cart, id: S.cid })); } catch { } };

// ---- saving
const who = () => ({ by: DB.uid(), byName: myName });
const move = (t, k, text) => t.set('moves/' + db().newId(), { ...who(), t: Date.now(), at: tick(), day: today(), k, text });
async function saveBill() {
  const L = cartLines(), T = sum(L), cid = S.cid ||= db().newId(), pay = S.pay, mob = S.mob.trim(), cn = S.cname.trim();
  if (!L.length) return;
  if (!['Cash', 'UPI', 'Card'].includes(pay)) { $('payb')?.scrollIntoView({ block: 'center' }); stop('First press Cash, UPI or Card.'); }
  for (const l of L) if (l.no) stop(`${nm(l)}: ${l.no}.`);
  if (mob && !/^\d{10}$/.test(mob)) stop('The mobile number needs 10 digits.');
  keepCart();
  const done = BILLS.find(b => b.cid == cid); // the bill was saved, but the answer was lost
  let bill = done;
  if (!done) {
    const fk = fyKey(), day = today();
    bill = await db().tx(async t => {
      const c = await t.get('counters/main') || {}, d = await t.get('days/' + day), pids = [...new Set(L.map(l => l.p))], G = {};
      for (const p of pids) G[p] = await t.get('products/' + p);
      for (const l of L) { const p = G[l.p]; if (!p || p.nw || p.price != (l.lp || l.price) || p.mrp != l.mrp) stop(`The price of ${nm(l)} was just changed. Check the bill and save again.`); }
      for (const l of L) { const v = G[l.p].z?.[l.z], need = L.filter(y => y.p == l.p && y.z == l.z).reduce((a, y) => a + y.q, 0); if ((v?.q || 0) < need) stop(`${nm(l)} ${l.col}, size ${l.size}: ${noStock({ q: v?.q || 0 })}`); }
      const n = (c['b' + fk] || 0) + 1, I = db().inc, x = dayPart(L, 1), ds = bargain(L);
      const b = { no: billNo(fk, n), n, fy: fk, day, m: Math.floor(day / 100), t: Date.now(), at: tick(), L, codes: [...new Set(L.map(l => l.b))], T: T.t, q: T.q, pay, mob, cn, cid, ...who() };
      t.update('counters/main', { ['b' + fk]: n, item: c.item || 10000 });
      t.set('bills/' + billId(fk, n), b);
      t.update('days/' + day, { day, m: b.m, first: d?.first || b.no, last: b.no, n: I(1), [pay]: I(T.t), ...(ds ? { ds: I(ds) } : {}), ...x });
      const Z = {}; L.forEach(l => { (Z[l.p] ??= {})[l.z] = (Z[l.p][l.z] || 0) + l.q; });
      for (const p in Z) t.update('products/' + p, { z: Object.fromEntries(Object.entries(Z[p]).map(([z, q]) => [z, { q: I(-q) }])) });
      return { id: billId(fk, n), ...b };
    });
  }
  S.cart = []; S.cid = ''; S.mob = S.cname = ''; S.pay = ''; S.show = bill; keepCart(); draw(); scrollTo(0, 0); $('nb')?.focus(); say('Bill saved: ' + bill.no);
  printBill(bill);
}
async function cancelBill(b, text) {
  await db().tx(async t => {
    const x = await t.get('bills/' + b.id), G = {};
    if (x.can) stop('This bill is already cancelled.');
    if (x.L.some(l => l.back)) stop('An item of this bill is already returned or exchanged, so it cannot be cancelled.');
    if (x.day != today()) stop('Only today\'s bill can be cancelled. Take a return for an old bill.');
    for (const l of x.L) { const k = cur(l.b); if (k) G[l.b] = k; }
    const I = db().inc;
    t.update('bills/' + b.id, { can: text, canAt: tick(), canBy: myName });
    t.update('days/' + x.day, { day: x.day, n: I(-1), can: I(1), [x.pay]: I(-x.T), ...(bargain(x.L) ? { ds: I(-bargain(x.L)) } : {}), ...dayPart(x.L, -1) });
    backStock(t, x.L.map(l => [G[l.b], l.q]));
  });
}
function backStock(t, list) { const Z = {}; list.forEach(([k, q]) => { if (k) (Z[k.pid] ??= {})[k.z] = (Z[k.pid][k.z] || 0) + q; }); for (const p in Z) t.update('products/' + p, { z: Object.fromEntries(Object.entries(Z[p]).map(([z, q]) => [z, { q: db().inc(q) }])) }); }
// l = the item coming back, bill may be null, to = the other size for an exchange
async function giveBack(l, bill, to) {
  const day = today(), fk = fyKey(), back = cur(l.b);
  return db().tx(async t => {
    const x = bill && await t.get('bills/' + bill.id), tp = to && await t.get('products/' + to.pid), c = await t.get('counters/main') || {}, I = db().inc;
    let up = null;
    if (to && !(tp?.z?.[to.z]?.q > 0)) stop('That size is not in stock now.');
    if (x) {
      if (x.can) stop('This bill is cancelled.');
      const f = y => y.b == l.b && y.price == l.price && y.q > (y.back || 0), hit = x.L.find(f) || (x.X || []).find(f);
      if (!hit) stop('This item of the bill is already returned.');
      hit.back = (hit.back || 0) + 1; up = { L: x.L, X: x.X || [] };
      if (to) { up.X.push({ ...line(to, 1), price: l.price, mrp: l.mrp, r: l.r, h: l.h }); up.codes = [...new Set([...x.codes, to.id])]; }
    }
    const n = (c['c' + fk] || 0) + 1, no = to ? 'Exchange' : `CN/${fyTxt(fk)}/${String(n).padStart(5, '0')}`, m = to ? 0 : l.price, one = { ...l, q: 1, back: 0 };
    const R = { no, k: to ? 'ex' : 'ret', day, m: Math.floor(day / 100), t: Date.now(), at: tick(), bill: x?.no || '', nb: !x, one, amt: m, text: to ? `${nm(l)} ${l.col}: size ${l.size} came back, size ${to.size} given` : `${nm(l)} ${l.col} size ${l.size} returned, ${rs(m)} given back in cash`, ...who() };
    if (up) t.update('bills/' + bill.id, up);
    if (!to) t.update('counters/main', { ['c' + fk]: n, item: c.item || 10000 });
    t.set('returns/' + db().newId(), R);
    t.update('days/' + day, { day, m: R.m, ret: to ? { ex: I(1) } : { n: I(1), m: I(m), ...dayPart([one], 1) } });
    backStock(t, to ? [[back, 1], [to, -1]] : [[back, 1]]);
    return R;
  });
}
const zkey = s => s.replace(/[^\w.]/g, '_').replace(/\./g, '_') || 'x';
// New sizes get the next barcodes. add = [[size, pairs]]
async function addStock(p, add, kind) {
  const old = [...P].find(([, x]) => !x.nw && ['brand', 'a', 'col'].every(f => (x[f] || '').toLowerCase() == (p[f] || '').toLowerCase()) && x.mrp == p.mrp && x.price == p.price), pid = old?.[0] || db().newId();
  return db().tx(async t => {
    const c = await t.get('counters/main') || {}, x = old && await t.get('products/' + pid); let n = c.item || 10000; const z = {}, out = [], I = db().inc;
    for (const [s, q] of add) { const k = zkey(s), have = x?.z?.[k]; if (have) { z[k] = { q: I(q) }; out.push([have.b, q]); } else { n++; z[k] = { s, b: ean(n), q }; out.push([ean(n), q]); } }
    if (n != c.item) t.update('counters/main', { item: n });
    if (x) t.update('products/' + pid, { z }); else t.set('products/' + pid, { brand: p.brand || '', a: p.a, col: p.col, sub: p.sub, grp: p.grp || '', mrp: p.mrp, price: p.price, z, day: today(), t: Date.now() });
    move(t, kind, `${nm(p)} ${p.col}: ${add.map(([s, q]) => `size ${s} = ${q}`).join(', ')}`);
    return out;
  });
}
async function newPrice(pid, mrp, price) {
  const id = db().newId();
  return db().tx(async t => {
    const c = await t.get('counters/main') || {}, x = await t.get('products/' + pid); let n = c.item || 10000; const z = {}, zero = {}, out = [];
    if (!x || x.nw) stop('This price was already changed. Open the product again.');
    Object.entries(x.z).sort((a, b) => sizeNo(a[1].s) - sizeNo(b[1].s)).forEach(([k, v]) => { n++; z[k] = { s: v.s, b: ean(n), q: v.q || 0 }; zero[k] = { q: 0 }; if (v.q > 0) out.push([ean(n), v.q]); });
    const { id: _, ...rest } = x;
    t.update('counters/main', { item: n });
    t.set('products/' + id, { ...rest, mrp, price, z, day: today(), t: Date.now() });
    t.update('products/' + pid, { nw: id, z: zero });
    move(t, 'price', `${nm(x)} ${x.col}: ${rs(x.price)} (MRP ${rs(x.mrp)}) changed to ${rs(price)} (MRP ${rs(mrp)})`);
    return out;
  });
}
async function fixCount(pid, set, text) {
  await db().tx(async t => {
    const x = await t.get('products/' + pid), z = {}, d = [];
    for (const [k, q] of set) { const v = x.z[k]; if (v && v.q != q) { z[k] = { q }; d.push(`size ${v.s}: ${v.q} to ${q}`); } }
    if (!d.length) stop('The count is the same as before.');
    t.update('products/' + pid, { z }); move(t, 'fix', `${nm(x)} ${x.col}: ${d.join(', ')}. Reason: ${text}`);
  });
}

// ---- small helpers for the pages
const uniq = f => { const M = {}; for (const [, p] of P) if (!p.nw && p[f]) M[p[f]] = (M[p[f]] || 0) + 1; return Object.entries(M).sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })); };
const same = (f, v) => { v = v.trim().replace(/\s+/g, ' '); const x = uniq(f).find(u => u[0].toLowerCase() == v.toLowerCase()); return x ? x[0] : v; };
const SZ = { Gents: ['5', '6', '7', '8', '9', '10', '11'], Ladies: ['3', '4', '5', '6', '7', '8', '9'], 'Bags and others': ['Free'] };
const BELT = ['Free', '28', '30', '32', '34', '36', '38', '40', '42', '44'];
const KZ = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13'];
const zs = d => d.kids ? KZ : d.cat == 'Belts' ? BELT : SZ[d.grp];
const newP = () => ({ kids: false, brand: '', a: '', col: '', grp: 'Gents', dp: 'Footwear', cat: 'Formal Shoes', sub: 'Oxford Shoes', mrp: '', price: '', z: {} });
const groups = L => { const G = new Map(); L.forEach(k => { if (!G.has(k.pid)) G.set(k.pid, []); G.get(k.pid).push(k); }); return [...G.values()]; };
const found = q => { q = q.trim().toLowerCase(); return q.length < 2 ? [] : SKU.filter(k => !k.nw && (k.id.includes(q) || (nm(k) + ' ' + k.col).toLowerCase().includes(q))); };
const wait = '<p class="dim">Loading…</p>';
const word = q => new RegExp(q.trim().split(/\s+/).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).map(x => `(?=.*${x})`).join(''), 'i');
const money = v => /^\d+(\.\d{1,2})?$/.test(String(v).trim()) ? +v : NaN; // MRP can have paise, like 164.50
const int = v => /^\d+$/.test(String(v).trim()) ? +v : NaN;

const edf = K => {
  const k = K[0], kd = k.size.startsWith('Kids'), more = kd ? KZ.map(z => 'Kids ' + z) : catOf(k.sub)[1] == 'Belts' ? BELT : SZ[catOf(k.sub)[0] != 'Footwear' ? 'Bags and others' : k.grp == 'Ladies' ? 'Ladies' : 'Gents'], all = [...new Set([...K.map(x => x.size), ...more])].sort((a, b) => sizeNo(a) - sizeNo(b));
  return `<div class="stack2" style="padding:12px 0;border-bottom:1px solid var(--line)">${S.ed.k == 's' ? `<b>New pairs received in each size</b><div class="row">${all.map(z => `<label class="zb">${esc(z)}<input data-es="${esc(z)}" inputmode="numeric"></label>`).join('')}</div><div class="row"><button class="go" data-a="eds">Save and print labels</button><button data-a="edx">Close</button></div>`
    : S.ed.k == 'c' ? `<b>Correct count: type the real pairs in the shop</b><div class="row">${K.map(x => `<label class="zb">${esc(x.size)}<input data-ec="${esc(x.z)}" inputmode="numeric" value="${x.q}"></label>`).join('')}</div><label>Reason<input id="e_w" placeholder="Typed wrong, damaged, missing"></label><p class="dim">The owner can see every correction.</p><div class="row"><button class="go" data-a="edc">Save the count</button><button data-a="edx">Close</button></div>`
      : `<div class="f"><label>New MRP<input id="e_m" inputmode="decimal" value="${k.mrp}"></label><label>New sales price<input id="e_p" inputmode="numeric" value="${k.price}"></label></div><p class="dim">New labels are made for all pairs in stock. If an old label is scanned later, the bill takes the new price.</p><div class="row"><button class="go" data-a="edp">Save and print new labels</button><button data-a="edx">Close</button></div>`}</div>`;
};
const billRow = b => `<div class="row sp"><span>${esc(b.no)}<br><span class="dim">${esc(b.at)}, ${esc(b.pay)}${b.byName ? ', ' + esc(b.byName) : ''}</span>${b.can ? `<br><span class="warn">Cancelled: ${esc(b.can)}</span>` : ''}${bargain(b.L) ? `<br><span class="dim">Bargain ${rs(bargain(b.L))}, before it ${rs(b.T + bargain(b.L))}</span>` : ''}</span><span class="row"><b>${b.can ? `<s>${rs(b.T)}</s>` : rs(b.T)}</b><button data-a="view" data-v="${b.id}">${S.vb == b.id ? 'Close' : 'Open'}</button></span></div>${S.vb == b.id ? slip(b, 1) + `<div class="row"><button data-a="rep">Print again</button>${role == 'owner' || b.can || b.day != today() ? '' : '<button data-a="cask">Cancel this bill</button>'}</div>${S.can == b.id ? `<div class="stack2"><label>Why is it cancelled?<input id="cw"></label><div class="row"><button class="go" data-a="cyes">Yes, cancel the bill</button><button data-a="cno">No, keep it</button></div></div>` : ''}` : ''}`;
const retRow = c => `<p>${esc(c.text)}<br><span class="dim">${esc(c.no)}${c.bill ? ', bill ' + esc(c.bill) : ''}, ${esc(c.at)}${c.byName ? ', ' + esc(c.byName) : ''}</span>${c.nb ? '<br><span class="warn">Without bill</span>' : ''}</p>`;
const kpis = d => `<section class="card kp"><div><span class="dim">Total sale</span><b>${rs(tot(d))}</b></div><div><span class="dim">Bills</span><b>${(d.n || 0).toLocaleString('en-IN')}</b></div><div><span class="dim">Cash</span><b>${rs(cash(d))}</b></div><div><span class="dim">UPI</span><b>${rs(d.UPI || 0)}</b></div><div><span class="dim">Card</span><b>${rs(d.Card || 0)}</b></div>${d.ret?.m ? `<div><span class="dim">Given back</span><b>${rs(d.ret.m)}</b></div>` : ''}${d.ds ? `<div><span class="dim">Bargain given</span><b>${rs(d.ds)}</b></div>` : ''}</section>`;
const catBars = d => { const C = { ...d.cat }; for (const c in d.ret?.cat || {}) C[c] = (C[c] || 0) - d.ret.cat[c]; const R = Object.entries(C).filter(x => x[1]).sort((a, b) => b[1] - a[1]), M = Math.max(1, ...R.map(x => x[1])); return R.length ? `<section class="card"><h3>Which category sold</h3>${R.map(([c, v]) => `<div class="st"><span>${esc(c)}</span><div class="bar" style="width:${Math.max(0, v / M * 100)}%"></div><b class="n">${rs(v)}</b></div>`).join('')}</section>` : ''; };
const addDays = L => { const o = structuredClone(D0), put = (a, b) => { for (const k in b) typeof b[k] == 'object' && b[k] ? put(a[k] ??= {}, b[k]) : typeof b[k] == 'number' ? a[k] = (a[k] || 0) + b[k] : 0; }; L.forEach(d => put(o, d)); return o; };
const months = () => { const L = [], d = ist(); for (let i = 0; i < 24; i++) { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)), m = x.getUTCFullYear() * 100 + x.getUTCMonth() + 1; if (m < 202612) break; L.push(m); } return L; };
function monthDays(m) { // the closed days are read once; today comes live
  if (!HIST[m]) { HIST[m] = { wait: 1, L: [] }; col('days').where('m', '==', m).get().then(L => { HIST[m] = { L }; refresh(); }).catch(e => { delete HIST[m]; bad(e); }); }
  const L = HIST[m].L.filter(d => d.day != subDay); if (DAY && DAY.m == m) L.push(DAY); return { wait: HIST[m].wait, L: L.sort((a, b) => b.day - a.day) };
}
const monthPick = m => `<label>Month<select id="mo">${months().map(x => `<option value="${x}" ${x == m ? 'selected' : ''}>${mName(x)}</option>`).join('')}</select></label>`;
const gstRows = o => { const R = {}; const put = (g, s) => { for (const k in g || {}) { const x = R[k] ??= { v: 0, t: 0, q: 0 }; x.v += s * g[k].v; x.t += s * g[k].t; x.q += s * (g[k].q || 0); } }; put(o.g, 1); put(o.ret?.g, -1); return Object.entries(R).map(([k, x]) => { const [r, h] = k.split('|'); return { r, h, v: r2(x.v), t: r2(x.t), q: x.q }; }).sort((a, b) => a.r - b.r || a.h.localeCompare(b.h)); };

// ---- pages
const V = {
bill() {
  const L = cartLines(), T = sum(L);
  if (S.show) return `<div class="row sp"><h2>Bill saved</h2><span class="row"><button data-a="reshow">Print again</button><button class="go" id="nb" data-a="new">New bill</button></span></div>${slip(S.show)}`;
  if (!ready.products) return wait;
  return `<div class="two"><section class="card stack2"><div class="row sp"><h2>New bill</h2><span class="dim">Next number <span id="nx">${nextNo()}</span></span></div>
 ${navigator.onLine ? '' : '<p class="warn">No internet. Billing is stopped until the internet comes back.</p>'}
 <div><label>Scan barcode, or type article number<input id="scan" autocomplete="off" value="${esc(S.q)}"></label><div id="hits"></div></div>
 ${L.length ? `<table><thead><tr><th>Item</th><th class="n hide">MRP</th><th class="n hide">Price</th><th class="n">Qty</th><th></th><th class="n">Amount</th><th></th></tr></thead><tbody>${L.map((l, i) => { const k = cur(l.b); return `<tr><td><b>${esc(nm(l))}</b> ${esc(l.col)}, size ${esc(l.size)}<br><span class="dim">${esc(l.sub)}</span>${l.q > k.q ? `<br><span class="warn">${noStock(k)}</span>` : ''}${l.no ? `<br><span class="warn">${l.no}</span>` : ''}</td><td class="n hide"><s>${rs(l.mrp)}</s></td><td class="n hide">${l.lp ? `<s>${rs(l.lp)}</s>` : rs(l.price)}</td><td class="n"><button data-a="q" data-i="${i}" data-n="1" aria-label="Add one more">${l.q} +</button></td><td class="n" style="width:1%"><input class="np" id="np${i}" data-np="${l.b}" inputmode="numeric" autocomplete="off" aria-label="Bargain price for one pair" value="${esc(S.cart.find(x => cur(x.id)?.id == l.b)?.np || '')}"></td><td class="n">${rs(l.price * l.q)}</td><td class="n"><button data-a="q" data-i="${i}" data-n="-1" aria-label="Remove one">−</button></td></tr>`; }).join('')}</tbody></table>` : `<p class="dim">${SKU.length ? 'Scan the first item to start.' : 'No product is saved yet. Add products first, on the Products page.'}</p>`}</section>
 <aside class="card stack2"><div><span class="dim">To pay, ${T.q} item${T.q == 1 ? '' : 's'}</span><div class="total">${rs(T.t)}</div></div><p class="dim">${gstTxt(L)}</p>
 <div class="f"><label>Customer mobile (optional)<input id="c_mob" inputmode="tel" maxlength="10" value="${esc(S.mob)}"></label><label>Customer name (optional)<input id="c_name" maxlength="40" value="${esc(S.cname)}"></label></div>
 <b id="payb">How is the customer paying?</b><div class="pay">${['Cash', 'UPI', 'Card'].map(p => `<button data-a="pay" data-v="${p}" class="${S.pay == p ? 'on' : ''}" aria-pressed="${S.pay == p}">${p == 'UPI' ? 'UPI (QR)' : p}</button>`).join('')}</div>
 ${S.pay == 'Cash' ? `<label>Cash received<input id="got" inputmode="numeric" placeholder="${T.t}"></label><p id="chg" class="dim">Change to give: ₹0</p>` : ''}
 ${S.pay == 'UPI' && T.t > 0 ? upiOk(DS.b.upi) ? `<div class="payqr"><b>Scan to pay ${rs(T.t)}</b>${qrSvg(upiLink(T.t), '320px')}<span>Check that the money has come, then save the bill.</span></div>` : '<p class="dim">To show a payment QR here, the owner must add the UPI ID in Label and bill design.</p>' : ''}
 <button class="go" data-a="save" ${L.length && navigator.onLine ? '' : 'disabled'}>Save and print bill</button></aside></div>`;
},
ret() {
  const done = `<h3>${role == 'owner' ? 'Returns and exchanges today' : 'Done today'}</h3>${RETS.map(retRow).join('') || '<p class="dim">Nothing yet.</p>'}`;
  if (role == 'owner') return `<h2>Return / exchange</h2><section class="card stack2">${done}</section>`;
  const b = S.rb, k0 = S.ri && sku(S.ri);
  const acts = (l, i) => { const k = cur(l.b), o = k ? SKU.filter(x => x.pid == k.pid && x.z != k.z && x.q > 0) : []; return `<div class="row">${o.map(x => `<button data-a="ex" data-i="${i}" data-v="${x.id}">Change to size ${esc(x.size)}</button>`).join('') || '<span class="dim">No other size in stock.</span>'}</div><div><button data-a="rt" data-i="${i}">Return, give back ${rs(l.price)}</button></div>`; };
  const box = '<div class="stack2" style="border-top:1px solid var(--line);padding-top:12px">';
  return `<h2>Return / exchange</h2><div class="two"><section class="card stack2"><div><label>Scan the item's barcode, or type article number<input id="rs" autocomplete="off" placeholder="Works even if the bill is lost" value="${esc(S.rq)}"></label><div id="rhits"></div></div>
 <div class="row" style="align-items:end"><label style="flex:1 1 150px">Or type the bill number<input id="rno" inputmode="numeric" placeholder="Last digits, like 125"></label><button data-a="rfind">Find bill</button></div>
 ${k0 && !b ? `${box}<div class="row sp"><span><b>${esc(nm(k0))}</b> ${esc(k0.col)}, size ${esc(k0.size)}, ${rs(k0.price)}</span><button data-a="rclr">Clear</button></div>${S.found == null ? '<p class="dim">Finding the bill…</p>' : S.found.length ? `<div><p>This item was sold on these bills. Tap the customer's bill:</p><div class="row" style="padding-top:8px">${S.found.map(x => `<button data-a="rbill" data-v="${x.id}">${esc(x.no)}, ${esc(x.at)}${x.cn ? ', ' + esc(x.cn) : ''}</button>`).join('')}</div></div>` : '<p class="dim">No bill found with this item.</p>'}<h3>Continue without bill</h3>${acts(line(k0, 1), 'n')}<p class="dim">This is marked "Without bill", so the owner can see it.</p></div>` : ''}
 ${b ? `<div class="row sp"><b>${esc(b.no)}, ${esc(b.at)}${b.cn ? ', ' + esc(b.cn) : ''}</b><button data-a="rclr">Clear</button></div>` + (b.can ? '<p class="warn">This bill is cancelled.</p>' : [...b.L, ...(b.X || [])].map((l, i) => { const left = l.q - (l.back || 0); return `${box}<div><b>${esc(nm(l))}</b> ${esc(l.col)}, size ${esc(l.size)}, ${rs(l.price)}<br><span class="dim">${left ? left + ' can be returned or exchanged' : 'Already returned or exchanged'}</span></div>${left ? acts(l, i) : ''}</div>`; }).join('')) : ''}</section><aside class="card stack2">${done}</aside></div>`;
},
prod() {
  if (!ready.products) return wait;
  const d = S.pf ??= newP(), D = CATS, o = (L, v) => L.map(x => `<option value="${esc(x)}" ${x == v ? 'selected' : ''}>${esc(x)}</option>`).join('');
  const re = word(S.pq || ''), all = [...P].filter(([, p]) => !p.nw && re.test(nm(p) + ' ' + p.col + ' ' + p.sub)).sort((a, b) => b[1].t - a[1].t), G = all.slice(0, 60).map(([pid]) => SKU.filter(k => k.pid == pid)).filter(K => K.length);
 const form=`<section class="card stack2"><div class="row sp"><h2>Add product</h2><button data-a="pclose">Close</button></div>
 <h3>Which product</h3><div class="f"><label>Brand<input id="p_brand" list="l_b" autocomplete="off" value="${esc(d.brand)}"></label><label>Article number<input id="p_a" list="l_a" autocomplete="off" value="${esc(d.a)}"></label><label>Colour<input id="p_col" list="l_c" autocomplete="off" value="${esc(d.col)}"></label><label>Group<select id="p_grp" ${d.kids?'disabled':''}>${o(Object.keys(SZ),d.grp)}</select></label></div>${[['b','brand'],['a','a'],['c','col']].map(([i,f])=>`<datalist id="l_${i}">${uniq(f).map(u=>`<option value="${esc(u[0])}">`).join('')}</datalist>`).join('')}<p class="dim">Type a new brand, article or colour once. It is saved in the master list and comes by itself next time.</p>
 <div class="f"><label>Department<select id="p_dp">${o(Object.keys(D),d.dp)}</select></label><label>Category<select id="p_cat">${o(Object.keys(D[d.dp]),d.cat)}</select></label><label>Sub-category<select id="p_sub">${o(D[d.dp][d.cat],d.sub)}</select></label></div>
 <h3>Price</h3><div class="f"><label>MRP<input id="p_mrp" inputmode="decimal" value="${esc(d.mrp)}"></label><label>Sales price (after discount)<input id="p_price" inputmode="numeric" value="${esc(d.price)}"></label></div>
 <div class="row sp"><h3>Pairs in each size</h3><label class="row" style="display:flex;border:1px solid var(--line);border-radius:8px;padding:0 14px;cursor:pointer"><input type="checkbox" id="p_kids" style="width:22px;min-height:44px;accent-color:var(--main)" ${d.kids?'checked':''}><b>Kids size</b></label></div><div class="row">${zs(d).map(z=>`<label class="zb">${z}<input id="z_${z}" inputmode="numeric" value="${esc(d.z[z]||'')}"></label>`).join('')}</div>
 <div class="row"><button class="go" data-a="psave" data-l="1">Save and print labels</button><button data-a="psave" data-l="0">Save only</button></div><p class="dim">Barcode, date, GST and HSN fill in by themselves. Leave a size empty if you don't have it.</p></section>`;
  const labs = S.labs.length ? `<section class="card stack2"><div class="row sp"><h3>Labels</h3><span class="row"><button class="go" data-a="lprint">Print labels</button><button data-a="lclose">Close labels</button></span></div><div class="row" style="align-items:start">${S.labs.map(([i, n], x) => sku(i) ? `<div class="stack2" style="gap:6px">${label(sku(i))}<label>How many<input data-ln="${x}" inputmode="numeric" value="${n}"></label></div>` : '').join('')}</div></section>` : '';
  return `<div class="row sp"><h2>Products</h2>${S.pop || role == 'owner' ? '' : '<button class="go" data-a="popen">+ Add product</button>'}</div>${S.pop ? form : ''}${labs}<section class="card"><label>Search saved products<input id="pq" placeholder="Brand, article, colour or category" value="${esc(S.pq || '')}"></label><p class="dim" style="padding-top:10px">${all.length} products${all.length > 60 ? '. The newest 60 are shown. Type to find others.' : ''}</p>${G.map(K => { const k = K[0]; return `<div class="row sp" style="padding:12px 0;border-bottom:1px solid var(--line)"><span style="flex:1 1 200px"><b>${esc(nm(k))}</b> ${esc(k.col)}<br><span class="dim">${esc(k.sub)}, sizes ${K.map(x => esc(x.size)).join(', ')}</span></span><span class="n">${rs(k.price)}<br><s class="dim">${rs(k.mrp)}</s></span>${role == 'owner' ? '' : `<span class="row">${[['s', 'Add stock'], ['p', 'New price'], ['c', 'Correct count']].map(([x, t]) => `<button data-a="edo" data-k="${x}" data-v="${k.pid}">${t}</button>`).join('')}<button data-a="plab" data-v="${k.pid}">Labels</button></span>`}</div>${S.ed?.id == k.pid && role != 'owner' ? edf(K) : ''}`; }).join('') || '<p class="dim">Nothing found.</p>'}</section>`;
},
stock(){const f=S.f,D=CATS,o=(L,v,t)=>`<option value="">${t}</option>`+L.map(x=>`<option value="${esc(x)}" ${x==v?'selected':''}>${esc(x)}</option>`).join('');
 const cs=f.d?Object.keys(D[f.d]):[],ss=f.d&&f.c?D[f.d][f.c]:[];const q=k=>k.q;
 const L=SKU.filter(k=>!k.nw).filter(k=>{const[d,c]=catOf(k.sub);return(!f.d||d==f.d)&&(!f.c||c==f.c)&&(!f.s||k.sub==f.s)&&(!f.b||k.brand==f.b)&&(!f.size||k.size==f.size)&&(nm(k)+' '+k.col).toLowerCase().includes(f.q.toLowerCase())}),G=groups(L).sort((a,b)=>nm(a[0]).localeCompare(nm(b[0]),undefined,{numeric:true}));
 if(!ready.products)return wait;return`<div class="row sp"><h2>Stock</h2>${role=='owner'?'<button data-a="sx">Stock for Excel</button>':''}</div><section class="card f"><label>Brand<select id="f_b">${o(uniq("brand").map(u=>u[0]),f.b,"All")}</select></label><label>Department<select id="f_d">${o(Object.keys(D),f.d,'All')}</select></label><label>Category<select id="f_c" ${f.d?'':'disabled'}>${o(cs,f.c,'All')}</select></label><label>Sub-category<select id="f_s" ${f.c?'':'disabled'}>${o(ss,f.s,'All')}</select></label><label>Size<select id="f_size">${o([...new Set(SKU.map(k=>k.size))].sort((a,b)=>sizeNo(a)-sizeNo(b)),f.size,'All')}</select></label><label>Article or colour<input id="f_q" value="${esc(f.q)}"></label></section>
 <section class="card"><p><b>${L.reduce((a,k)=>a+q(k),0)}</b> pieces found${G.length>150?'. The first 150 products are shown. Use the filters to see others.':''}</p>${G.slice(0,150).map(K=>{const k=K[0];return`<div style="padding:12px 0;border-bottom:1px solid var(--line)" class="stack2"><div class="row sp"><span><b>${esc(nm(k))}</b> ${esc(k.col)}<br><span class="dim">${esc(catOf(k.sub)[1])}, ${esc(k.sub)}</span></span><span class="n">${K.reduce((a,x)=>a+q(x),0)} pcs<br><span class="dim">${rs(k.price)}</span></span></div><div class="row">${K.map(x=>`<span class="sz ${q(x)<0?'m':q(x)?'':'z'}"><small>${esc(x.size)}</small>${q(x)}</span>`).join('')}</div></div>`}).join('')||'<p class="dim">Nothing found.</p>'}</section>`},
sales() {
  const d = DAY || D0;
  return `<h2>Today's sale</h2>${kpis(d)}${catBars(d)}<section class="card stack2"><h3>Today's bills</h3>${BILLS.map(billRow).join('') || '<p class="dim">No bill yet today.</p>'}</section>`;
},
month() {
  const m = S.mo || months()[0], { wait: w, L } = monthDays(m), t = addDays(L), M = Math.max(1, ...L.map(tot));
  return `<div class="row sp"><h2>Monthly sales</h2>${monthPick(m)}</div>${w ? wait : ''}${kpis(t).replace('</section>', `<div><span class="dim">Average for a day</span><b>${rs(Math.round(tot(t) / Math.max(1, L.length)))}</b></div></section>`)}${catBars(t)}
 <section class="card"><h3>Day by day</h3><p class="dim">Tap a day to see its details and bills.</p>${L.map(d => `<button data-a="day" data-v="${d.day}" aria-expanded="${S.dy == d.day}" class="st day"><span>${d.day == today() ? '<b>Today</b>' : dName(d.day)}<br><span class="dim">${d.n || 0} bills${d.can ? ', ' + d.can + ' cancelled' : ''}</span></span><span class="bar" style="width:${Math.max(0, tot(d) / M * 100)}%"></span><b class="n">${rs(tot(d))}</b></button>${S.dy == d.day ? `<div class="stack2" style="padding:12px 0 18px"><p>Cash ${rs(cash(d))}, UPI ${rs(d.UPI || 0)}, Card ${rs(d.Card || 0)}${d.ret?.n ? `. Returns: ${d.ret.n}, given back ${rs(d.ret.m)}` : ''}${d.ret?.ex ? `. Exchanges: ${d.ret.ex}` : ''}${d.ds ? `. Bargain given: ${rs(d.ds)}` : ''}</p>${S.dyb ? (S.dyb.b.map(billRow).join('') + (S.dyb.r.length ? '<h3>Returns and exchanges</h3>' + S.dyb.r.map(retRow).join('') : '')) : wait}</div>` : ''}`).join('') || '<p class="dim">No sale in this month.</p>'}</section>`;
},
gstr() {
  const m = S.mo || months()[0], { wait: w, L } = monthDays(m), t = addDays(L), R = gstRows(t), f = n => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), X = [...L].reverse().filter(d => d.first);
  return `<div class="row sp"><h2>GST report</h2>${monthPick(m)}</div>${w ? wait : ''}<section class="card kp"><div><span class="dim">Sale after returns</span><b>${rs(tot(t))}</b></div><div><span class="dim">Taxable value</span><b>${rs(r2(R.reduce((a, x) => a + x.v, 0)))}</b></div><div><span class="dim">Total GST</span><b>${rs(r2(R.reduce((a, x) => a + x.t, 0)))}</b></div><div><span class="dim">Bills</span><b>${t.n || 0}</b></div><div><span class="dim">Cancelled</span><b>${t.can || 0}</b></div><div><span class="dim">Returns</span><b>${t.ret?.n || 0}</b></div></section>
 <section class="card stack2">${X.length ? `<p>Bill numbers: <b>${esc(X[0].first)}</b> to <b>${esc(X.at(-1).last)}</b></p>` : ''}<h3>GST and HSN wise, after returns</h3><table class="stack"><thead><tr><th>GST</th><th>HSN</th><th class="n">Pieces</th><th class="n">Value</th><th class="n">CGST</th><th class="n">SGST</th><th class="n">Total</th></tr></thead><tbody>${R.map(x => `<tr><td data-l="GST"><b>${x.r}%</b></td><td data-l="HSN">${esc(x.h)}</td><td class="n" data-l="Pieces">${x.q}</td><td class="n" data-l="Value">${f(x.v)}</td><td class="n" data-l="CGST">${f(x.t / 2)}</td><td class="n" data-l="SGST">${f(x.t / 2)}</td><td class="n" data-l="Total">${f(x.v + x.t)}</td></tr>`).join('')}</tbody></table><div class="row"><button class="go" data-a="gx">GST report for Excel</button><button data-a="bx">All bills of the month for Excel</button></div><p class="dim">The accountant must confirm the GST rates and HSN codes. You can change them in Settings.</p></section>`;
},
moves() {
  if (!MOVES) { MOVES = []; MOVES.w = 1; col('moves').orderBy('t', 'desc').limit(150).get().then(L => { MOVES = L; refresh(); }).catch(e => { MOVES = null; bad(e); }); }
  const N = { new: 'New product', add: 'Stock added', price: 'Price changed', fix: 'Count corrected' };
  return `<div class="row sp"><h2>Stock changes</h2><button data-a="mvr">Refresh</button></div><section class="card">${MOVES.w ? wait : MOVES.map(x => `<p style="padding:10px 0;border-bottom:1px solid var(--line)"><b class="${x.k == 'fix' ? 'warn' : ''}">${N[x.k] || ''}</b><br>${esc(x.text)}<br><span class="dim">${esc(x.at)}, ${esc(x.byName)}</span></p>`).join('') || '<p class="dim">Nothing yet.</p>'}</section>`;
},
mast(){return`<h2>Master list</h2><p class="dim">Filled by itself when a new product is saved.${role=='owner'?'':' If a name is spelt wrong, tap Edit. It changes in all products.'}</p>${[['brand','Brands'],['a','Article numbers'],['col','Colours']].map(([f,t])=>{const L=uniq(f);return`<section class="card"><h3>${t} (${L.length})</h3>${L.map(([v,n])=>S.med&&S.med.f==f&&S.med.v==v?`<div class="row" style="padding:8px 0"><input id="mv" style="flex:1 1 140px;width:auto" value="${esc(v)}" aria-label="New name"><button class="go" data-a="msv">Save</button><button data-a="mno">Close</button></div>`:`<div class="row sp" style="padding:6px 0;border-bottom:1px solid var(--line)"><span><b>${esc(v)}</b> <span class="dim">${n} product${n==1?'':'s'}</span></span>${role=='owner'?'':`<button data-a="med" data-f="${f}" data-v="${esc(v)}">Edit</button>`}</div>`).join('')}</section>`}).join('')}`},
des(){const l=DS.l,b=DS.b,ck=(g,k,t)=>`<label class="ck"><input type="checkbox" data-g="${g}" data-k="${k}" ${DS[g][k]?'checked':''}>${t}</label>`,se=(g,k,t,O)=>`<label>${t}<select data-g="${g}" data-k="${k}">${O.map(([v,x])=>`<option value="${v}" ${DS[g][k]==v?'selected':''}>${x}</option>`).join('')}</select></label>`,tx=(g,k,t,n)=>`<label>${t}<input data-g="${g}" data-k="${k}" ${n?'inputmode="numeric"':''} value="${esc(DS[g][k])}"></label>`,SM=[['S','Small'],['M','Medium'],['L','Big']],ta=(k,t)=>`<label>${t}<textarea data-g="b" data-k="${k}" rows="2">${esc(b[k])}</textarea></label>`;
 return`<div class="row sp"><h2>Barcode label</h2></div><div class="two"><section class="card stack2">${se('l','d','Design',[['4','4. Your design: price, MRP cut, Save box'],['1','1. Barcode in the middle'],['2','2. Big size box on the left'],['3','3. Barcode on top']])}<div class="f">${tx('l','w','Width in mm',1)}${tx('l','h','Height in mm',1)}</div><div class="row">${['50x25','50x38','38x25','75x50'].map(x=>`<button data-a="dsz" data-v="${x}">${x}</button>`).join('')}</div><div class="f">${se('l','n','Labels in one row of the roll',[['1','One'],['2','Two side by side']])}${tx('l','gap','Gap between two labels, mm',1)}</div><div class="f">${tx('l','shop','Shop name on label')}<label>Move the print sideways<select data-g="l" data-k="mx">${[[-2,'2 mm left'],[-1.5,'1.5 mm left'],[-1,'1 mm left'],[-.5,'0.5 mm left'],[0,'No move'],[.5,'0.5 mm right'],[1,'1 mm right'],[2,'2 mm right'],[3,'3 mm right']].map(([v,x])=>`<option value="${v}" ${+l.mx==v?'selected':''}>${x}</option>`).join('')}</select></label><label>Move the print up or down<select data-g="l" data-k="my">${[[-1,'1 mm up'],[-.5,'0.5 mm up'],[0,'No move'],[.5,'0.5 mm down'],[1,'1 mm down'],[1.5,'1.5 mm down'],[2,'2 mm down'],[2.5,'2.5 mm down'],[3,'3 mm down'],[3.5,'3.5 mm down']].map(([v,x])=>`<option value="${v}" ${+l.my==v?'selected':''}>${x}</option>`).join('')}</select></label></div><div class="f">${se('l','fs','Size number',SM)}${se('l','fp','Price',SM)}</div><div class="f" style="gap:0 10px">${ck('l','s_shop','Shop name')}${ck('l','s_brand','Brand')}${ck('l','s_art','Article number')}${ck('l','s_col','Colour')}${ck('l','s_cat','Sub-category')}${ck('l','s_num','Barcode number')}${ck('l','s_mrp','MRP')}${ck('l','s_save','You save')}${ck('l','s_tax','Incl. of all taxes')}</div></section><aside class="card stack2"><h3>Your label</h3><div id="pl"></div><p id="plw" class="warn"></p><p class="dim">Size, price and barcode always print. Design 4 always shows MRP cut, Save box and taxes line. Shown bigger than real.</p></aside></div>
 <h2>Customer bill</h2><div class="two"><section class="card stack2">${se('b','w','Bill paper',[['80','80 mm (3 inch)'],['58','58 mm (2 inch)']])}${se('b','len','Bill style',[['s','Short, saves paper'],['n','Long']])}${se('b','pg','Bill page length',[['1','Paper set in the printer'],['2','Same as the bill']])}${tx('b','name','Shop name')}${se('b','fn','Shop name letters',SM)}${tx('b','tag','Line below the shop name')}${ta('addr','Address')}<div class="f">${tx('b','gst','GST number')}${tx('b','tel','Shop phone')}</div>${ta('top','Line below the address (optional)')}${tx('b','upi','Shop UPI ID for the payment QR')}<p class="dim">Type it exactly, like lords@bank. Then scan the QR of a test bill and check that your shop name comes.</p>${ta('terms','Terms and conditions')}${ta('foot','Message at the bottom')}<div class="f" style="gap:0 10px">${ck('b','s_cust','Customer name, mobile')}${ck('b','s_mrp','MRP of each item')}${ck('b','s_qr','Payment QR on Cash and UPI bills')}${ck('b','s_tm','Total MRP')}${ck('b','s_save','You saved')}${ck('b','s_cnt','Total items')}${ck('b','s_pay','Paid by')}${ck('b','s_hsn','HSN code')}${ck('b','s_gst','GST table')}</div></section><aside class="card stack2"><h3>Your bill</h3><div id="pb"></div></aside></div>
 <div class="row"><button class="go" data-a="dsave">Save the designs</button><button data-a="dtest">Print a test label</button><button data-a="dtestb">Print a test bill</button></div>`; },
team() {
  return `<h2>Settings</h2><section class="card stack2"><h3>Manager logins</h3>${STAFF.map(s => `<div class="row sp"><span><b>${esc(s.name)}</b><br><span class="dim">Login ID: ${esc(s.login)}${s.off ? ', stopped' : ''}</span></span><button data-a="soff" data-v="${s.id}">${s.off ? 'Allow again' : 'Stop login'}</button></div>`).join('') || '<p class="dim">No manager login yet. Make one below.</p>'}
 <div class="f"><label>Manager's name<input id="t_n" maxlength="30"></label><label>Login ID<input id="t_i" autocapitalize="none" autocomplete="off" placeholder="like lords"></label><label>Password, 6 or more<input id="t_p" autocomplete="off"></label></div><div><button class="go" data-a="tadd">Make manager login</button></div></section>
 <section class="card stack2"><h3>GST rate and HSN code</h3><p class="dim">Ask your accountant and correct these. A change works for new bills only. "Footwear rule" is 5% while the price without GST is up to ₹2,500, and 18% above that.</p>${Object.keys(CATS).map(d => `<div><b>${esc(d)}</b>${Object.keys(CATS[d]).map(c => `<div class="row" style="padding:6px 0"><span style="flex:1 1 170px">${esc(c)}</span><select data-gc="${esc(c)}" aria-label="GST rate" style="width:150px">${[['auto', 'Footwear rule'], ['0', '0%'], ['5', '5%'], ['12', '12%'], ['18', '18%'], ['28', '28%'], ['40', '40%']].map(([v, t]) => `<option value="${v}" ${GST[c].r == v ? 'selected' : ''}>${t}</option>`).join('')}</select><input data-gh="${esc(c)}" aria-label="HSN code" inputmode="numeric" placeholder="HSN" style="width:100px" value="${esc(GST[c].h)}"></div>`).join('')}</div>`).join('')}<div><button class="go" data-a="gsave">Save GST rates</button></div></section>
 <section class="card stack2"><h3>Change my password</h3><div class="f"><label>Present password<input id="pw0" type="password" autocomplete="current-password"></label><label>New password<input id="pw1" type="password" autocomplete="new-password"></label></div><div><button data-a="pwc">Change password</button></div></section>`;
}
};

// ---- drawing
function draw() {
  dirty = false; if (!role) return;
  if (!see().includes(S.tab)) S.tab = see()[0];
  $('whoami').textContent = role == 'owner' ? 'Owner' : myName; $('net').style.display = navigator.onLine ? 'none' : '';
  $('nav').innerHTML = see().map(t => `<button data-a="tab" data-v="${t}" class="${t == S.tab ? 'on' : ''}">${TABS[t]}</button>`).join('');
  $('app').innerHTML = V[S.tab](); if (S.tab == 'des') pv(); if (S.tab == 'bill' && !S.show) hits(); if (S.tab == 'ret') rhits();
}
const hitRow = (a, k, t) => `<button class="hit" data-a="${a}" data-v="${k.id}"><span>${esc(nm(k))} ${esc(k.col)}, size ${esc(k.size)}</span><span>${rs(k.price)}${t}</span></button>`;
function hits() { const h = $('hits'); if (!h) return; const L = found(S.q); h.innerHTML = S.q.trim().length < 2 ? '' : L.slice(0, 12).map(k => hitRow('add', k, `, stock ${k.q}`)).join('') || '<p class="warn">Not found. Check the label.</p>'; }
function rhits() { const h = $('rhits'); if (!h) return; const L = found(S.rq); h.innerHTML = S.rq.trim().length < 2 ? '' : L.slice(0, 12).map(k => hitRow('rpick', k, '')).join('') || '<p class="warn">Not found. Check the label.</p>'; }
const noStock = k => k.q > 0 ? `Only ${k.q} in stock.` : `No stock (${k.q}). First add the pair in Products, Add stock.`;
function add(id0) {
  const k = cur(id0); if (!k) return say('This barcode is not saved.');
  if (k.id != id0) say('Old price label. The price now is ' + rs(k.price) + '.');
  if (S.show) { S.show = null; draw(); } if (!S.cart.length) S.cid = db().newId();
  const l = S.cart.find(x => cur(x.id)?.id == k.id); if ((l?.q || 0) + 1 > k.q) { S.q = ''; if ($('scan')) { $('scan').value = ''; hits(); $('scan').focus({ preventScroll: true }); } return say(`${nm(k)} ${k.col}, size ${k.size}: ${noStock(k)}`, 8000); }
  l ? l.q++ : S.cart.push({ id: k.id, q: 1 }); S.q = ''; keepCart(); draw(); $('scan')?.focus({ preventScroll: true });
}
async function pick(id) { S.ri = id; S.rb = null; S.rq = ''; S.found = null; draw(); try { const L = await col('bills').where('codes', 'array-contains', id).limit(10).get(); if (S.ri != id) return; S.found = L.filter(b => !b.can && [...b.L, ...(b.X || [])].some(l => l.b == id && l.q > (l.back || 0))); draw(); } catch (e) { S.found = []; draw(); bad(e); } }
function redraw() { const e = document.activeElement, i = e?.id, a = e?.selectionStart; draw(); const n = i && $(i); if (n) { n.focus({ preventScroll: true }); try { n.setSelectionRange(a, a); } catch { } } }
function fillA() { const d = S.pf; if (!S.pop || S.tab != 'prod' || !d.a.trim()) return; const p = [...P.values()].filter(x => !x.nw).sort((a, b) => b.t - a.t).find(x => x.a.toLowerCase() == d.a.trim().toLowerCase() && (!d.brand.trim() || (x.brand || '').toLowerCase() == d.brand.trim().toLowerCase())); if (!p || d.mrp || d.price) return; const [dp, c] = catOf(p.sub); Object.assign(d, { brand: p.brand || '', a: p.a, dp, cat: c, sub: p.sub, mrp: p.mrp, price: p.price, kids: p.grp == 'Kids', grp: SZ[p.grp] ? p.grp : dp == 'Footwear' ? 'Gents' : 'Bags and others' }); redraw(); say('Article found. Category and price filled. Change them if needed.'); }
const bills = () => [...BILLS, ...(S.dyb?.b || []), ...(S.show ? [S.show] : [])];
const reset = () => { S.show = S.ed = S.vb = S.can = S.med = S.rb = S.ri = S.dyb = null; S.dy = 0; S.pop = 0; S.labs = []; };

const A = {
  tab(d) { reset(); S.tab = d.v; draw(); scrollTo(0, 0); if (d.v == 'bill') $('scan')?.focus({ preventScroll: true }); },
  add(d) { add(d.v); }, pay(d) { S.pay = d.v; draw(); }, new() { S.show = null; draw(); $('scan')?.focus(); }, reshow() { printBill(S.show, 1); },
  q(d) { const L = cartLines(), c = S.cart.find(x => cur(x.id)?.id == L[d.i].b), k = cur(c.id); if (d.n > 0 && c.q + 1 > k.q) return say(noStock(k)); c.q += +d.n; S.cart = S.cart.filter(l => l.q > 0); keepCart(); draw(); },
  save() { run(async () => { try { await saveBill(); } catch (e) { if (!e.own) await new Promise(r => setTimeout(r, 1500)); const b = BILLS.find(b => b.cid && b.cid == S.cid); if (!b) throw e; await saveBill(); } }, 'Saving the bill…'); },
  view(d) { S.vb = S.vb == d.v ? null : d.v; S.can = null; draw(); }, rep() { printBill(bills().find(b => b.id == S.vb), 1); },
  cask() { S.can = S.vb; draw(); $('cw').focus(); }, cno() { S.can = null; draw(); },
  cyes() { const w = $('cw').value.trim(), b = bills().find(x => x.id == S.can); if (!w) return say('Type the reason first.'); run(async () => { await cancelBill(b, w); S.can = null; draw(); say('Bill cancelled. Stock is back, and the bill stays in the list.'); }, 'Cancelling…'); },
  rpick(d) { pick(d.v); }, rclr() { S.ri = S.rb = null; S.found = null; draw(); }, rbill(d) { S.rb = S.found.find(b => b.id == d.v); draw(); },
  rfind() { const m = $('rno').value.trim().match(/(?:(\d\d)-?(\d\d)\/)?0*(\d+)$/); if (!m) return say('Type the bill number.'); run(async () => { const fk = m[1] ? +(m[1] + m[2]) : fyKey(), s = await doc('bills/' + billId(fk, +m[3])).get(); if (!s.exists) stop('No bill with this number.'); S.ri = null; S.rb = { id: s.id, ...s.data() }; draw(); $('msg').style.display = 'none'; }, 'Finding the bill…'); },
  ex(d) { back(d, sku(d.v)); }, rt(d) { back(d); },
  popen() { S.pop = 1; S.ed = null; S.labs = []; S.pf = newP(); draw(); scrollTo(0, 0); $('p_brand').focus(); }, pclose() { S.pop = 0; draw(); }, lclose() { S.labs = []; draw(); }, lprint() { printLabels(); },
  plab(d) { S.pop = 0; S.ed = null; S.labs = SKU.filter(x => x.pid == d.v).map(x => [x.id, Math.max(0, x.q)]); draw(); scrollTo(0, 0); },
  psave(b) {
    const d = S.pf, m = money(d.mrp), p = int(d.price), z = zs(d).filter(x => String(d.z[x] || '').trim()).map(x => [x, int(d.z[x])]);
    if (!d.brand.trim()) return say('Type the brand.'); if (!d.a.trim()) return say('Type the article number.'); if (!d.col.trim()) return say('Type the colour.'); if (!(m > 0)) return say('Type the MRP in full rupees.'); if (!(p > 0 && p <= m)) return say('Sales price must be more than 0 and not above MRP.'); if (!z.length || z.some(x => !(x[1] > 0 && x[1] < 1000))) return say('Type the pairs for at least one size, in full numbers.');
    run(async () => { const L = await addStock({ brand: same('brand', d.brand), a: same('a', d.a), col: same('col', d.col), sub: d.sub, grp: d.kids ? 'Kids' : d.grp, mrp: m, price: p }, z.map(([s, n]) => [(d.kids ? 'Kids ' : '') + s, n]), 'new'); after(+b.l ? L : [], L.reduce((a, x) => a + x[1], 0) + ' pairs saved.'); }, 'Saving…');
  },
  edo(d) { S.ed = { id: d.v, k: d.k }; S.labs = []; S.pop = 0; draw(); }, edx() { S.ed = null; draw(); },
  eds() { const p = P.get(S.ed.id), z = [...document.querySelectorAll('[data-es]')].filter(e => e.value.trim()).map(e => [e.dataset.es, int(e.value)]); if (!z.length || z.some(x => !(x[1] > 0 && x[1] < 1000))) return say('Type the pairs for at least one size, in full numbers.'); run(async () => { const L = await addStock(p, z, 'add'); after(L, L.reduce((a, x) => a + x[1], 0) + ' pairs added to stock.'); }, 'Saving…'); },
  edp() { const p = P.get(S.ed.id), id = S.ed.id, m = money($('e_m').value), n = int($('e_p').value); if (!(m > 0 && n > 0 && n <= m)) return say('Check the prices. Sales price cannot be above MRP.'); if (m == p.mrp && n == p.price) return say('The price is the same as before.'); run(async () => { after(await newPrice(id, m, n), 'New price saved: ' + rs(n)); }, 'Saving…'); },
  edc() { const id = S.ed.id, w = $('e_w').value.trim(), L = [...document.querySelectorAll('[data-ec]')].map(e => [e.dataset.ec, int(e.value)]); if (L.some(x => !(x[1] >= 0 && x[1] < 1000))) return say('Type full numbers only.'); if (!w) return say('Type the reason.'); run(async () => { await fixCount(id, L, w); S.ed = null; draw(); say('Count corrected.'); }, 'Saving…'); },
  med(d) { S.med = { f: d.f, v: d.v }; draw(); $('mv').focus(); }, mno() { S.med = null; draw(); },
  msv() { const { f, v } = S.med, n = $('mv').value.trim().replace(/\s+/g, ' '); if (!n) return say('Type the name.'); if (n.toLowerCase() != v.toLowerCase() && uniq(f).some(u => u[0].toLowerCase() == n.toLowerCase())) return say('This name is already in the list.'); run(async () => { await db().batch([...P].filter(([, p]) => p[f] == v).map(([id]) => ['products/' + id, { [f]: n }])); if (f == 'brand' && S.f.b == v) S.f.b = n; S.med = null; draw(); say('Changed in all products.'); }, 'Changing…'); },
  day(d) { const x = +d.v; S.vb = null; if (S.dy == x) { S.dy = 0; return draw(); } S.dy = x; S.dyb = null; draw(); Promise.all(['bills', 'returns'].map(c => col(c).where('day', '==', x).get())).then(([b, r]) => { if (S.dy != x) return; S.dyb = { b: b.sort((p, q) => q.n - p.n), r: r.sort((p, q) => q.t - p.t) }; draw(); }).catch(bad); },
  mvr() { MOVES = null; draw(); },
  gx() { const m = S.mo || months()[0], { L } = monthDays(m), t = addDays(L), R = gstRows(t), X = [...L].reverse(); save(`Lords GST ${m}.csv`, csv([[DS.b.name, DS.b.gst, mName(m)], [], ['GST and HSN wise, after returns'], ['GST %', 'HSN', 'Pieces', 'Taxable value', 'CGST', 'SGST', 'Total'], ...R.map(x => [x.r, x.h, x.q, x.v, r2(x.t / 2), r2(x.t / 2), r2(x.v + x.t)]), [], ['Day by day'], ['Date', 'First bill', 'Last bill', 'Bills', 'Cancelled', 'Cash', 'UPI', 'Card', 'Returns', 'Given back', 'Net sale'], ...X.map(d => [String(d.day).replace(/(....)(..)(..)/, '$3/$2/$1'), d.first, d.last, d.n || 0, d.can || 0, d.Cash || 0, d.UPI || 0, d.Card || 0, d.ret?.n || 0, d.ret?.m || 0, tot(d)])])); },
  bx() { const m = S.mo || months()[0]; run(async () => { const B = (await col('bills').where('m', '==', m).get()).sort((a, b) => a.n - b.n), R = (await col('returns').where('m', '==', m).get()).sort((a, b) => a.t - b.t), row = (no, at, by, st, c, l) => { const a = l.price * l.q, v = r2(a * 100 / (100 + l.r)); return [no, at, by, st, c.cn || '', c.mob || '', l.b, l.brand, l.a, l.col, l.size, l.sub, l.h, l.q, l.mrp, l.price, a, l.r, v, r2(a - v), l.lp || l.price]; }; save(`Lords bills ${m}.csv`, csv([['Bill no', 'Date', 'Paid by', 'Status', 'Customer', 'Mobile', 'Barcode', 'Brand', 'Article', 'Colour', 'Size', 'Sub-category', 'HSN', 'Qty', 'MRP', 'Rate', 'Amount', 'GST %', 'Taxable value', 'GST', 'Price before bargain'], ...B.flatMap(b => b.L.map(l => row(b.no, b.at, b.pay, b.can ? 'Cancelled: ' + b.can : 'Sale', b, l))), ...R.map(r => row(r.no, r.at, r.k == 'ret' ? 'Cash' : '', (r.k == 'ret' ? 'Return' : r.text) + (r.nb ? ', without bill' : ', bill ' + r.bill), {}, r.one))])); say(B.length + ' bills are in the file.'); }, 'Making the file…'); },
  sx() { save(`Lords stock ${today()}.csv`, csv([['Barcode', 'Brand', 'Article', 'Colour', 'Size', 'Category', 'Sub-category', 'MRP', 'Sales price', 'Stock'], ...SKU.filter(k => !k.nw).map(k => [k.id, k.brand, k.a, k.col, k.size, catOf(k.sub)[1], k.sub, k.mrp, k.price, k.q])])); },
  dsz(d) { [DS.l.w, DS.l.h] = d.v.split('x').map(Number); draw(); }, dsave() { if (DS.b.upi.trim() && !upiOk(DS.b.upi)) return say('The UPI ID is not correct. It looks like name@bank.'); run(async () => { await doc('settings/design').set(DS); say('Designs saved.'); }, 'Saving…'); },
  dtest() { print(`<div class="lrow" style="height:${DS.l.h}mm;gap:${DS.l.gap}mm">${label(demoItem()).repeat(DS.l.n == '2' ? 2 : 1)}</div>`, DS.l.n == '2' ? DS.l.w * 2 + +DS.l.gap : DS.l.w, DS.l.h, 'plab'); }, dtestb() { printBill(demoBill()); },
  tadd() { const n = $('t_n').value.trim(), i = $('t_i').value.trim().toLowerCase(), p = $('t_p').value; if (!n) return say('Type the manager\'s name.'); if (!/^[a-z0-9._-]{3,20}$/.test(i)) return say('Login ID: 3 to 20 small letters or numbers, without space.'); if (p.length < 6) return say('The password needs at least 6 letters or numbers.'); run(async () => { const uid = await DB.addLogin(i, p); await doc('staff/' + uid).set({ name: n, login: i, role: 'manager', off: false }); document.activeElement?.blur(); draw(); say('Login made. ID: ' + i); }, 'Making the login…'); },
  soff(d) { const s = STAFF.find(x => x.id == d.v); run(async () => { await doc('staff/' + s.id).update({ off: !s.off }); say(s.off ? 'Login allowed again.' : 'Login stopped.'); }); },
  gsave() { const c = {}; document.querySelectorAll('[data-gc]').forEach(e => c[e.dataset.gc] = { r: e.value, h: '' }); let ok = true; document.querySelectorAll('[data-gh]').forEach(e => { const v = e.value.trim(); if (v && !/^\d{2,8}$/.test(v)) ok = false; c[e.dataset.gh].h = v; }); if (!ok) return say('An HSN code has only numbers, 2 to 8 digits.'); run(async () => { await doc('settings/gst').set({ c }); say('GST rates saved. They work from the next bill.'); }, 'Saving…'); },
  pwc() { const a = $('pw0').value, b = $('pw1').value; if (b.length < 6) return say('The new password needs at least 6 letters or numbers.'); run(async () => { await DB.changePassword(a, b); $('pw0').value = $('pw1').value = ''; say('Password changed.'); }); },
  out() { DB.logout(); }
};
function back(d, to) { const b = S.rb, l = b ? [...b.L, ...(b.X || [])][d.i] : line(sku(S.ri), 1); run(async () => { const r = await giveBack(l, b, to); S.ri = S.rb = null; S.found = null; draw(); scrollTo(0, 0); say(r.k == 'ex' ? 'Exchange saved. Stock of both sizes corrected.' : `Return saved. Give ${rs(r.amt)} cash to the customer.`, 8000); }, 'Saving…'); }
function after(labs, t) { S.ed = null; S.pop = 0; S.pq = ''; S.labs = labs; const go = n => { if (labs.every(([i]) => sku(i)) || n > 25) { draw(); scrollTo(0, 0); } else setTimeout(() => go(n + 1), 120); }; go(0); say(t); if (labs.length) setTimeout(() => S.labs.length && printLabels(), 700); }

// ---- typing and tapping
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled && !busy) A[b.dataset.a](b.dataset); });
document.addEventListener('focusout', () => setTimeout(() => { if (dirty) refresh(); }, 150));
const setd = t => { const { g, k } = t.dataset; let v = t.type == 'checkbox' ? +t.checked : t.value; if (g == 'l' && 'whgap'.includes(k) && k != 'p') { v = +v; if (k == 'gap' ? !(v >= 0 && v <= 20) : !(v >= (k == 'w' ? 30 : 15) && v <= 110)) return; } DS[g][k] = v; pv(); };
document.addEventListener('change', e => {
  const t = e.target, i = t.id; if (t.dataset.g) return setd(t);
  if (i == 'mo') { S.mo = +t.value; S.dy = 0; S.dyb = S.vb = null; draw(); } else if (i == 'p_kids') { S.pf.kids = t.checked; S.pf.z = {}; draw(); } else if (i == 'p_a' || i == 'p_brand') setTimeout(fillA, 30); // after the cursor has moved to the next box
  else if (i.startsWith('f_') && i != 'f_q') { const k = i.slice(2); S.f[k] = t.value; if (k == 'd') S.f.c = S.f.s = ''; if (k == 'c') S.f.s = ''; draw(); }
  else if (i.startsWith('p_') && t.tagName == 'SELECT') { const d = S.pf, k = i.slice(2), was = zs(d).join(); d[k] = t.value; if (k == 'dp') d.cat = Object.keys(CATS[d.dp])[0]; if (k == 'dp' || k == 'cat') { d.sub = CATS[d.dp][d.cat][0]; d.kids = d.cat == "Kids' Footwear"; } if (k == 'dp') d.grp = d.dp == 'Footwear' ? 'Gents' : 'Bags and others'; if (k == 'cat' && /Women/.test(d.cat)) d.grp = 'Ladies'; if (zs(d).join() != was) d.z = {}; draw(); $(i).focus({ preventScroll: true }); }
});
document.addEventListener('input', e => {
  const t = e.target, i = t.id; if (t.dataset.g) return setd(t);
  if (t.dataset.np) {
    const m = t.value.match(/(\d{13})$/), c = S.cart.find(x => cur(x.id)?.id == t.dataset.np); if (!c) return;
    if (m && BY.has(m[1])) { c.np = t.value.slice(0, -13); draw(); return add(m[1]); } // the scanner was used while the cursor was in the price box
    c.np = t.value.replace(/\D/g, ''); return redraw();
  }
  const re = () => { const p = t.selectionStart; draw(); const n = $(i); n.focus(); n.setSelectionRange(p, p); };
  if (t.dataset.ln) S.labs[t.dataset.ln][1] = int(t.value) || 0;
  else if (i == 'scan') { S.q = t.value; const v = t.value.trim(); BY.has(v) ? add(v) : hits(); } else if (i == 'rs') { S.rq = t.value; const v = t.value.trim(); BY.has(v) ? pick(v) : rhits(); }
  else if (i == 'got') { const c = t.value - sum(cartLines()).t; $('chg').textContent = !t.value ? 'Change to give: ₹0' : c < 0 ? 'Still to take: ' + rs(-c) : 'Change to give: ' + rs(c); }
  else if (i == 'f_q') { S.f.q = t.value; re(); } else if (i == 'pq') { S.pq = t.value; re(); } else if (i == 'c_mob') S.mob = t.value; else if (i == 'c_name') S.cname = t.value;
  else if (i.startsWith('z_')) S.pf.z[i.slice(2)] = t.value; else if (i.startsWith('p_') && t.tagName == 'INPUT') S.pf[i.slice(2)] = t.value;
});
document.addEventListener('keydown', e => {
  const i = e.target.id; if (e.key != 'Enter') return;
  if (e.target.dataset.np) return $('scan').focus();
  if (i == 'scan') { const L = found(S.q); if (L.length == 1) add(L[0].id); } else if (i == 'rs') { const L = found(S.rq); if (L.length == 1) pick(L[0].id); } else if (i == 'rno') A.rfind();
});
addEventListener('online', refresh); addEventListener('offline', () => { say('No internet. Billing is stopped.', 8000); draw(); });
window.dnBack = () => { if (!role || S.tab == see()[0]) return false; A.tab({ v: see()[0] }); return true; };

// ---- login
const gate = x => { for (const i of ['load', 'setup', 'login', 'main']) $(i).hidden = i != x; };
const form = (id, fn) => $(id).addEventListener('submit', e => { e.preventDefault(); if (busy) return; busy = true; const m = $(id).querySelector('.warn'); m.textContent = 'Please wait…'; fn().then(() => m.textContent = '', x => { console.warn(x); m.textContent = why(x); }).finally(() => busy = false); });
form('setupf', async () => { if ($('su2').value != $('su1').value) stop('The two passwords are not the same.'); await DB.claim($('sue').value, $('su1').value); });
form('loginf', async () => { await DB.login($('li').value, $('lp').value); $('lp').value = ''; });
$('fpw').onclick = () => { const e = $('li').value.trim(); if (!e.includes('@')) return say('Owner: type your email first. Manager: ask the owner for a new login.'); DB.reset(e).then(() => say('If this email is the owner\'s, a link to change the password is sent to it.', 9000), x => say(why(x))); };
DB.init.then(() => DB.onAuth(async u => {
  stops.forEach(f => f()); dayStops.forEach(f => f()); stops = []; dayStops = []; role = null; HIST = {}; MOVES = null;
  try {
    const o = await DB.owner();
    if (!u) return gate(o ? 'login' : 'setup');
    if (o?.uid == u.uid) { role = 'owner'; myName = 'Owner'; }
    else { const s = await doc('staff/' + u.uid).get(); if (!s.exists || s.data().off) { await DB.logout(); gate('login'); return say('This login is not allowed. Ask the owner.', 9000); } role = 'manager'; myName = s.data().name; }
    S = fresh(); if (role == 'manager') try { const c = JSON.parse(localStorage.getItem('lords-cart')); if (c) { S.cart = c.c; S.cid = c.id; } } catch { }
    gate('main'); subscribe(); draw();
  } catch (e) { console.warn(e); $('loadt').textContent = why(e); gate('load'); $('again').hidden = false; }
})).catch(e => { console.warn(e); $('loadt').textContent = 'Could not open. Check the internet and try again.'; $('again').hidden = false; });
$('again').onclick = () => location.reload();

// ---- web only: move to a new version by itself, but never in the middle of work
if (window.WEBVER) {
  $('ver').textContent = 'Version ' + window.WEBVER;
  const go = v => { try { if (sessionStorage.up == v) return; sessionStorage.up = v; } catch { return; } location.replace('./?v=' + v); };
  const look = async () => {
    try {
      const r = await fetch('version.txt?t=' + Date.now(), { cache: 'no-store' }), v = r.ok ? (await r.text()).trim() : ''; if (!/^[\d.]+$/.test(v) || v == window.WEBVER) return;
      const e = document.activeElement, work = busy || S.cart.length || S.pop || S.ed || S.labs.length || S.can || S.med || S.rb || S.ri || S.tab == 'des' || S.tab == 'team' || (e && /INPUT|TEXTAREA/.test(e.tagName) && e.value);
      if (!work) go(v);
    } catch { }
  };
  look(); setInterval(look, 120000);
}
}
