/* Strony publiczne: start, cennik (dla recepcji/admina — z edycją), logowanie, rejestracja, zmiana hasła. */
const Pages = {};

Pages.home = async () => {
  const services = await API.get(API.recp('/services'));
  const ctaHref = Session.user ? (HOME[Session.role()] || '#/') : '#/rejestracja';
  mount(h('div', {},
    h('section', { class: 'hero' },
      h('h1', {}, 'Zadbaj o swój uśmiech'),
      h('p', {}, 'Nowoczesna stomatologia zachowawcza, chirurgia i higienizacja. Umów wizytę online w kilka minut — wybierz usługę, lekarza i wolny termin.'),
      h('div', { class: 'row' },
        h('a', { class: 'btn', href: Session.role() === 'PATIENT' ? '#/umow' : ctaHref },
          Session.user ? 'Przejdź do panelu' : 'Umów wizytę online'),
        h('a', { class: 'btn ghost', href: '#/uslugi' }, 'Zobacz cennik'))),
    h('h2', {}, 'Nasze usługi'),
    h('div', { class: 'grid grid-3' }, services.map(serviceCard)),
    h('div', { class: 'card', style: 'margin-top:1.5rem' },
      h('h2', {}, 'Jak umówić wizytę?'),
      h('ol', {},
        h('li', {}, 'Załóż konto pacjenta (wystarczy e-mail i hasło).'),
        h('li', {}, 'Wybierz usługę, lekarza i wolny termin.'),
        h('li', {}, 'Recepcja potwierdzi rezerwację — status zobaczysz w zakładce „Moje wizyty”.'),
        h('li', {}, 'Przy pierwszej wizycie zabierz dokument tożsamości — po weryfikacji zobaczysz historię leczenia.')))));
};

function serviceCard(s) {
  return h('div', { class: 'card service-card' },
    h('h3', {}, s.name),
    h('div', { class: 'muted small' }, s.description || ''),
    h('div', { class: 'spacer' }),
    h('div', { class: 'row' }, h('span', { class: 'price' }, fmt.money(s.price)),
      h('span', { class: 'spacer' }), h('span', { class: 'muted small' }, fmt.minutes(s.durationMin))));
}

Pages.services = async () => {
  const canEdit = ['RECEPTIONIST', 'ADMIN'].includes(Session.role());
  const services = await API.get(API.recp('/services'));
  if (!canEdit) {
    mount(h('div', {}, pageHead('Cennik usług', 'Ceny w PLN. Ostateczny koszt ustala lekarz po badaniu.'),
      h('div', { class: 'card table-wrap' }, h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, 'Usługa'), h('th', {}, 'Czas'), h('th', { class: 'num' }, 'Cena'))),
        h('tbody', {}, services.map(s => h('tr', {},
          h('td', {}, h('b', {}, s.name), h('div', { class: 'muted small' }, s.description || '')),
          h('td', {}, fmt.minutes(s.durationMin)),
          h('td', { class: 'num' }, fmt.money(s.price)))))))));
    return;
  }

  const editForm = (s) => {
    const form = h('form', { class: 'card' },
      h('h2', {}, s ? 'Edycja usługi' : 'Nowa usługa'),
      field('Nazwa', h('input', { name: 'name', required: true, maxlength: 150, value: s && s.name })),
      field('Opis', h('textarea', { name: 'description' }, s && s.description || '')),
      h('div', { class: 'inline-fields' },
        field('Cena (PLN)', h('input', { name: 'price', type: 'number', min: 0, step: '0.01', required: true, value: s && s.price })),
        field('Czas trwania (min)', h('input', { name: 'durationMin', type: 'number', min: 1, required: true, value: s && s.durationMin })),
        field('Bufor po wizycie (min)', h('input', { name: 'bufferMin', type: 'number', min: 0, required: true, value: s ? s.bufferMin : 0 }))),
      h('div', { class: 'row end' },
        h('button', { type: 'button', class: 'btn secondary', onclick: () => router() }, 'Anuluj'),
        h('button', { class: 'btn' }, 'Zapisz')));
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const d = formData(form);
      const body = { name: d.name, description: d.description || null, price: Number(d.price),
        durationMin: Number(d.durationMin), bufferMin: Number(d.bufferMin) };
      try {
        if (s) await API.put(API.recp(`/services/${s.id}`), body); else await API.post(API.recp('/services'), body);
        toast('Zapisano usługę.');
        router();
      } catch (e) { toastError(e); }
    });
    slot.replaceChildren(form);
    form.querySelector('input').focus();
  };

  const slot = h('div');
  mount(h('div', {},
    pageHead('Usługi', 'Katalog usług kliniki — widoczny dla pacjentów przy rezerwacji.',
      h('button', { class: 'btn', onclick: () => editForm(null) }, '+ Dodaj usługę')),
    slot,
    h('div', { class: 'card table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, 'Usługa'), h('th', {}, 'Czas + bufor'), h('th', { class: 'num' }, 'Cena'), h('th', {}))),
      h('tbody', {}, services.length ? services.map(s => h('tr', {},
        h('td', {}, h('b', {}, s.name), h('div', { class: 'muted small' }, s.description || '')),
        h('td', {}, `${s.durationMin} + ${s.bufferMin} min`),
        h('td', { class: 'num' }, fmt.money(s.price)),
        h('td', { class: 'num' },
          h('button', { class: 'btn secondary small', onclick: () => editForm(s) }, 'Edytuj'), ' ',
          h('button', {
            class: 'btn danger small', onclick: async (ev) => {
              if (!confirm(`Ukryć usługę „${s.name}”? Nie będzie dostępna do rezerwacji.`)) return;
              await busy(ev.target, async () => {
                try { await API.del(API.recp(`/services/${s.id}`)); toast('Usługa ukryta.'); router(); } catch (e) { toastError(e); }
              });
            },
          }, 'Ukryj')))) : h('tr', {}, h('td', { colspan: 4 }, emptyState('Brak usług.'))))))));
};

Pages.login = async ({ query }) => {
  if (Session.user) { go(HOME[Session.role()] || '#/'); return; }
  const form = h('form', { class: 'card auth-card' },
    h('h1', {}, 'Logowanie'),
    h('p', { class: 'muted' }, 'Zaloguj się, aby umówić wizytę lub przejść do panelu.'),
    field('E-mail', h('input', { name: 'email', type: 'email', required: true, autocomplete: 'username' })),
    field('Hasło', h('input', { name: 'password', type: 'password', required: true, autocomplete: 'current-password' })),
    h('button', { class: 'btn', style: 'width:100%' }, 'Zaloguj się'),
    h('p', { class: 'small muted', style: 'text-align:center' }, 'Nie masz konta? ', h('a', { href: '#/rejestracja' }, 'Zarejestruj się')));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = form.querySelector('button');
    await busy(btn, async () => {
      try {
        const res = await API.post(API.auth('/auth/login'), formData(form));
        Session.user = res.user;
        toast(`Witaj, ${res.user.first_name}!`);
        go(query.get('next') || HOME[res.user.role] || '#/');
      } catch (e) { toastError(e); }
    });
  });
  mount(form);
  form.querySelector('input').focus();
};

Pages.register = async () => {
  if (Session.user) { go(HOME[Session.role()] || '#/'); return; }
  const form = h('form', { class: 'card auth-card' },
    h('h1', {}, 'Załóż konto pacjenta'),
    h('div', { class: 'inline-fields' },
      field('Imię', h('input', { name: 'first_name', required: true, maxlength: 100, autocomplete: 'given-name' })),
      field('Nazwisko', h('input', { name: 'last_name', required: true, maxlength: 100, autocomplete: 'family-name' }))),
    field('E-mail', h('input', { name: 'email', type: 'email', required: true, autocomplete: 'email' })),
    field('Telefon', h('input', { name: 'phone', type: 'tel', pattern: '\\+?[0-9 ]{7,20}', placeholder: '+48 500 000 000', autocomplete: 'tel' })),
    field('Hasło', h('input', { name: 'password', type: 'password', required: true, minlength: 8, autocomplete: 'new-password' }), 'Co najmniej 8 znaków.'),
    h('button', { class: 'btn', style: 'width:100%' }, 'Zarejestruj się'),
    h('p', { class: 'small muted', style: 'text-align:center' }, 'Masz już konto? ', h('a', { href: '#/logowanie' }, 'Zaloguj się')));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const data = formData(form);
    await busy(form.querySelector('button'), async () => {
      try {
        await API.post(API.auth('/auth/register'), data);
        const res = await API.post(API.auth('/auth/login'), { email: data.email, password: data.password });
        Session.user = res.user;
        toast('Konto zostało utworzone. Możesz umówić wizytę.');
        go('#/umow');
      } catch (e) { toastError(e); }
    });
  });
  mount(form);
};

Pages.changePassword = async () => {
  const form = h('form', { class: 'card auth-card' },
    h('h1', {}, 'Zmiana hasła'),
    field('Obecne hasło', h('input', { name: 'old_password', type: 'password', required: true, autocomplete: 'current-password' })),
    field('Nowe hasło', h('input', { name: 'new_password', type: 'password', required: true, minlength: 8, autocomplete: 'new-password' }), 'Co najmniej 8 znaków.'),
    h('button', { class: 'btn', style: 'width:100%' }, 'Zmień hasło'));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    await busy(form.querySelector('button'), async () => {
      try {
        await API.post(API.auth('/auth/change-password'), formData(form));
        toast('Hasło zostało zmienione.');
        form.reset();
      } catch (e) { toastError(e); }
    });
  });
  mount(form);
};
