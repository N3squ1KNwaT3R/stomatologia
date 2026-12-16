/* Panel lekarza: wizyty na dzień, karta wizyty (wywiad, rozpoznanie, wykonane usługi), alergie, historia. */

Pages.doctorDay = async ({ query }) => {
  const date = query.get('data') || todayYmd();
  const list = (await API.get(API.recp('/doctor/appointments'), { date }))
    .filter(a => a.status !== 'CANCELLED' || query.get('anulowane'));
  // Plakietka z alergiami przy każdym pacjencie
  const patientIds = [...new Set(list.map(a => a.patientId))];
  const allergies = Object.fromEntries(await Promise.all(patientIds.map(async (pid) =>
    [pid, await API.get(API.user(`/patients/${pid}/allergies`)).catch(() => [])])));

  const nav = (d) => go(`#/lekarz?data=${d}`);
  mount(h('div', {},
    pageHead('Moje wizyty', fmt.dayLong(date),
      h('button', { class: 'btn secondary small', onclick: () => nav(addDays(date, -1)) }, '← Poprzedni'),
      h('button', { class: 'btn secondary small', onclick: () => nav(todayYmd()) }, 'Dziś'),
      h('button', { class: 'btn secondary small', onclick: () => nav(addDays(date, 1)) }, 'Następny →'),
      h('input', { type: 'date', value: date, style: 'width:auto', onchange: (ev) => nav(ev.target.value) })),
    h('div', { class: 'card' }, list.length ? list.map(a => {
      const severe = (allergies[a.patientId] || []).filter(x => x.severity === 'SEVERE');
      return h('div', { class: 'list-item' },
        h('div', { class: 'time' }, `${fmt.time(a.startAt)}–${fmt.time(a.endAt)}`),
        h('div', { style: 'flex:1;min-width:220px' },
          h('b', {}, a.patientName), ' ',
          severe.length ? h('span', { class: 'badge SEVERE', title: severe.map(x => x.allergen).join(', ') }, '⚠ alergia: ' + severe.map(x => x.allergen).join(', ')) : null,
          h('div', { class: 'muted small' }, a.serviceName + (a.room ? ` · gabinet ${a.room}` : '')),
          a.comment ? h('div', { class: 'small' }, '💬 ' + a.comment) : null),
        statusBadge(a.status),
        ['SCHEDULED', 'COMPLETED'].includes(a.status)
          ? h('a', { class: 'btn small' + (a.status === 'COMPLETED' ? ' secondary' : ''), href: `#/lekarz/wizyta/${a.id}?data=${date}` },
            a.status === 'COMPLETED' ? 'Karta wizyty' : 'Przyjmij pacjenta')
          : null);
    }) : emptyState('Brak wizyt w tym dniu.'))));
};

Pages.doctorVisit = async ({ params, query }) => {
  const apptId = Number(params[0]);
  let appt = null;
  const date = query.get('data') || todayYmd();
  appt = (await API.get(API.recp('/doctor/appointments'), { date })).find(a => a.id === apptId);
  if (!appt) {
    mount(h('div', { class: 'alert warn' }, 'Nie znaleziono rezerwacji w wybranym dniu. ', h('a', { href: '#/lekarz' }, 'Wróć do listy')));
    return;
  }
  const [patient, allergies, history, services, visit] = await Promise.all([
    API.get(API.recp(`/patients/${appt.patientId}`)),
    API.get(API.user(`/patients/${appt.patientId}/allergies`)),
    API.get(API.user(`/patients/${appt.patientId}/history`)),
    API.get(API.recp('/services')),
    API.get(API.user(`/visits/by-appointment/${apptId}`)).catch((e) => { if (e.status === 404) return null; throw e; }),
  ]);
  const name = await doctorNames();
  const reload = () => router();

  // --- lewa kolumna: pacjent, alergie
  const patientCard = h('div', { class: 'card' },
    h('h2', {}, `${patient.firstName} ${patient.lastName}`),
    h('dl', { class: 'props' },
      h('dt', {}, 'PESEL'), h('dd', {}, patient.pesel || '—'),
      h('dt', {}, 'Data urodzenia'), h('dd', {}, fmt.plainDate(patient.dateOfBirth)),
      h('dt', {}, 'Telefon'), h('dd', {}, patient.phone || '—'),
      patient.notes ? [h('dt', {}, 'Uwagi'), h('dd', {}, patient.notes)] : null),
    h('h3', { style: 'margin-top:1rem' }, 'Alergie'),
    allergiesEditor(patient.id, allergies));

  // --- prawa kolumna: wizyta
  let visitPanel;
  if (!visit) {
    visitPanel = h('div', { class: 'card' },
      h('h2', {}, 'Wizyta'),
      h('p', {}, `${fmt.dateTime(appt.startAt)} · ${appt.serviceName}`),
      appt.status === 'SCHEDULED'
        ? h('button', {
          class: 'btn', onclick: (ev) => busy(ev.target, async () => {
            try { await API.post(API.user('/visits'), { appointment_id: apptId }); toast('Wizyta rozpoczęta.'); reload(); } catch (e) { toastError(e); }
          }),
        }, 'Rozpocznij wizytę')
        : h('div', { class: 'alert warn' }, 'Wizytę można rozpocząć tylko dla potwierdzonej rezerwacji.'));
  } else {
    const notes = h('form', {},
      field('Wywiad / skargi pacjenta', h('textarea', { name: 'complaints' }, visit.complaints || '')),
      field('Rozpoznanie', h('textarea', { name: 'diagnosis' }, visit.diagnosis || '')),
      field('Przebieg / opis leczenia', h('textarea', { name: 'summary' }, visit.summary || '')),
      field('Zalecenia dla pacjenta', h('textarea', { name: 'recommendations' }, visit.recommendations || '')),
      h('div', { class: 'row end' }, h('button', { class: 'btn secondary' }, 'Zapisz notatki')));
    const notesBody = () => {
      const b = {};
      for (const k of ['complaints', 'diagnosis', 'summary', 'recommendations']) b[k] = notes.elements[k].value.trim() || null;
      return b;
    };
    notes.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      await busy(notes.querySelector('button'), async () => {
        try { await API.patch(API.user(`/visits/${visit.id}`), notesBody()); toast('Zapisano.'); } catch (e) { toastError(e); }
      });
    });

    const addForm = h('form', { class: 'inline-fields', style: 'align-items:end' },
      field('Usługa', h('select', { name: 'service_id', required: true },
        services.map(s => h('option', { value: s.id, selected: s.id === visit.service_id }, `${s.name} (${fmt.money(s.price)})`)))),
      field('Ząb (FDI)', h('input', { name: 'tooth_number', type: 'number', min: 11, max: 85, placeholder: 'np. 36' })),
      field('Ilość', h('input', { name: 'quantity', type: 'number', min: 1, max: 100, value: 1 })),
      field('Cena (opcjonalnie)', h('input', { name: 'price', type: 'number', min: 0, step: '0.01', placeholder: 'z cennika' })),
      h('div', { class: 'field' }, h('button', { class: 'btn' }, 'Dodaj')));
    addForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const d = formData(addForm);
      const body = { service_id: Number(d.service_id), quantity: Number(d.quantity || 1) };
      if (d.tooth_number) body.tooth_number = Number(d.tooth_number);
      if (d.price) body.price = d.price;
      await busy(addForm.querySelector('button'), async () => {
        try {
          await API.patch(API.user(`/visits/${visit.id}`), notesBody()); // nie gubimy niezapisanych notatek
          await API.post(API.user(`/visits/${visit.id}/performed-services`), body);
          toast('Dodano wykonaną usługę.');
          reload();
        } catch (e) { toastError(e); }
      });
    });

    const finished = !!visit.finished_at;
    visitPanel = h('div', {},
      h('div', { class: 'card' },
        h('div', { class: 'row' }, h('h2', { style: 'margin:0' }, 'Wizyta'), h('span', { class: 'spacer' }),
          finished ? h('span', { class: 'badge COMPLETED' }, 'Zakończona ' + fmt.time(visit.finished_at)) : h('span', { class: 'badge SCHEDULED' }, 'W trakcie')),
        h('p', { class: 'muted' }, `${fmt.dateTime(visit.start_at)} · planowo: ${visit.service_name}`),
        notes),
      h('div', { class: 'card' },
        h('h2', {}, 'Wykonane usługi'),
        visit.performed_services.length ? h('table', {},
          h('thead', {}, h('tr', {}, h('th', {}, 'Usługa'), h('th', {}, 'Ząb'), h('th', { class: 'num' }, 'Ilość'), h('th', { class: 'num' }, 'Cena'), h('th', {}))),
          h('tbody', {}, visit.performed_services.map(p => h('tr', {},
            h('td', {}, p.service_name), h('td', {}, p.tooth_number || '—'), h('td', { class: 'num' }, p.quantity),
            h('td', { class: 'num' }, fmt.money(p.price)),
            h('td', { class: 'num' }, h('button', {
              class: 'btn danger small', onclick: (ev) => busy(ev.target, async () => {
                try { await API.del(API.user(`/visits/${visit.id}/performed-services/${p.id}`)); reload(); } catch (e) { toastError(e); }
              }),
            }, 'Usuń')))),
            h('tr', {}, h('td', { colspan: 3 }, h('b', {}, 'Razem')), h('td', { class: 'num' }, h('b', {}, fmt.money(visit.total))), h('td', {}))))
          : emptyState('Nie dodano jeszcze wykonanych usług.'),
        addForm),
      h('div', { class: 'row end' },
        h('button', {
          class: 'btn' + (finished ? ' secondary' : ''), onclick: (ev) => busy(ev.target, async () => {
            try {
              await API.patch(API.user(`/visits/${visit.id}`), { ...notesBody(), finished: !finished });
              toast(finished ? 'Wizyta wznowiona.' : 'Wizyta zakończona.');
              if (finished) reload(); else go(`#/lekarz?data=${date}`);
            } catch (e) { toastError(e); }
          }),
        }, finished ? 'Wznów edycję' : 'Zakończ wizytę')));
  }

  const past = history.filter(v => !visit || v.id !== visit.id);
  mount(h('div', {},
    pageHead('Przyjęcie pacjenta', `${fmt.dateTime(appt.startAt)} · ${appt.serviceName}`,
      h('a', { class: 'btn secondary', href: `#/lekarz?data=${date}` }, '← Lista wizyt')),
    h('div', { class: 'grid grid-2' }, patientCard, visitPanel),
    h('h2', { style: 'margin-top:1rem' }, 'Historia leczenia'),
    past.length ? past.map(v => visitCard(v, { doctorName: name })) : h('div', { class: 'card' }, emptyState('Brak wcześniejszych wizyt.'))));
};
