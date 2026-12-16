/* Panel recepcji: rezerwacje do potwierdzenia, kalendarz, pacjenci, nowa rezerwacja. */

async function apptAction(a, action, btn) {
  const label = action === 'confirm' ? 'potwierdzić' : 'anulować';
  if (action === 'cancel' && !confirm(`Czy na pewno ${label} wizytę ${a.patientName} (${fmt.dateTime(a.startAt)})?`)) return;
  await busy(btn, async () => {
    try {
      await API.post(API.recp(`/appointments/${a.id}/${action}`));
      toast(action === 'confirm' ? 'Rezerwacja potwierdzona.' : 'Rezerwacja anulowana.');
      router();
    } catch (e) { toastError(e); }
  });
}

function apptButtons(a) {
  if (Session.role() !== 'RECEPTIONIST') return null;
  return h('div', { class: 'row' },
    a.status === 'PENDING' ? h('button', { class: 'btn small', onclick: (ev) => apptAction(a, 'confirm', ev.target) }, 'Potwierdź') : null,
    ['PENDING', 'SCHEDULED'].includes(a.status)
      ? h('button', { class: 'btn danger small', onclick: (ev) => apptAction(a, 'cancel', ev.target) }, 'Anuluj') : null);
}

Pages.pending = async () => {
  const list = await API.get(API.recp('/appointments'), { status: 'PENDING' });
  mount(h('div', {},
    pageHead('Rezerwacje do potwierdzenia', 'Wizyty umówione przez pacjentów online.',
      h('a', { class: 'btn secondary', href: '#/kalendarz' }, 'Kalendarz'),
      Session.role() === 'RECEPTIONIST' ? h('a', { class: 'btn', href: '#/nowa-rezerwacja' }, '+ Nowa rezerwacja') : null),
    h('div', { class: 'card table-wrap' }, list.length ? h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, 'Termin'), h('th', {}, 'Pacjent'), h('th', {}, 'Usługa / lekarz'), h('th', {}, 'Komentarz'), h('th', {}))),
      h('tbody', {}, list.map(a => h('tr', {},
        h('td', { class: 'time' }, fmt.dateTime(a.startAt)),
        h('td', {}, h('a', { href: `#/pacjenci/${a.patientId}` }, a.patientName)),
        h('td', {}, a.serviceName, h('div', { class: 'muted small' }, a.doctorName)),
        h('td', { class: 'small' }, a.comment || '—'),
        h('td', { class: 'num' }, apptButtons(a))))))
      : emptyState('Brak rezerwacji oczekujących na potwierdzenie. 🎉'))));
};

Pages.calendar = async ({ query }) => {
  const date = query.get('data') || todayYmd();
  const doctorFilter = query.get('lekarz') || '';
  const [doctors, list] = await Promise.all([
    API.get(API.recp('/doctors')),
    API.get(API.recp('/appointments'), { date_from: date, date_to: date, doctorId: doctorFilter || undefined }),
  ]);
  const nav = (d, doc) => go(`#/kalendarz?data=${d}${doc ? '&lekarz=' + doc : ''}`);
  const dateInput = h('input', { type: 'date', value: date, onchange: (ev) => nav(ev.target.value, doctorFilter) });
  const doctorSelect = h('select', { onchange: (ev) => nav(date, ev.target.value) },
    h('option', { value: '' }, 'Wszyscy lekarze'),
    doctors.map(d => h('option', { value: d.id, selected: String(d.id) === doctorFilter }, `${d.firstName || ''} ${d.lastName || ''}`)));

  const shown = doctors.filter(d => !doctorFilter || String(d.id) === doctorFilter);
  const columns = shown.map(d => {
    const items = list.filter(a => a.doctorId === d.id).sort((a, b) => new Date(a.startAt) - new Date(b.startAt));
    return h('div', {},
      h('h3', {}, `lek. dent. ${d.firstName || ''} ${d.lastName || ''}`, h('span', { class: 'muted small' }, d.room ? ` · gab. ${d.room}` : '')),
      items.length ? items.map(a => h('div', { class: 'appt ' + a.status },
        h('div', { class: 'row' }, h('b', {}, `${fmt.time(a.startAt)}–${fmt.time(a.endAt)}`), h('span', { class: 'spacer' }), statusBadge(a.status)),
        h('div', {}, h('a', { href: `#/pacjenci/${a.patientId}` }, a.patientName)),
        h('div', { class: 'muted small' }, a.serviceName + (a.bufferMin ? ` · bufor ${a.bufferMin} min` : '')),
        a.comment ? h('div', { class: 'small' }, '💬 ' + a.comment) : null,
        h('div', { style: 'margin-top:.35rem' }, apptButtons(a))))
        : emptyState('Brak wizyt'));
  });

  mount(h('div', {},
    pageHead('Kalendarz', fmt.dayLong(date),
      h('button', { class: 'btn secondary small', onclick: () => nav(addDays(date, -1), doctorFilter) }, '← Poprzedni'),
      h('button', { class: 'btn secondary small', onclick: () => nav(todayYmd(), doctorFilter) }, 'Dziś'),
      h('button', { class: 'btn secondary small', onclick: () => nav(addDays(date, 1), doctorFilter) }, 'Następny →')),
    h('div', { class: 'card' }, h('div', { class: 'inline-fields' }, field('Dzień', dateInput), field('Lekarz', doctorSelect))),
    h('div', { class: 'calendar' }, columns.length ? columns : emptyState('Brak lekarzy.'))));
};

function patientForm(p, onSaved) {
  const form = h('form', {},
    h('div', { class: 'inline-fields' },
      field('Imię', h('input', { name: 'firstName', required: true, maxlength: 100, value: p && p.firstName })),
      field('Nazwisko', h('input', { name: 'lastName', required: true, maxlength: 100, value: p && p.lastName }))),
    h('div', { class: 'inline-fields' },
      field('PESEL', h('input', { name: 'pesel', pattern: '\\d{11}', maxlength: 11, value: p && p.pesel }), '11 cyfr; puste dla obcokrajowców'),
      field('Data urodzenia', h('input', { name: 'dateOfBirth', type: 'date', max: todayYmd(), value: p && p.dateOfBirth }))),
    h('div', { class: 'inline-fields' },
      field('Telefon', h('input', { name: 'phone', type: 'tel', pattern: '\\+?[0-9 ]{7,20}', value: p && p.phone })),
      field('E-mail', h('input', { name: 'email', type: 'email', value: p && p.email }))),
    field('Uwagi', h('textarea', { name: 'notes' }, p && p.notes || '')),
    h('div', { class: 'row end' }, h('button', { class: 'btn' }, p ? 'Zapisz zmiany' : 'Utwórz kartę pacjenta')));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const d = formData(form);
    await busy(form.querySelector('button'), async () => {
      try {
        const saved = p ? await API.patch(API.recp(`/patients/${p.id}`), d) : await API.post(API.recp('/patients'), d);
        toast(p ? 'Zapisano dane pacjenta.' : 'Utworzono kartę pacjenta.');
        onSaved(saved);
      } catch (e) { toastError(e); }
    });
  });
  return form;
}

Pages.patients = async ({ query }) => {
  const q = query.get('q') || '';
  const list = await API.get(API.recp('/patients'), { search: q || undefined });
  const search = h('input', { type: 'search', placeholder: 'Nazwisko, PESEL lub telefon…', value: q });
  const searchForm = h('form', { class: 'row' }, h('div', { style: 'flex:1' }, search), h('button', { class: 'btn' }, 'Szukaj'));
  searchForm.addEventListener('submit', (ev) => { ev.preventDefault(); go('#/pacjenci' + (search.value.trim() ? '?q=' + encodeURIComponent(search.value.trim()) : '')); });

  const newBox = h('div');
  mount(h('div', {},
    pageHead('Pacjenci', 'Karty pacjentów kliniki.',
      h('button', {
        class: 'btn', onclick: () => newBox.replaceChildren(h('div', { class: 'card' }, h('h2', {}, 'Nowy pacjent'),
          patientForm(null, (p) => go(`#/pacjenci/${p.id}`)))),
      }, '+ Nowy pacjent')),
    newBox,
    h('div', { class: 'card' }, searchForm),
    h('div', { class: 'card table-wrap' }, list.length ? h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, 'Pacjent'), h('th', {}, 'PESEL'), h('th', {}, 'Telefon'), h('th', {}, 'Status'), h('th', {}))),
      h('tbody', {}, list.map(p => h('tr', {},
        h('td', {}, h('a', { href: `#/pacjenci/${p.id}` }, `${p.lastName} ${p.firstName}`),
          p.userId ? h('div', { class: 'muted small' }, 'konto online') : null),
        h('td', {}, p.pesel || '—'), h('td', {}, p.phone || '—'),
        h('td', {}, h('span', { class: 'badge ' + (p.isVerified ? 'verified' : 'unverified') }, p.isVerified ? 'Zweryfikowany' : 'Niezweryfikowany')),
        h('td', { class: 'num' }, h('a', { class: 'btn secondary small', href: `#/pacjenci/${p.id}` }, 'Karta'))))))
      : emptyState(q ? 'Nie znaleziono pacjentów.' : 'Brak pacjentów.'))));
};

function allergiesEditor(patientId, allergies) {
  const form = h('form', { class: 'inline-fields', style: 'align-items:end;margin-top:1rem' },
    field('Alergen', h('input', { name: 'allergen', required: true, maxlength: 150, placeholder: 'np. Lidokaina' })),
    field('Reakcja', h('input', { name: 'reaction', maxlength: 255, placeholder: 'np. obrzęk' })),
    field('Nasilenie', h('select', { name: 'severity' }, Object.entries(SEVERITY).map(([k, v]) =>
      h('option', { value: k, selected: k === 'MODERATE' }, v)))),
    h('div', { class: 'field' }, h('button', { class: 'btn' }, 'Dodaj alergię')));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    await busy(form.querySelector('button'), async () => {
      try { await API.post(API.user(`/patients/${patientId}/allergies`), formData(form)); toast('Dodano alergię.'); router(); } catch (e) { toastError(e); }
    });
  });
  return h('div', {},
    allergyBanner(allergies),
    allergies.length ? h('table', {}, h('tbody', {}, allergies.map(a => h('tr', {},
      h('td', {}, severityBadge(a.severity)), h('td', {}, h('b', {}, a.allergen)), h('td', { class: 'muted' }, a.reaction || ''),
      h('td', { class: 'num' }, h('button', {
        class: 'btn danger small', onclick: async (ev) => {
          if (!confirm(`Usunąć alergię „${a.allergen}”?`)) return;
          await busy(ev.target, async () => {
            try { await API.del(API.user(`/patients/${patientId}/allergies/${a.id}`)); toast('Usunięto.'); router(); } catch (e) { toastError(e); }
          });
        },
      }, 'Usuń')))))) : null,
    form);
}

Pages.patient = async ({ params }) => {
  const id = params[0];
  const canMedical = Session.role() === 'RECEPTIONIST';
  const [p, appts, allergies, history] = await Promise.all([
    API.get(API.recp(`/patients/${id}`)),
    API.get(API.recp('/appointments')),
    canMedical ? API.get(API.user(`/patients/${id}/allergies`)) : Promise.resolve(null),
    canMedical ? API.get(API.user(`/patients/${id}/history`)) : Promise.resolve(null),
  ]);
  const mine = appts.filter(a => a.patientId === p.id).sort((a, b) => new Date(b.startAt) - new Date(a.startAt));
  const name = canMedical && history.length ? await doctorNames() : null;

  const verifyBtn = !p.isVerified && Session.role() === 'RECEPTIONIST' ? h('button', {
    class: 'btn', onclick: async (ev) => {
      if (!confirm('Potwierdzasz, że tożsamość pacjenta została sprawdzona na podstawie dokumentu?')) return;
      await busy(ev.target, async () => {
        try { await API.post(API.recp(`/patients/${p.id}/verify`)); toast('Pacjent zweryfikowany.'); router(); } catch (e) { toastError(e); }
      });
    },
  }, '✓ Zweryfikuj tożsamość') : null;

  mount(h('div', {},
    pageHead(`${p.firstName} ${p.lastName}`,
      h('span', {}, h('span', { class: 'badge ' + (p.isVerified ? 'verified' : 'unverified') }, p.isVerified ? 'Zweryfikowany' : 'Niezweryfikowany'),
        p.userId ? ' · ma konto online' : ' · bez konta online'),
      verifyBtn,
      Session.role() === 'RECEPTIONIST' ? h('a', { class: 'btn secondary', href: `#/nowa-rezerwacja?pacjent=${p.id}` }, '+ Umów wizytę') : null),
    h('div', { class: 'grid grid-2' },
      h('div', { class: 'card' }, h('h2', {}, 'Dane pacjenta'), patientForm(p, () => router())),
      h('div', {},
        canMedical ? h('div', { class: 'card' }, h('h2', {}, 'Alergie'), allergiesEditor(p.id, allergies)) : null,
        h('div', { class: 'card' }, h('h2', {}, 'Rezerwacje'),
          mine.length ? mine.map(a => h('div', { class: 'list-item' },
            h('div', { class: 'time' }, fmt.dateTime(a.startAt)),
            h('div', { style: 'flex:1' }, a.serviceName, h('div', { class: 'muted small' }, a.doctorName)),
            statusBadge(a.status), apptButtons(a))) : emptyState('Brak rezerwacji.')))),
    canMedical ? h('div', {}, h('h2', {}, 'Historia wizyt'),
      history.length ? history.map(v => visitCard(v, { doctorName: name })) : h('div', { class: 'card' }, emptyState('Brak zakończonych wizyt.'))) : null));
};

Pages.newAppointment = async ({ query }) => {
  let patient = null;
  if (query.get('pacjent')) patient = await API.get(API.recp(`/patients/${query.get('pacjent')}`));

  const patientBox = h('div');
  const renderPatient = () => {
    if (patient) {
      patientBox.replaceChildren(h('div', { class: 'row' },
        h('b', {}, `${patient.firstName} ${patient.lastName}`),
        h('span', { class: 'muted' }, [patient.pesel, patient.phone].filter(Boolean).join(' · ')),
        h('button', { type: 'button', class: 'btn link', onclick: () => { patient = null; renderPatient(); update(); } }, 'zmień')));
      return;
    }
    const input = h('input', { type: 'search', placeholder: 'Szukaj: nazwisko, PESEL, telefon…' });
    const results = h('div');
    let timer;
    input.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const q = input.value.trim();
        if (q.length < 2) { results.replaceChildren(); return; }
        try {
          const list = await API.get(API.recp('/patients'), { search: q });
          results.replaceChildren(...(list.length ? list.slice(0, 8).map(p => h('div', { class: 'list-item' },
            h('div', {}, h('b', {}, `${p.lastName} ${p.firstName}`), h('div', { class: 'muted small' }, [p.pesel, p.phone].filter(Boolean).join(' · '))),
            h('button', { type: 'button', class: 'btn small', onclick: () => { patient = p; renderPatient(); update(); } }, 'Wybierz')))
            : [emptyState('Nie znaleziono. '), h('a', { href: '#/pacjenci' }, 'Utwórz nową kartę pacjenta')]));
        } catch (e) { toastError(e); }
      }, 250);
    });
    patientBox.replaceChildren(input, results);
  };

  let picked = {};
  const custom = h('input', { type: 'checkbox' });
  const customTime = h('input', { type: 'time', step: 900, value: '09:00' });
  const customDuration = h('input', { type: 'number', min: 5, step: 5, placeholder: 'domyślnie z usługi' });
  const customBuffer = h('input', { type: 'number', min: 0, step: 5, placeholder: 'domyślnie z usługi' });
  const customBox = h('div', { class: 'inline-fields', style: 'margin-top:.75rem' },
    field('Godzina rozpoczęcia', customTime, 'Wielokrotność 15 minut'),
    field('Czas trwania (min)', customDuration),
    field('Bufor po wizycie (min)', customBuffer));
  customBox.hidden = true;
  const comment = h('textarea', { placeholder: 'Np. pacjent dzwonił, prosi o przypomnienie SMS' });
  const submit = h('button', { class: 'btn', disabled: true }, 'Utwórz rezerwację');
  const summary = h('div');

  const update = () => {
    const ready = patient && picked.doctor && (custom.checked ? picked.date && customTime.value : picked.slot);
    submit.disabled = !ready;
    customBox.hidden = !custom.checked;
    summary.replaceChildren(ready ? h('div', { class: 'alert info' },
      `${patient.firstName} ${patient.lastName} · ${picked.service.name} · lek. dent. ${picked.doctor.firstName || ''} ${picked.doctor.lastName || ''} · `,
      custom.checked ? `${fmt.plainDate(picked.date)} ${customTime.value}` : fmt.dateTime(picked.slot.startAt)) : '');
  };
  custom.addEventListener('change', update);
  customTime.addEventListener('input', update);

  const picker = slotPicker({ onChange: (st) => { picked = st; update(); } });

  submit.addEventListener('click', () => busy(submit, async () => {
    const body = {
      patientId: patient.id, doctorId: picked.doctor.id, serviceId: picked.service.id,
      startAt: custom.checked ? warsawIso(picked.date, customTime.value) : picked.slot.startAt,
      comment: comment.value.trim() || null,
    };
    if (custom.checked && customDuration.value) body.durationMin = Number(customDuration.value);
    if (custom.checked && customBuffer.value !== '') body.bufferMin = Number(customBuffer.value);
    try {
      await API.post(API.recp('/appointments'), body);
      toast('Rezerwacja utworzona i potwierdzona.');
      go(`#/kalendarz?data=${ymdOf(body.startAt)}`);
    } catch (e) { toastError(e); }
  }));

  renderPatient();
  mount(h('div', {},
    pageHead('Nowa rezerwacja', 'Rezerwacja przez recepcję jest od razu potwierdzona.'),
    h('div', { class: 'card' }, h('h3', {}, 'Pacjent'), patientBox),
    h('div', { class: 'card' }, picker,
      h('label', { class: 'checkbox', style: 'margin-top:1rem' }, custom, 'Termin niestandardowy (własna godzina, czas trwania lub bufor)'),
      customBox),
    h('div', { class: 'card' }, summary, field('Komentarz', comment), h('div', { class: 'row end' }, submit))));
};
