/* Panel pacjenta: rezerwacja online, moje wizyty, historia leczenia. */

/* Wspólny wybór: usługa -> lekarz -> dzień -> wolny termin. Używany też przez recepcję. */
function slotPicker({ onChange, initialServiceId }) {
  const state = { service: null, doctor: null, date: null, slot: null, services: [], doctors: [] };
  const root = h('div');
  const notify = () => onChange && onChange({ ...state });

  const servicesBox = h('div', { class: 'grid grid-3' });
  const doctorsBox = h('div');
  const dateBox = h('div');
  const slotsBox = h('div');

  async function chooseService(s) {
    Object.assign(state, { service: s, doctor: null, slot: null });
    [...servicesBox.children].forEach(c => c.classList.toggle('selected', c.dataset.id === String(s.id)));
    dateBox.replaceChildren(); slotsBox.replaceChildren();
    doctorsBox.replaceChildren(loading());
    notify();
    try {
      state.doctors = await API.get(API.recp(`/services/${s.id}/doctors`));
    } catch (e) { doctorsBox.replaceChildren(h('div', { class: 'alert danger' }, e.message)); return; }
    doctorsBox.replaceChildren(
      h('h3', { style: 'margin-top:1.25rem' }, '2. Wybierz lekarza'),
      state.doctors.length
        ? h('div', { class: 'grid grid-3' }, state.doctors.map(d => h('div', {
          class: 'card choice', 'data-id': d.id, onclick: (ev) => chooseDoctor(d, ev.currentTarget),
        }, h('b', {}, `lek. dent. ${d.firstName || ''} ${d.lastName || ''}`), h('div', { class: 'muted small' }, d.specialization || ''),
          d.room ? h('div', { class: 'muted small' }, `Gabinet ${d.room}`) : null)))
        : emptyState('Żaden lekarz nie wykonuje obecnie tej usługi.'));
  }

  function chooseDoctor(d, card) {
    Object.assign(state, { doctor: d, slot: null });
    [...card.parentNode.children].forEach(c => c.classList.toggle('selected', c === card));
    const input = h('input', { type: 'date', min: todayYmd(), value: state.date || todayYmd(), onchange: (ev) => loadSlots(ev.target.value) });
    dateBox.replaceChildren(h('h3', { style: 'margin-top:1.25rem' }, '3. Wybierz dzień i godzinę'),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn secondary small', onclick: () => { input.value = addDays(input.value, -1); loadSlots(input.value); } }, '←'),
        h('div', { style: 'max-width:200px' }, input),
        h('button', { type: 'button', class: 'btn secondary small', onclick: () => { input.value = addDays(input.value, 1); loadSlots(input.value); } }, '→')));
    notify();
    loadSlots(input.value);
  }

  async function loadSlots(date) {
    if (date < todayYmd()) date = todayYmd();
    Object.assign(state, { date, slot: null });
    notify();
    slotsBox.replaceChildren(loading());
    let slots;
    try {
      slots = await API.get(API.recp('/appointments/slots'), { doctor_id: state.doctor.id, service_id: state.service.id, date });
    } catch (e) { slotsBox.replaceChildren(h('div', { class: 'alert danger' }, e.message)); return; }
    if (state.date !== date) return; // użytkownik zdążył zmienić dzień
    slotsBox.replaceChildren(
      h('p', { class: 'muted' }, fmt.dayLong(date)),
      slots.length
        ? h('div', { class: 'slots' }, slots.map(s => h('button', {
          type: 'button', class: 'slot', onclick: (ev) => {
            state.slot = s;
            [...ev.target.parentNode.children].forEach(b => b.classList.toggle('selected', b === ev.target));
            notify();
          },
        }, fmt.time(s.startAt))))
        : emptyState('Brak wolnych terminów tego dnia. Wybierz inny dzień.'));
  }

  (async () => {
    servicesBox.replaceChildren(loading());
    state.services = await API.get(API.recp('/services'));
    servicesBox.replaceChildren(...state.services.map(s => h('div', {
      class: 'card choice service-card', 'data-id': s.id, onclick: () => chooseService(s),
    }, h('b', {}, s.name), h('div', { class: 'muted small' }, s.description || ''),
      h('div', { class: 'row' }, h('span', { class: 'price' }, fmt.money(s.price)), h('span', { class: 'spacer' }),
        h('span', { class: 'muted small' }, fmt.minutes(s.durationMin))))));
    const initial = state.services.find(s => String(s.id) === String(initialServiceId));
    if (initial) chooseService(initial);
  })().catch(e => servicesBox.replaceChildren(h('div', { class: 'alert danger' }, e.message)));

  root.append(h('h3', {}, '1. Wybierz usługę'), servicesBox, doctorsBox, dateBox, slotsBox);
  return root;
}

Pages.book = async ({ query }) => {
  const summary = h('div');
  const comment = h('textarea', { placeholder: 'Np. ból zęba po lewej stronie, prośba o kontakt telefoniczny…', maxlength: 1000 });
  let chosen = {};
  const confirmBtn = h('button', { class: 'btn', disabled: true }, 'Zarezerwuj termin');

  const picker = slotPicker({
    initialServiceId: query.get('usluga'),
    onChange: (st) => {
      chosen = st;
      confirmBtn.disabled = !st.slot;
      summary.replaceChildren(st.slot ? h('div', { class: 'alert info' },
        h('b', {}, st.service.name), ` · lek. dent. ${st.doctor.firstName || ''} ${st.doctor.lastName || ''} · `,
        fmt.dateTime(st.slot.startAt), ` · ${fmt.money(st.service.price)}`) : '');
    },
  });

  confirmBtn.addEventListener('click', () => busy(confirmBtn, async () => {
    try {
      await API.post(API.recp('/me/appointments'), {
        doctorId: chosen.doctor.id, serviceId: chosen.service.id, startAt: chosen.slot.startAt,
        comment: comment.value.trim() || null,
      });
      toast('Rezerwacja przyjęta! Recepcja wkrótce ją potwierdzi.');
      go('#/moje-wizyty');
    } catch (e) {
      toastError(e);
      if (e.status === 409) router();
    }
  }));

  mount(h('div', {},
    pageHead('Umów wizytę', 'Rezerwacja online — po wysłaniu recepcja potwierdzi termin.'),
    h('div', { class: 'card' }, picker),
    h('div', { class: 'card' },
      h('h3', {}, '4. Podsumowanie'), summary,
      field('Komentarz dla recepcji (opcjonalnie)', comment),
      h('div', { class: 'row end' }, confirmBtn))));
};

Pages.myAppointments = async () => {
  const list = await API.get(API.recp('/me/appointments'));
  const now = Date.now();
  const upcoming = list.filter(a => new Date(a.startAt) >= now && ['PENDING', 'SCHEDULED'].includes(a.status))
    .sort((a, b) => new Date(a.startAt) - new Date(b.startAt));
  const past = list.filter(a => !upcoming.includes(a));

  const row = (a, canCancel) => h('div', { class: 'list-item' },
    h('div', { class: 'time' }, fmt.dateTime(a.startAt)),
    h('div', { style: 'flex:1;min-width:200px' },
      h('b', {}, a.serviceName), h('div', { class: 'muted small' }, `lek. dent. ${a.doctorName}${a.room ? ' · gabinet ' + a.room : ''}`)),
    statusBadge(a.status),
    canCancel ? h('button', {
      class: 'btn danger small', onclick: async (ev) => {
        if (!confirm('Czy na pewno anulować tę wizytę?')) return;
        await busy(ev.target, async () => {
          try { await API.post(API.recp(`/me/appointments/${a.id}/cancel`)); toast('Wizyta anulowana.'); router(); } catch (e) { toastError(e); }
        });
      },
    }, 'Anuluj') : null);

  mount(h('div', {},
    pageHead('Moje wizyty', null, h('a', { class: 'btn', href: '#/umow' }, '+ Umów wizytę')),
    h('div', { class: 'card' }, h('h2', {}, 'Nadchodzące'),
      upcoming.length ? upcoming.map(a => row(a, true)) : emptyState('Nie masz zaplanowanych wizyt.')),
    h('div', { class: 'card' }, h('h2', {}, 'Wcześniejsze i anulowane'),
      past.length ? past.map(a => row(a, false)) : emptyState('Brak.'))));
};

function visitCard(v, opts = {}) {
  return h('div', { class: 'card' },
    h('div', { class: 'row' },
      h('h3', { style: 'margin:0' }, fmt.dateTime(v.start_at)), h('span', { class: 'muted' }, '· ' + v.service_name),
      opts.doctorName ? h('span', { class: 'muted' }, '· ' + opts.doctorName(v.doctor_user_id)) : null,
      h('span', { class: 'spacer' }), h('b', {}, fmt.money(v.total))),
    h('dl', { class: 'props', style: 'margin-top:.75rem' },
      v.complaints ? [h('dt', {}, 'Wywiad / skargi'), h('dd', {}, v.complaints)] : null,
      v.diagnosis ? [h('dt', {}, 'Rozpoznanie'), h('dd', {}, v.diagnosis)] : null,
      v.summary ? [h('dt', {}, 'Przebieg'), h('dd', {}, v.summary)] : null,
      v.recommendations ? [h('dt', {}, 'Zalecenia'), h('dd', {}, v.recommendations)] : null),
    v.performed_services.length ? h('table', { style: 'margin-top:.75rem' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Wykonane'), h('th', {}, 'Ząb'), h('th', { class: 'num' }, 'Ilość'), h('th', { class: 'num' }, 'Cena'))),
      h('tbody', {}, v.performed_services.map(p => h('tr', {},
        h('td', {}, p.service_name), h('td', {}, p.tooth_number || '—'), h('td', { class: 'num' }, p.quantity),
        h('td', { class: 'num' }, fmt.money(p.price)))))) : null);
}

async function doctorNames() {
  const doctors = await API.get(API.recp('/doctors'));
  const byUser = Object.fromEntries(doctors.map(d => [d.userId, `lek. dent. ${d.firstName || ''} ${d.lastName || ''}`]));
  return (uid) => byUser[uid] || 'lekarz';
}

Pages.myHistory = async () => {
  let visits, allergies;
  try {
    [visits, allergies] = await Promise.all([API.get(API.user('/me/visits')), API.get(API.user('/me/allergies'))]);
  } catch (e) {
    if (e.code === 'PATIENT_NOT_VERIFIED' || e.code === 'PATIENT_NOT_FOUND') {
      mount(h('div', {}, pageHead('Historia leczenia'),
        h('div', { class: 'alert info' }, e.message, ' Przy najbliższej wizycie okaż w recepcji dokument tożsamości.')));
      return;
    }
    throw e;
  }
  const name = await doctorNames();
  mount(h('div', {},
    pageHead('Historia leczenia', 'Twoja dokumentacja medyczna (tylko do odczytu).'),
    h('div', { class: 'card' }, h('h2', {}, 'Alergie'),
      allergies.length ? h('div', { class: 'stack' }, allergies.map(a => h('div', { class: 'row' },
        severityBadge(a.severity), h('b', {}, a.allergen), a.reaction ? h('span', { class: 'muted' }, a.reaction) : null)))
        : emptyState('Brak wpisanych alergii.')),
    h('h2', {}, 'Wizyty'),
    visits.length ? visits.map(v => visitCard(v, { doctorName: name })) : h('div', { class: 'card' }, emptyState('Brak zakończonych wizyt.'))));
};
