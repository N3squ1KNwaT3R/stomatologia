/* Routing (hash), nawigacja zależna od roli, sesja. */
const Session = {
  user: null,
  async load() {
    try { this.user = await API.get(API.auth('/auth/me')); } catch (e) { this.user = null; }
    return this.user;
  },
  role() { return this.user ? this.user.role : null; },
};

const NAV = {
  null: [['#/', 'Strona główna'], ['#/uslugi', 'Cennik']],
  PATIENT: [['#/umow', 'Umów wizytę'], ['#/moje-wizyty', 'Moje wizyty'], ['#/historia', 'Historia leczenia']],
  RECEPTIONIST: [['#/recepcja', 'Do potwierdzenia'], ['#/kalendarz', 'Kalendarz'], ['#/pacjenci', 'Pacjenci'],
    ['#/nowa-rezerwacja', 'Nowa rezerwacja'], ['#/uslugi', 'Usługi']],
  DOCTOR: [['#/lekarz', 'Moje wizyty']],
  ADMIN: [['#/admin/przychody', 'Przychody'], ['#/kalendarz', 'Kalendarz'], ['#/pacjenci', 'Pacjenci'], ['#/uslugi', 'Usługi'], ['#/admin/personel', 'Personel']],
};

const HOME = { PATIENT: '#/moje-wizyty', RECEPTIONIST: '#/recepcja', DOCTOR: '#/lekarz', ADMIN: '#/admin/przychody' };

/* [wzorzec, strona, role (null = publiczna)] */
const ROUTES = [
  [/^\/$/, Pages.home, null],
  [/^\/uslugi$/, Pages.services, null],
  [/^\/logowanie$/, Pages.login, null],
  [/^\/rejestracja$/, Pages.register, null],
  [/^\/haslo$/, Pages.changePassword, ['PATIENT', 'RECEPTIONIST', 'DOCTOR', 'ADMIN']],
  [/^\/umow$/, Pages.book, ['PATIENT']],
  [/^\/moje-wizyty$/, Pages.myAppointments, ['PATIENT']],
  [/^\/historia$/, Pages.myHistory, ['PATIENT']],
  [/^\/recepcja$/, Pages.pending, ['RECEPTIONIST']],
  [/^\/kalendarz$/, Pages.calendar, ['RECEPTIONIST', 'ADMIN']],
  [/^\/pacjenci$/, Pages.patients, ['RECEPTIONIST', 'ADMIN']],
  [/^\/pacjenci\/(\d+)$/, Pages.patient, ['RECEPTIONIST', 'ADMIN']],
  [/^\/nowa-rezerwacja$/, Pages.newAppointment, ['RECEPTIONIST']],
  [/^\/lekarz$/, Pages.doctorDay, ['DOCTOR']],
  [/^\/lekarz\/wizyta\/(\d+)$/, Pages.doctorVisit, ['DOCTOR']],
  [/^\/admin\/przychody$/, Pages.revenue, ['ADMIN']],
  [/^\/admin\/personel$/, Pages.staff, ['ADMIN']],
];

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, query] = raw.split('?');
  return { path, query: new URLSearchParams(query || '') };
}

function renderNav(path) {
  const items = NAV[Session.role()] || NAV.null;
  const nav = document.getElementById('nav');
  nav.replaceChildren(...items.map(([href, label]) =>
    h('a', { href, class: ('#' + path) === href || ('#' + path).startsWith(href + '/') ? 'active' : null }, label)));

  const box = document.getElementById('userbox');
  if (Session.user) {
    box.replaceChildren(
      h('span', {}, `${Session.user.first_name} ${Session.user.last_name}`),
      h('span', { class: 'role-badge' }, ROLE[Session.user.role] || Session.user.role),
      h('a', { href: '#/haslo', class: 'small' }, 'Zmień hasło'),
      h('button', { class: 'btn secondary small', onclick: logout }, 'Wyloguj'));
  } else {
    box.replaceChildren(
      h('a', { href: '#/logowanie', class: 'btn secondary small' }, 'Zaloguj'),
      h('a', { href: '#/rejestracja', class: 'btn small' }, 'Załóż konto'));
  }
}

async function logout() {
  try { await API.post(API.auth('/auth/logout')); } catch (e) { /* i tak czyścimy sesję */ }
  Session.user = null;
  location.hash = '#/';
  toast('Wylogowano.');
}

async function router() {
  const { path, query } = parseHash();
  renderNav(path);
  for (const [re, page, roles] of ROUTES) {
    const m = path.match(re);
    if (!m) continue;
    if (roles && !Session.user) { location.hash = '#/logowanie?next=' + encodeURIComponent('#' + path); return; }
    if (roles && !roles.includes(Session.role())) {
      mount(h('div', { class: 'card' }, h('h2', {}, 'Brak dostępu'), h('p', {}, 'Ta strona nie jest dostępna dla Twojej roli.')));
      return;
    }
    mount(loading());
    try {
      await page({ params: m.slice(1), query });
    } catch (e) {
      if (e instanceof API.ApiError && e.status === 401) {
        Session.user = null;
        location.hash = '#/logowanie?next=' + encodeURIComponent('#' + path);
        return;
      }
      mount(h('div', { class: 'alert danger' }, e.message || String(e)));
    }
    return;
  }
  mount(h('div', { class: 'card' }, h('h2', {}, 'Nie znaleziono strony'), h('a', { href: '#/' }, 'Wróć na stronę główną')));
}

function go(hash) {
  if (location.hash === hash) router(); else location.hash = hash;
}

window.addEventListener('hashchange', router);
(async () => {
  await Session.load();
  router();
})();
