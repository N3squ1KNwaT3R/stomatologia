/* Klient API: wszystkie serwisy za jednym adresem (nginx): /api/auth, /api/recp, /api/user.
   Token JWT leży w ciasteczku access_token (HttpOnly) — przeglądarka wysyła go sama.
   recp_serv (Spring) wymaga tokenu CSRF: ciasteczko XSRF-TOKEN -> nagłówek X-XSRF-TOKEN. */
const API = (() => {
  const ERRORS = {
    INVALID_CREDENTIALS: 'Nieprawidłowy e-mail lub hasło.',
    EMAIL_TAKEN: 'Konto z tym adresem e-mail już istnieje.',
    NOT_AUTHENTICATED: 'Zaloguj się, aby kontynuować.',
    UNAUTHORIZED: 'Zaloguj się, aby kontynuować.',
    INVALID_TOKEN: 'Sesja wygasła. Zaloguj się ponownie.',
    FORBIDDEN: 'Brak uprawnień do tej operacji.',
    WRONG_PASSWORD: 'Obecne hasło jest nieprawidłowe.',
    SAME_PASSWORD: 'Nowe hasło musi różnić się od obecnego.',
    VALIDATION_ERROR: 'Sprawdź poprawność wprowadzonych danych.',
    INVALID_REQUEST_BODY: 'Nieprawidłowe dane w formularzu.',
    RESOURCE_NOT_FOUND: 'Nie znaleziono.',
    DATA_INTEGRITY_VIOLATION: 'Dane kolidują z istniejącymi (np. powtórzony PESEL).',
    APPOINTMENT_CONFLICT: 'Ten termin jest już zajęty lub niedostępny.',
    VISIT_EXISTS: 'Wizyta dla tej rezerwacji już istnieje.',
    NOT_YOUR_APPOINTMENT: 'To nie jest Twoja rezerwacja.',
    NOT_YOUR_VISIT: 'Możesz edytować tylko własne wizyty.',
    APPOINTMENT_NOT_SCHEDULED: 'Wizytę można rozpocząć tylko dla potwierdzonej rezerwacji.',
    APPOINTMENT_NOT_FOUND: 'Nie znaleziono rezerwacji.',
    ALLERGY_EXISTS: 'Ta alergia jest już wpisana w karcie pacjenta.',
    PATIENT_NOT_FOUND: 'Nie znaleziono karty pacjenta.',
    PATIENT_NOT_VERIFIED: 'Historia leczenia będzie dostępna po weryfikacji tożsamości w recepcji.',
    SERVICE_NOT_FOUND: 'Nie znaleziono usługi.',
    INVALID_RANGE: 'Nieprawidłowy zakres dat.',
    RECP_UNAVAILABLE: 'System rejestracji jest chwilowo niedostępny.',
    RECP_ERROR: 'Błąd systemu rejestracji. Spróbuj ponownie.',
    RECP_CONFLICT: 'Konflikt w systemie rejestracji.',
    INTERNAL_SERVER_ERROR: 'Wystąpił błąd serwera. Spróbuj ponownie później.',
  };
  // Komunikaty recp_serv po angielsku -> po polsku
  const DETAILS = [
    [/already has an appointment/i, 'Lekarz ma już wizytę w tym czasie. Wybierz inny termin.'],
    [/outside doctor's working hours/i, 'Termin wykracza poza godziny pracy lekarza.'],
    [/must be in the future/i, 'Termin musi być w przyszłości.'],
    [/15-minute boundary/i, 'Godzina musi być wielokrotnością 15 minut (np. 9:00, 9:15).'],
    [/does not provide this service/i, 'Lekarz nie wykonuje tej usługi.'],
    [/Service is not active/i, 'Usługa jest niedostępna.'],
    [/cannot be cancelled/i, 'Tej wizyty nie można już anulować.'],
    [/Only pending appointments can be confirmed/i, 'Potwierdzić można tylko oczekujące rezerwacje.'],
    [/Patient profile not found/i, 'Nie znaleziono karty pacjenta dla tego konta.'],
    [/Doctor profile not found/i, 'Brak profilu lekarza dla tego konta.'],
  ];

  class ApiError extends Error {
    constructor(status, code, detail) {
      super(ApiError.message(code, detail));
      this.status = status;
      this.code = code;
      this.detail = detail;
    }
    static message(code, detail) {
      for (const [re, msg] of DETAILS) if (detail && re.test(detail)) return msg;
      return ERRORS[code] || detail || 'Wystąpił nieoczekiwany błąd.';
    }
  }

  function cookie(name) {
    const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : null;
  }

  async function request(method, url, body) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET' && url.startsWith('/api/recp/')) {
      if (!cookie('XSRF-TOKEN')) await fetch('/api/recp/health', { credentials: 'same-origin' });
      const xsrf = cookie('XSRF-TOKEN');
      if (xsrf) headers['X-XSRF-TOKEN'] = xsrf;
    }
    let res;
    try {
      res = await fetch(url, {
        method, headers, credentials: 'same-origin',
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      throw new ApiError(0, 'NETWORK', 'Brak połączenia z serwerem.');
    }
    if (res.status === 204) return null;
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    if (!res.ok) {
      const detail = data && typeof data.detail === 'string' ? data.detail : null;
      throw new ApiError(res.status, (data && data.code) || 'HTTP_' + res.status, detail);
    }
    return data;
  }

  const qs = (params) => {
    const p = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') p.set(k, v); });
    const s = p.toString();
    return s ? '?' + s : '';
  };

  return {
    ApiError,
    get: (url, params) => request('GET', url + qs(params)),
    post: (url, body) => request('POST', url, body === undefined ? {} : body),
    put: (url, body) => request('PUT', url, body),
    patch: (url, body) => request('PATCH', url, body),
    del: (url) => request('DELETE', url),
    auth: (p) => '/api/auth' + p,
    recp: (p) => '/api/recp' + p,
    user: (p) => '/api/user' + p,
  };
})();
