'use strict';
(() => {
const $ = s => document.querySelector(s);
const SESSION = 'eco-portal';
const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let cfg = null;

/* ---------- Acceso: la configuración viaja cifrada (AES-GCM + PBKDF2) ---------- */
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function unlock(user, pass) {
  const v = window.ECO_VAULT;
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(user.trim().toLowerCase() + '\n' + pass), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({name:'PBKDF2', hash:'SHA-256', salt:b64(v.salt), iterations:v.iter}, base, {name:'AES-GCM', length:256}, false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({name:'AES-GCM', iv:b64(v.iv)}, key, b64(v.data));
  return JSON.parse(new TextDecoder().decode(plain));
}
$('#peek').addEventListener('click', e => {
  const p = $('#pass'), show = p.type === 'password';
  p.type = show ? 'text' : 'password';
  e.target.textContent = show ? 'Ocultar' : 'Ver';
  e.target.setAttribute('aria-pressed', show);
});
$('#form').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('#enter'); btn.disabled = true; btn.textContent = 'Entrando…'; $('#error').textContent = '';
  try {
    if (!window.crypto?.subtle) throw new Error('insecure');
    cfg = await unlock($('#user').value, $('#pass').value);
    try { sessionStorage.setItem(SESSION, JSON.stringify(cfg)); } catch {}
    start();
  } catch (err) {
    $('#error').textContent = err.message === 'insecure' ? 'Abre el portal con una dirección https.' : 'El usuario o la contraseña no coinciden. Revísalos e inténtalo de nuevo.';
  } finally { btn.disabled = false; btn.textContent = 'Entrar'; }
});
$('#logout').addEventListener('click', () => {
  try { sessionStorage.removeItem(SESSION); } catch {}
  location.hash = ''; location.reload();
});

/* ---------- Google Sheets en vivo ---------- */
let seq = 0;
function sheet(id, name, range) {
  return new Promise((resolve, reject) => {
    const cb = `ecoData${++seq}`, s = document.createElement('script');
    const done = () => { clearTimeout(t); delete window[cb]; s.remove(); };
    const t = setTimeout(() => { done(); reject(new Error('timeout')); }, 20000);
    window[cb] = r => {
      done();
      if (r.status === 'error') return reject(new Error('sheet'));
      const head = r.table.cols.map(c => c.label);
      resolve(r.table.rows.map(row => Object.fromEntries(head.map((h, i) => {
        const c = row.c[i];
        return [h, c ? (c.v ?? c.f ?? '') : ''];
      }))));
    };
    s.onerror = () => { done(); reject(new Error('network')); };
    s.src = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/gviz/tq?headers=1&sheet=${encodeURIComponent(name)}&range=${range}&tqx=responseHandler:${cb}&_=${Date.now()}`;
    document.head.appendChild(s);
  });
}
function num(x) {
  if (typeof x === 'number') return x;
  const s = String(x ?? '').replace(/[$,\s]/g, '');
  if (!s) return null;
  const n = parseFloat(s);
  return Number.isNaN(n) ? null : s.endsWith('%') ? n / 100 : n;
}
function ymd(x) {
  const m = String(x).match(/^Date\((\d+),(\d+),(\d+)/);
  if (m) return `${m[1]}-${String(+m[2] + 1).padStart(2,'0')}-${m[3].padStart(2,'0')}`;
  const p = String(x).match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?/);
  return p ? [p[1], p[2].padStart(2,'0'), p[3]?.padStart(2,'0')].filter(Boolean).join('-') : String(x);
}

/* ---------- Índice del portal: pestaña "Portal" de la hoja de datos del cierre ----------
   Columnas: seccion (avance | informes | reuniones), periodo (AAAA-MM), id_archivo, tipo, nombre, nota.
   Si falta o falla, el portal usa lo que trae assets/vault.js. */
const MES_ANIO = new RegExp(`(${MESES.join('|')})\\s+(\\d{4})`, 'i');
const periodName = p => { const m = MESES[Number(p.slice(5, 7)) - 1]; return `${m[0].toUpperCase() + m.slice(1)} ${p.slice(0, 4)}`; };
function periodIn(text) {
  const m = String(text ?? '').match(MES_ANIO);
  return m ? `${m[2]}-${String(MESES.indexOf(m[1].toLowerCase()) + 1).padStart(2, '0')}` : '';
}
async function loadIndex() {
  try {
    const raw = await sheet(cfg.cierre.id, 'Portal', 'A1:F1000');
    // Si la pestaña no existe, Google responde con la primera hoja: esas filas no traen id_archivo y se descartan.
    return raw.map(r => ({
      seccion: String(r.seccion ?? '').trim().toLowerCase(), periodo: ymd(r.periodo).slice(0, 7), id: String(r.id_archivo ?? '').trim(),
      type: String(r.tipo || 'PDF').trim(), name: String(r.nombre ?? '').trim(), note: String(r.nota ?? '').trim()
    })).filter(r => /^[\w-]{20,}$/.test(r.id) && /^\d{4}-(0[1-9]|1[0-2])$/.test(r.periodo));
  } catch (e) { console.warn('Sin índice del portal', e); return []; }
}
let indexReady = null;
const portalIndex = () => indexReady ??= loadIndex();

/* ---------- Formato y componentes ---------- */
const nf = new Intl.NumberFormat('es-MX', {maximumFractionDigits:0});
const n0 = v => v == null ? '—' : nf.format(v);
const money = v => v == null ? '—' : '$' + nf.format(v);
const short = v => v == null ? '—' : v >= 1e6 ? `$${(v/1e6).toFixed(2)} M` : v >= 1e3 ? `$${Math.round(v/1e3)} k` : `$${Math.round(v)}`;
const pct = (v, d = 1) => v == null ? '—' : (v * 100).toFixed(d) + ' %';

function kpi(label, value, note = '', tone = '', lead = false) {
  return `<div class="kpi${lead ? ' lead' : ''}"><span>${label}</span><b>${value}</b>${note ? `<small class="${tone}">${note}</small>` : ''}</div>`;
}
function columns(items, fmt, nowLabel) {
  const max = Math.max(1, ...items.map(i => i.value || 0));
  return `<div class="cols${items.length > 14 ? ' dense' : ''}">${items.map(i => `<div class="col${i.label === nowLabel ? ' now' : ''}" title="${esc(i.label)}: ${fmt(i.value)}">
    <em>${i.value ? fmt(i.value) : ''}</em><i style="height:${(i.value || 0) / max * 78}%"></i><span>${esc(i.label)}</span></div>`).join('')}</div>`;
}
function bars(items, fmt, color) {
  if (!items.length) return '<p class="note">Sin datos para este mes.</p>';
  const max = Math.max(...items.map(i => Math.abs(i.value) || 0), 1e-9);
  return `<ul class="rows">${items.map(i => `<li><span>${esc(i.label)}</span><div class="track"><span class="fill" style="width:${Math.abs(i.value) / max * 100}%${(i.color || color) ? `;background:${i.color || color}` : ''}"></span></div><b>${fmt(i.value)}</b></li>`).join('')}</ul>`;
}
const panel = (title, content, note = '') => `<article class="panel"><h3>${title}</h3>${note ? `<p>${note}</p>` : ''}${content}</article>`;
const legend = list => `<div class="legend">${list.map(([t, c]) => `<span style="--c:${c}">${t}</span>`).join('')}</div>`;
function lineChart(labels, series, fmt) {
  const W = 560, H = 230, L = 52, B = 24, max = Math.max(1, ...series.flatMap(s => s.values.filter(v => v != null)));
  const x = i => L + i * (W - L - 8) / Math.max(1, labels.length - 1), y = v => 10 + (H - B - 10) * (1 - v / max);
  return `<svg class="line" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(series.map(s => s.name).join(' contra '))}">
    ${[0, .5, 1].map(f => `<text x="0" y="${y(max*f)+4}">${fmt(max*f)}</text><line x1="${L}" x2="${W}" y1="${y(max*f)}" y2="${y(max*f)}" stroke="#D9DCDA"/>`).join('')}
    ${labels.map((l, i) => (i % 5 === 0) ? `<text x="${x(i)}" y="${H-4}" text-anchor="middle">${l}</text>` : '').join('')}
    ${series.map(s => `<polyline fill="none" stroke="${s.color}" stroke-width="3" stroke-linejoin="round" points="${s.values.map((v, i) => v == null ? '' : `${x(i)},${y(v)}`).join(' ')}"/>`).join('')}
  </svg>${legend(series.map(s => [s.name, s.color]))}`;
}
function failure(el, retry) {
  el.innerHTML = `<div class="state"><h3>No se pudieron cargar los datos</h3><p>Revisa tu conexión. Si sigue igual, pide a la administración que confirme que la hoja de datos esté compartida con el enlace.</p><button type="button">Reintentar</button></div>`;
  el.querySelector('button').onclick = retry;
}
const loading = el => el.innerHTML = '<div class="state">Cargando datos…</div>';

/* ---------- 1. Avance del mes ---------- */
function ring(p) {
  const r = 82, c = 2 * Math.PI * r;
  return `<svg class="ring" viewBox="0 0 200 200" role="img" aria-label="Renovación ${pct(p)}">
    <circle cx="100" cy="100" r="98" fill="none" stroke="#4F9AC4" stroke-width=".6" opacity=".7"/>
    <circle cx="100" cy="100" r="${r}" fill="none" stroke="#26282A" stroke-width="20"/>
    <circle cx="100" cy="100" r="${r}" fill="none" stroke="#DEFC12" stroke-width="20" stroke-dasharray="${c * Math.min(1, p || 0)} ${c}" transform="rotate(-90 100 100)"/>
    <text x="100" y="108" text-anchor="middle" font-size="36">${pct(p)}</text>
    <text x="100" y="132" text-anchor="middle" font-size="13">renovación</text></svg>`;
}
async function avanceDays(id) {
  const raw = await sheet(id, cfg.avance.sheet, 'A1:AF400');
  return raw.filter(r => r.fecha).map(r => ({...r, fecha: ymd(r.fecha)})).sort((a, b) => a.fecha.localeCompare(b.fecha));
}
async function avance() {
  const body = $('#avance-body'); loading(body);
  try {
    const [index, comp] = await Promise.all([
      portalIndex(),
      sheet(cfg.comparativo.id, cfg.comparativo.sheet, 'A1:G32').catch(() => [])
    ]);
    // El mes más reciente que ya tenga días; una hoja recién creada (solo encabezado) se salta.
    const sheets = new Map(index.filter(r => r.seccion === 'avance').map(r => [r.periodo, r.id]));
    const ids = [...new Set([...[...sheets].sort((a, b) => b[0].localeCompare(a[0])).map(r => r[1]), cfg.avance.id])];
    let days = [];
    for (const id of ids) { days = await avanceDays(id); if (days.length) break; }
    if (!days.length) { body.innerHTML = '<div class="state">La hoja del mes todavía no tiene días registrados.</div>'; return; }
    const last = days[days.length - 1];
    const [yy, mm] = last.fecha.split('-').map(Number);
    const mes = MESES[mm - 1], prev = MESES[(mm + 10) % 12], ab = mes.slice(0, 3), pab = prev.slice(0, 3);
    const p = num(last.pct_renovacion_acum), base = num(last[`base_clientes_${pab}_servicio_pagado`]);
    const ren = num(last.renovados_acum), pend = num(last.pendientes_renovar), nuevos = num(last.nuevos_acum);
    const ing = num(last.ingreso_acumulado_mxn);
    const tar = num(last[`tarifa_acum_${ab}`]), tarPrev = num(last[`tarifa_${pab}_mismo_dia`]);
    const dTar = num(last[`tarifa_${ab}_vs_${pab}_pct`]);
    const withClass = days.filter(d => num(d.programados_dia) > 0);
    const cls = withClass[withClass.length - 1];
    const lbl = d => String(Number(d.fecha.slice(8)));
    $('#avance-meta').innerHTML = `<span class="chip"><i></i>Preliminar</span> ${mes[0].toUpperCase() + mes.slice(1)} ${yy}, con datos al ${Number(last.fecha.slice(8))} de ${mes}`;

    // Ingreso acumulado del mes anterior: de su hoja de avance; si no está en el índice, del comparativo histórico.
    const prevId = sheets.get(mm === 1 ? `${yy - 1}-12` : `${yy}-${String(mm - 1).padStart(2, '0')}`);
    const prevDays = prevId ? await avanceDays(prevId).catch(() => []) : [];
    const byDay = list => new Map(list.map(d => [Number(d.fecha.slice(8)), num(d.ingreso_acumulado_mxn)]));
    let prevAcc = byDay(prevDays), trend = '';
    const prevCol = `ingreso_${pab}`, compDays = comp.filter(r => num(r.fecha));
    if (!prevAcc.size && compDays.length && prevCol in compDays[0]) {
      let b = 0;
      prevAcc = new Map(compDays.map(r => [num(r.fecha), b += num(r[prevCol]) || 0]));
    }
    if (prevAcc.size) {
      const now = byDay(days), labels = Array.from({length: Math.max(...prevAcc.keys(), ...now.keys())}, (_, i) => i + 1);
      trend = panel(`Ingreso acumulado frente a ${prev}`, lineChart(labels.map(String), [
        {name: mes, color: '#4B9F9B', values: labels.map(d => now.get(d) ?? null)},
        {name: prev, color: '#6B7073', values: labels.map(d => prevAcc.get(d) ?? null)}], short), 'Mismo día del mes, por fecha de pago.');
    }

    body.innerHTML = `
    <div class="hero">${ring(p)}<div>
      <h3>${n0(ren)} de ${n0(base)} afiliados de ${prev} ya renovaron ${mes}</h3>
      <p>Faltan ${n0(pend)} por renovar. Además, ${n0(nuevos)} afiliados nuevos o que regresan ya pagaron ${mes}.</p></div></div>
    <div class="kpis">
      ${kpi('Ingreso cobrado en el mes', money(ing), 'Por fecha de pago', '', true)}
      ${kpi(`Afiliados pagados de ${mes}`, n0(num(last[`clientes_pagados_${ab}_acum`])), `${n0(ren)} renovados y ${n0(nuevos)} nuevos`)}
      ${tar != null ? kpi('Tarifa promedio por afiliado', money(tar), dTar == null ? '' : `${dTar > 0 ? '▲' : '▼'} ${pct(Math.abs(dTar))} vs ${money(tarPrev)} en ${prev}`, dTar >= 0 ? 'good' : 'bad') : ''}
      ${cls ? kpi('Ausentismo del último día de clase', pct(num(cls.ausentismo_pct_dia)), `${n0(num(cls.asistieron_con_clase_dia))} de ${n0(num(cls.programados_dia))} asistieron el día ${lbl(cls)}`) : ''}
    </div>
    <div class="grid">
      ${panel('Ingreso por día', columns(days.map(d => ({label: lbl(d), value: num(d.ingreso_dia_mxn)})), short, lbl(last)), 'Todos los conceptos, en pesos.')}
      ${trend}
      ${panel('Renovación acumulada', columns(days.map(d => ({label: lbl(d), value: num(d.pct_renovacion_acum)})), v => Math.round(v * 100) + '%', lbl(last)), `Porcentaje de la base de ${prev} que ya pagó ${mes}.`)}
      ${withClass.length ? panel('Asistencia a clases', attendance(withClass, lbl) + legend([['Programados','#D9DCDA'],['Asistieron','#4B9F9B']]), mes === 'diciembre' && yy === 2026 ? 'Del 1 al 9 de diciembre se cuenta por registro, sin ventana de horario. Desde el 10, por cliente y dentro del horario de su clase.' : 'Por cliente y dentro del horario de su clase.') : ''}
    </div>
    <details><summary>Ver detalle por día</summary><div class="scroll"><table><thead><tr><th>Día</th><th>Ingreso</th><th>Acumulado</th><th>Renovación</th><th>Pendientes</th><th>Programados</th><th>Asistieron</th><th>Ausentismo</th></tr></thead><tbody>
      ${days.map(d => `<tr><td>${lbl(d)} ${esc(d.dia_semana)}</td><td>${money(num(d.ingreso_dia_mxn))}</td><td>${money(num(d.ingreso_acumulado_mxn))}</td><td>${pct(num(d.pct_renovacion_acum))}</td><td>${n0(num(d.pendientes_renovar))}</td><td>${n0(num(d.programados_dia))}</td><td>${n0(num(d.asistieron_con_clase_dia))}</td><td>${num(d.programados_dia) > 0 ? pct(num(d.ausentismo_pct_dia)) : '—'}</td></tr>`).join('')}
    </tbody></table></div></details>`;
    body.querySelectorAll('.cols').forEach(c => c.scrollLeft = c.scrollWidth);
  } catch (e) { console.error(e); failure(body, avance); }
}
function attendance(days, lbl) {
  const max = Math.max(...days.map(d => num(d.programados_dia) || 0), 1);
  return `<div class="cols${days.length > 14 ? ' dense' : ''}">${days.map(d => {
    const a = num(d.asistieron_con_clase_dia) || 0, p = num(d.programados_dia) || 0;
    return `<div class="col now" title="Día ${lbl(d)}: ${a} de ${p}"><em>${Math.round(a / p * 100)}%</em><div class="pair"><i style="--h:${p / max * 100}%;background:#D9DCDA"></i><i style="--h:${a / max * 100}%;background:#4B9F9B"></i></div><span>${lbl(d)}</span></div>`;
  }).join('')}</div>`;
}

/* ---------- 2. Cierre de mes ---------- */
const TABS = ['Resumen','Afiliados','Ingresos','Ticket y pagos','Disciplinas','Comunidad y asistencia'];
const NAMES = {Ninos:'Niños', Natacion:'Natación', Futbol:'Fútbol', Inscripcion:'Inscripción', 'Certificado medico':'Certificado médico'};
const nice = s => NAMES[s] || s;
let rows = [], tab = 0, month = '';

const one = (sec, ind, m = month, dim) => {
  const r = rows.find(r => r.periodo === m && r.seccion === sec && r.indicador === ind && (dim === undefined || r.dimension === dim));
  return r ? num(r.valor) : null;
};
const many = (sec, ind, m = month) => rows.filter(r => r.periodo === m && r.seccion === sec && r.indicador === ind)
  .map(r => ({label: nice(r.dimension), value: num(r.valor), dim: r.dimension, sub: r}));
const periods = () => [...new Set(rows.map(r => r.periodo))].filter(p => /^\d{4}-\d{2}$/.test(p)).sort();
const mName = p => MESES[Number(p.slice(5)) - 1];
const mShort = p => mName(p).slice(0, 3);
const series = (sec, ind) => periods().filter(p => p <= month).map(p => ({label: mShort(p), value: one(sec, ind, p)}));
const prevOf = () => periods()[periods().indexOf(month) - 1];

function delta(sec, ind, fmt, {goodUp = true, points = false} = {}) {
  const p = prevOf(), a = one(sec, ind), b = p ? one(sec, ind, p) : null;
  if (a == null || b == null || (!points && !b)) return ['Sin mes previo para comparar', ''];
  const d = points ? (a - b) * 100 : (a - b) / b * 100;
  const tone = Math.abs(d) < .05 ? '' : (d > 0) === goodUp ? 'good' : 'bad';
  return [`${d > 0 ? '▲' : d < 0 ? '▼' : ''} ${Math.abs(d).toFixed(1)}${points ? ' pp' : ' %'} vs ${mName(p)}`, tone];
}
const card = (label, sec, ind, fmt, opts, lead) => {
  const v = one(sec, ind);
  const [t, tone] = delta(sec, ind, fmt, opts);
  return kpi(label, fmt(v), v == null ? 'Sin dato este mes' : t, v == null ? '' : tone, lead);
};
const trendPanel = (title, sec, ind, fmt, note) => panel(title, columns(series(sec, ind), fmt, mShort(month)), note);

const VIEWS = [
  () => `<div class="kpis">
      ${card('Afiliados al cierre','Afiliados','Afiliados cierre', n0, {}, true)}
      ${card('Ingreso cobrado','Ingresos','Ingreso cobrado', short)}
      ${card('Churn real','Afiliados','Churn real', v => pct(v), {goodUp:false, points:true})}
      ${card('Asistencia a clases','Asistencia','Asistencia del mes', v => pct(v), {points:true})}
      ${card('Ticket por afiliado','Ticket','Ticket por afiliado', money)}
    </div><div class="grid">
      ${trendPanel('Afiliados al cierre','Afiliados','Afiliados cierre', n0, 'Por mes de servicio.')}
      ${trendPanel('Ingreso cobrado','Ingresos','Ingreso cobrado', short, 'Por mes de pago.')}
    </div>`,
  () => `<div class="kpis">
      ${card('Altas','Afiliados','Altas', n0, {}, true)}
      ${card('Reingresos','Afiliados','Reingresos', n0)}
      ${card('Bajas','Afiliados','Bajas', n0, {goodUp:false})}
      ${card('Cambios de registro (no son baja)','Afiliados','Cambios de registro', n0, {goodUp:false})}
    </div><div class="grid">
      ${trendPanel('Bajas por mes','Afiliados','Bajas', n0)}
      ${panel('Bajas según uso del club', bars(many('Afiliados','Bajas por uso'), n0, '#E0675E'), 'Uso: clases asistidas frente a programadas el mes anterior.')}
      ${panel('Churn según uso', bars([
        {label:'Sin uso o bajo', value: one('Afiliados','Churn con uso bajo o nulo'), color:'#E0675E'},
        {label:'Medio o alto', value: one('Afiliados','Churn con uso medio o alto')}].filter(i => i.value != null), v => pct(v)))}
      ${trendPanel('Churn real','Afiliados','Churn real', v => pct(v), 'Bajas entre la base del mes anterior.')}
    </div>`,
  () => `<div class="kpis">
      ${card('Ingreso cobrado','Ingresos','Ingreso cobrado', money, {}, true)}
      ${card('Entradas de titulares','Ingresos','Entradas de titulares', short)}
      ${card('Salidas de titulares','Ingresos','Salidas de titulares', short, {goodUp:false})}
      ${month.endsWith('-07') && one('Ingresos','Preventa abr-jun') != null ? kpi('Preventa abril a junio', short(one('Ingresos','Preventa abr-jun')), 'Aparte del ingreso mensual') : ''}
    </div><div class="grid">
      ${panel('Ingreso por concepto', bars(many('Ingresos','Concepto').sort((a,b) => b.value - a.value), money), 'Por mes de pago.')}
      ${trendPanel('Ingreso cobrado','Ingresos','Ingreso cobrado', short, 'Por mes de pago.')}
    </div>`,
  () => {
    const ef = one('Metodos','Efectivo'), tj = one('Metodos','Tarjeta');
    const share = ef != null && tj != null ? [{label:'Tarjeta', value:tj}, {label:'Efectivo', value:ef, color:'#9E4F86'}, {label:'Otros', value:Math.max(0, 1 - ef - tj), color:'#4F9AC4'}] : [];
    return `<div class="kpis">
      ${card('Ticket por afiliado','Ticket','Ticket por afiliado', money, {}, true)}
      ${card('Disciplinas por afiliado','Ticket','Disciplinas por afiliado', v => v == null ? '—' : v.toFixed(2))}
      ${card('Pagos con total $0','Metodos','Pagos con total 0', n0, {goodUp:false})}
      ${card('Monto en efectivo','Metodos','Monto en efectivo', short, {goodUp:false})}
    </div><div class="grid">
      ${trendPanel('Ticket por afiliado','Ticket','Ticket por afiliado', money, 'Mensualidad asignada entre afiliados.')}
      ${panel('Métodos de pago', bars(share, v => pct(v, 0)), 'Porcentaje del número de pagos. “Otros” agrupa mixto, condonado y el resto.')}
      ${panel('Cobros en $0 por tipo de cliente', bars(many('Metodos','Cobros en 0'), n0, '#E0675E'))}
    </div>`;
  },
  () => `<div class="grid">
      ${panel('Ingreso por disciplina', bars(many('Disciplinas','Ingreso por disciplina').sort((a,b) => b.value - a.value), money), 'Mensualidad por mes de pago.')}
      ${trendPanel('Afiliados con natación','Disciplinas','Afiliados por disciplina', n0)}
      ${trendPanel('Ingreso de natación por afiliado','Disciplinas','Ingreso natacion por afiliado', money)}
    </div>`,
  () => {
    const reg = many('Comunidad','Registros con horario').filter(r => !['Matutino','Vespertino'].includes(r.dim));
    const slots = many('Asistencia','Ausentismo por franja').map(r => ({...r, color: r.value >= .4 ? '#E0675E' : '#4B9F9B'}));
    return `<div class="kpis">
      ${card('Asistencia a clases','Asistencia','Asistencia del mes', v => pct(v), {points:true}, true)}
      ${card('Pagan y no asisten','Asistencia','Pagan y no asisten', n0, {goodUp:false})}
      ${card('Asisten sin pagar','Asistencia','Asisten sin pagar', n0, {goodUp:false})}
    </div><div class="grid">
      ${panel('Registros con horario por edad', bars(reg, n0, '#9E4F86'), 'Son registros con horario vigente, no afiliados.')}
      ${panel('Inscritos sin asistir, por franja', bars(slots, v => pct(v, 0)), 'En coral, las franjas con 40 % o más.')}
    </div>${month >= '2026-09' && month <= '2026-11' ? '<p class="note">Septiembre a noviembre: asistencia calculada por registro, sin ventana de horario.</p>' : month === '2026-12' ? '<p class="note">Diciembre: del 1 al 9 la asistencia se calcula por registro, sin ventana de horario; desde el 10, por cliente y dentro del horario de su clase.</p>' : ''}`;
  }
];
function paint() {
  $('#tabs').innerHTML = TABS.map((t, i) => `<button type="button" role="tab" aria-selected="${i === tab}" data-i="${i}">${t}</button>`).join('');
  $('#cierre-body').innerHTML = VIEWS[tab]();
}
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { tab = +b.dataset.i; paint(); $(`#tabs [data-i="${tab}"]`).focus(); } });
$('#mes').addEventListener('change', e => { month = e.target.value; paint(); });
async function cierre() {
  const body = $('#cierre-body'); loading(body);
  try {
    const raw = await sheet(cfg.cierre.id, cfg.cierre.sheet, 'A1:H5000');
    rows = raw.map(r => ({...r, periodo: ymd(r.periodo).slice(0, 7), dimension: String(r.dimension ?? '')}));
    const ps = periods();
    if (!ps.length) throw new Error('empty');
    month = ps[ps.length - 1];
    $('#mes').innerHTML = [...ps].reverse().map(p => `<option value="${p}">${mName(p)} ${p.slice(0,4)}</option>`).join('');
    paint();
  } catch (e) { console.error(e); failure(body, cierre); }
}

/* ---------- 3 y 4. Documentos ---------- */
function docGroups(key, index) {
  // Documentos de vault.js más los del índice. Gana el índice si repite archivo o, en informes, si repite mes.
  const fixed = cfg[key].groups.flatMap(g => g.files.map(d => ({...d, periodo: periodIn(g.title) || periodIn(d.name)})));
  const live = index.filter(r => r.seccion === key).map(r => ({...r, name: r.name || periodName(r.periodo)}));
  const same = (a, b) => a.id === b.id || (key === 'informes' && a.periodo && a.periodo === b.periodo);
  const latest = live.filter((d, i) => !live.slice(i + 1).some(x => same(x, d)));
  const all = [...latest, ...fixed.filter(d => !latest.some(x => same(x, d)))].sort((a, b) => b.periodo.localeCompare(a.periodo));
  if (key === 'informes') return [{title: '', files: all}];
  return [...new Set(all.map(d => d.periodo))].map(p => ({title: p ? periodName(p) : 'Otros', files: all.filter(d => d.periodo === p)}));
}
function docs(key, index = []) {
  const f = cfg[key], folder = `https://drive.google.com/drive/folders/${encodeURIComponent(f.folder)}`;
  $(`#${key}-drive`).href = folder;
  $(`#${key}-body`).innerHTML = docGroups(key, index).map(g => `<div class="month">${g.title ? `<h3>${esc(g.title)}</h3>` : ''}<div class="docs">${g.files.map(d => `
      <a class="doc" href="https://drive.google.com/file/d/${encodeURIComponent(d.id)}/view" target="_blank" rel="noopener">
        <span class="type" aria-hidden="true">${esc(d.type)}</span><span><strong>${esc(d.name)}</strong><small>${esc(d.note)}</small></span></a>`).join('')}</div></div>`).join('')
    + `<div class="live"><h3>Carpeta en vivo</h3><p>Lo que se suba a Drive aparece aquí${key === 'reuniones' ? ', organizado por mes' : ''}.</p>
      <iframe title="Carpeta en Drive: ${key}" loading="lazy" src="https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(f.folder)}#list"></iframe></div>`;
}

/* ---------- Arranque ---------- */
function start() {
  $('#login').hidden = true; $('#app').hidden = false; $('#pass').value = '';
  docs('informes'); docs('reuniones');
  portalIndex().then(ix => { if (ix.length) ['informes', 'reuniones'].forEach(k => ix.some(r => r.seccion === k) && docs(k, ix)); });
  avance(); cierre();
  const links = [...document.querySelectorAll('.top nav a')];
  const spy = () => {
    let cur = 'avance';
    document.querySelectorAll('.block').forEach(s => { if (s.getBoundingClientRect().top < 180) cur = s.id; });
    if (innerHeight + scrollY >= document.body.scrollHeight - 4) cur = 'reuniones';
    links.forEach(a => { const on = a.hash === '#' + cur; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'); });
  };
  addEventListener('scroll', spy, {passive: true}); spy();
}
try { const s = sessionStorage.getItem(SESSION); if (s) { cfg = JSON.parse(s); start(); } } catch {}
})();
