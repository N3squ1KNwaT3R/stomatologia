/* Panel administratora: przychody, personel. */

Pages.revenue = async ({ query }) => {
  const dateTo = query.get('do') || todayYmd();
  const dateFrom = query.get('od') || addDays(dateTo, -29);
  const data = await API.get(API.user('/admin/revenue'), { date_from: dateFrom, date_to: dateTo });

  const form = h('form', { class: 'inline-fields', style: 'align-items:end' },
    field('Od', h('input', { name: 'od', type: 'date', value: dateFrom, required: true })),
    field('Do', h('input', { name: 'do', type: 'date', value: dateTo, required: true })),
    h('div', { class: 'field' }, h('button', { class: 'btn' }, 'Pokaż')));
  form.addEventListener('submit', (ev) => { ev.preventDefault(); const d = formData(form); go(`#/admin/przychody?od=${d.od}&do=${d.do}`); });
  const presets = [['7 dni', 6], ['30 dni', 29], ['90 dni', 89]].map(([label, n]) =>
    h('button', { class: 'btn secondary small', onclick: () => go(`#/admin/przychody?od=${addDays(todayYmd(), -n)}&do=${todayYmd()}`) }, label));

  const max = Math.max(...data.by_day.map(d => Number(d.total)), 0);
  const step = Math.ceil(data.by_day.length / 10);
  const avg = data.visits ? Number(data.total) / data.visits : 0;

  mount(h('div', {},
    pageHead('Przychody', `${fmt.plainDate(dateFrom)} – ${fmt.plainDate(dateTo)}`, ...presets),
    h('div', { class: 'card' }, form),
    h('div', { class: 'grid grid-3' },
      h('div', { class: 'card' }, h('div', { class: 'muted' }, 'Przychód w okresie'), h('div', { class: 'stat' }, fmt.money(data.total))),
      h('div', { class: 'card' }, h('div', { class: 'muted' }, 'Wizyty z wykonanymi usługami'), h('div', { class: 'stat' }, data.visits)),
      h('div', { class: 'card' }, h('div', { class: 'muted' }, 'Średnio na wizytę'), h('div', { class: 'stat' }, fmt.money(avg)))),
    h('div', { class: 'card' }, h('h2', {}, 'Przychód dzienny'),
      h('div', { class: 'bars' }, data.by_day.map(d => h('div', {
        class: 'bar' + (Number(d.total) ? '' : ' zero'),
        style: `height:${max ? Math.max(1, Number(d.total) / max * 100) : 1}%`,
        'data-tip': `${fmt.plainDate(d.date)}: ${fmt.money(d.total)}`,
      }))),
      h('div', { class: 'bar-labels' }, data.by_day.map((d, i) => h('span', {}, i % step === 0 ? d.date.slice(5).split('-').reverse().join('.') : '')))),
    h('div', { class: 'card table-wrap' }, h('h2', {}, 'Według usług'),
      data.by_service.length ? h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, 'Usługa'), h('th', { class: 'num' }, 'Ilość'), h('th', { class: 'num' }, 'Przychód'), h('th', { class: 'num' }, 'Udział'))),
        h('tbody', {}, data.by_service.map(s => h('tr', {},
          h('td', {}, s.service_name), h('td', { class: 'num' }, s.quantity), h('td', { class: 'num' }, fmt.money(s.total)),
          h('td', { class: 'num' }, Number(data.total) ? Math.round(Number(s.total) / Number(data.total) * 100) + '%' : '—')))))
        : emptyState('Brak wykonanych usług w wybranym okresie.'))));
};

Pages.staff = async () => {
  const [users, doctors, services] = await Promise.all([
    API.get(API.auth('/auth/users')), API.get(API.recp('/doctors')), API.get(API.recp('/services')),
  ]);
  const doctorByUser = Object.fromEntries(doctors.map(d => [d.userId, d]));
  const staff = users.filter(u => u.role !== 'PATIENT');

  const form = h('form', {},
    h('div', { class: 'inline-fields' },
      field('Imię', h('input', { name: 'first_name', required: true })),
      field('Nazwisko', h('input', { name: 'last_name', required: true }))),
    h('div', { class: 'inline-fields' },
      field('E-mail', h('input', { name: 'email', type: 'email', required: true })),
      field('Telefon', h('input', { name: 'phone', type: 'tel', pattern: '\\+?[0-9 ]{7,20}' }))),
    h('div', { class: 'inline-fields' },
      field('Rola', h('select', { name: 'role' }, h('option', { value: 'DOCTOR' }, 'Lekarz'), h('option', { value: 'RECEPTIONIST' }, 'Recepcja'))),
      field('Hasło startowe', h('input', { name: 'password', type: 'password', minlength: 8, required: true }))),
    h('div', { class: 'inline-fields' },
      field('Specjalizacja (lekarz)', h('input', { name: 'specialization', placeholder: 'np. Ortodonta' })),
      field('Gabinet (lekarz)', h('input', { name: 'room', maxlength: 20 }))),
    h('div', { class: 'row end' }, h('button', { class: 'btn' }, 'Dodaj pracownika')));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const d = formData(form);
    await busy(form.querySelector('button'), async () => {
      try {
        const user = await API.post(API.auth('/auth/staff'), {
          email: d.email, password: d.password, first_name: d.first_name, last_name: d.last_name, phone: d.phone, role: d.role,
        });
        if (user.role === 'DOCTOR') {
          await API.post(API.recp('/doctors'), { userId: user.id, specialization: d.specialization || null, room: d.room || null });
        }
        toast('Dodano pracownika.');
        router();
      } catch (e) { toastError(e); }
    });
  });

  const servicesEditor = (doc) => {
    const has = new Set(doc.services.map(s => s.id));
    const boxes = services.map(s => h('label', { class: 'checkbox' },
      h('input', { type: 'checkbox', value: s.id, checked: has.has(s.id) }), s.name));
    return h('div', { class: 'stack' }, h('div', { class: 'grid grid-3' }, boxes),
      h('div', { class: 'row end' }, h('button', {
        class: 'btn secondary small', onclick: (ev) => busy(ev.target, async () => {
          const ids = boxes.map(b => b.querySelector('input')).filter(i => i.checked).map(i => Number(i.value));
          try { await API.put(API.recp(`/doctors/${doc.id}/services`), { serviceIds: ids }); toast('Zapisano usługi lekarza.'); } catch (e) { toastError(e); }
        }),
      }, 'Zapisz usługi')));
  };

  const DAYS = ['Niedziela', 'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota'];
  const hoursEditor = async (doc, box) => {
    const hours = await API.get(API.recp(`/doctors/${doc.id}/working-hours`));
    const order = [1, 2, 3, 4, 5, 6, 0]; // od poniedziałku; recp: 0 = niedziela
    const rows = order.map(wd => {
      const cur = hours.find(x => x.weekday === wd);
      const on = h('input', { type: 'checkbox', checked: !!cur });
      const from = h('input', { type: 'time', step: 900, value: cur ? cur.startTime.slice(0, 5) : '08:00' });
      const to = h('input', { type: 'time', step: 900, value: cur ? cur.endTime.slice(0, 5) : '16:00' });
      return { wd, on, from, to, el: h('tr', {}, h('td', {}, h('label', { class: 'checkbox' }, on, DAYS[wd])), h('td', {}, from), h('td', {}, to)) };
    });
    box.replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Dzień'), h('th', {}, 'Od'), h('th', {}, 'Do'))),
      h('tbody', {}, rows.map(r => r.el))),
    h('div', { class: 'row end' }, h('button', {
      class: 'btn secondary small', onclick: (ev) => busy(ev.target, async () => {
        const body = rows.filter(r => r.on.checked).map(r => ({ weekday: r.wd, startTime: r.from.value, endTime: r.to.value }));
        try { await API.put(API.recp(`/doctors/${doc.id}/working-hours`), body); toast('Zapisano godziny pracy.'); } catch (e) { toastError(e); }
      }),
    }, 'Zapisz godziny')));
  };

  mount(h('div', {},
    pageHead('Personel', 'Konta pracowników, usługi i godziny pracy lekarzy.'),
    h('div', { class: 'grid grid-2' },
      h('div', { class: 'card' }, h('h2', {}, 'Nowy pracownik'), form),
      h('div', { class: 'card table-wrap' }, h('h2', {}, 'Pracownicy'), h('table', {},
        h('tbody', {}, staff.map(u => h('tr', {},
          h('td', {}, h('b', {}, `${u.first_name} ${u.last_name}`), h('div', { class: 'muted small' }, u.email)),
          h('td', {}, h('span', { class: 'role-badge' }, ROLE[u.role] || u.role)))))))),
    h('h2', {}, 'Lekarze'),
    staff.filter(u => u.role === 'DOCTOR').map(u => {
      const doc = doctorByUser[u.id];
      if (!doc) {
        return h('div', { class: 'card' }, h('b', {}, `${u.first_name} ${u.last_name}`), ' ',
          h('button', {
            class: 'btn small', onclick: (ev) => busy(ev.target, async () => {
              try { await API.post(API.recp('/doctors'), { userId: u.id }); toast('Utworzono profil lekarza.'); router(); } catch (e) { toastError(e); }
            }),
          }, 'Utwórz profil lekarza'));
      }
      const hoursBox = h('div', {}, loading());
      hoursEditor(doc, hoursBox).catch(e => hoursBox.replaceChildren(h('div', { class: 'alert danger' }, e.message)));
      return h('div', { class: 'card' },
        h('h3', {}, `lek. dent. ${u.first_name} ${u.last_name}`, h('span', { class: 'muted small' }, ` · ${doc.specialization || 'brak specjalizacji'}${doc.room ? ' · gab. ' + doc.room : ''}`)),
        h('div', { class: 'grid grid-2' },
          h('div', {}, h('h3', {}, 'Usługi'), servicesEditor(doc)),
          h('div', {}, h('h3', {}, 'Godziny pracy'), hoursBox)));
    })));
};
