/* Pomocnicze funkcje UI. Dane z API zawsze trafiają do DOM jako tekst (bez innerHTML) — brak XSS. */
const TZ = 'Europe/Warsaw';

function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

function mount(node) {
  const app = document.getElementById('app');
  app.replaceChildren(node);
  window.scrollTo(0, 0);
}

function loading() { return h('div', { class: 'loading' }, 'Ładowanie…'); }

let toastTimer;
function toast(msg, kind = 'ok') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = 'toast show ' + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, 3500);
}
function toastError(e) { toast(e && e.message ? e.message : String(e), 'error'); }

/* Formatowanie */
const fmt = {
  dateTime: (iso) => iso ? new Intl.DateTimeFormat('pl-PL', { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) : '—',
  date: (iso) => iso ? new Intl.DateTimeFormat('pl-PL', { timeZone: TZ, dateStyle: 'medium' }).format(new Date(iso)) : '—',
  dayLong: (ymd) => new Intl.DateTimeFormat('pl-PL', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(ymd + 'T00:00:00Z')),
  time: (iso) => new Intl.DateTimeFormat('pl-PL', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(iso)),
  money: (v) => new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' }).format(Number(v || 0)),
  minutes: (m) => m >= 60 ? `${Math.floor(m / 60)} godz.${m % 60 ? ' ' + (m % 60) + ' min' : ''}` : `${m} min`,
  plainDate: (ymd) => ymd ? new Intl.DateTimeFormat('pl-PL', { timeZone: 'UTC', dateStyle: 'medium' }).format(new Date(ymd + 'T00:00:00Z')) : '—',
};

/* Daty w strefie kliniki */
function todayYmd() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function addDays(ymd, n) {
  const d = new Date(ymd + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function ymdOf(iso) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}
/* "2026-12-21" + "09:30" (czas Warszawy) -> ISO z poprawnym przesunięciem strefy */
function warsawIso(ymd, hm) {
  const guess = new Date(`${ymd}T${hm}:00Z`);
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'longOffset' }).formatToParts(guess);
  const off = (parts.find(p => p.type === 'timeZoneName').value.replace('GMT', '') || '+00:00');
  return `${ymd}T${hm}:00${off}`;
}

const STATUS = {
  PENDING: 'Oczekuje na potwierdzenie',
  SCHEDULED: 'Potwierdzona',
  COMPLETED: 'Zakończona',
  CANCELLED: 'Anulowana',
  NO_SHOW: 'Nieobecność',
};
const SEVERITY = { MILD: 'Łagodna', MODERATE: 'Umiarkowana', SEVERE: 'Ciężka' };
const ROLE = { PATIENT: 'Pacjent', RECEPTIONIST: 'Recepcja', DOCTOR: 'Lekarz', ADMIN: 'Administrator' };

const statusBadge = (s) => h('span', { class: 'badge ' + s }, STATUS[s] || s);
const severityBadge = (s) => h('span', { class: 'badge ' + s }, SEVERITY[s] || s);

function field(labelText, input, hint) {
  return h('div', { class: 'field' }, h('label', {}, labelText), input, hint ? h('div', { class: 'muted small' }, hint) : null);
}

/* Formularz -> obiekt; puste pola pomijane */
function formData(form) {
  const out = {};
  for (const [k, v] of new FormData(form).entries()) {
    const val = typeof v === 'string' ? v.trim() : v;
    if (val !== '') out[k] = val;
  }
  return out;
}

/* Przycisk z blokadą na czas żądania */
async function busy(btn, fn) {
  btn.disabled = true;
  try { return await fn(); } finally { btn.disabled = false; }
}

function emptyState(text) { return h('div', { class: 'empty' }, text); }

function pageHead(title, subtitle, ...actions) {
  return h('div', { class: 'page-head' },
    h('div', {}, h('h1', {}, title), subtitle ? h('div', { class: 'muted' }, subtitle) : null),
    actions.length ? h('div', { class: 'row' }, actions) : null);
}

function allergyBanner(allergies) {
  const severe = allergies.filter(a => a.severity === 'SEVERE');
  if (!allergies.length) {
    return h('div', { class: 'alert warn' }, 'Wywiad alergologiczny nie został zebrany — brak wpisów o alergiach.');
  }
  if (severe.length) {
    return h('div', { class: 'alert danger' }, h('b', {}, '⚠ Ciężkie alergie: '),
      severe.map(a => a.allergen + (a.reaction ? ` (${a.reaction})` : '')).join(', '));
  }
  return null;
}
