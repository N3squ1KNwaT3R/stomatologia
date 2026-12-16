# Klinika Uśmiech — dokumentacja

System do obsługi kliniki stomatologicznej. Pacjent umawia się na wizytę przez internet,
recepcja potwierdza rezerwację, lekarz prowadzi wizytę, a administrator widzi przychody.

---

## 1. Jak uruchomić

Potrzebny jest tylko **Docker**.

```bash
cp .env.example .env                                  # ustawienia (hasła, klucze)
docker compose up --build                             # uruchamia cały system
docker compose exec auth_serv python -m scripts.demo_data   # dane testowe
```

Strona: **http://localhost:8080**

Konta testowe (hasło dla wszystkich: `password123`):

| Rola | Login |
|---|---|
| Administrator | `admin@clinic.com` |
| Recepcja | `recp@clinic.com` |
| Lekarz | `doctor1@clinic.com`, `doctor2@clinic.com` |
| Pacjent (zweryfikowany) | `piotr.zielinski@example.com` |
| Pacjent (niezweryfikowany) | `tomek.lewandowski@example.com` |

Aby wyłączyć system: `docker compose down`.
Aby zacząć od pustej bazy: `docker compose down -v`.

---

## 2. Główny scenariusz

1. **Pacjent** zakłada konto na stronie.
2. **Pacjent** wybiera usługę, lekarza, dzień i godzinę. Rezerwacja ma status *Oczekuje na potwierdzenie*.
3. **Recepcja** potwierdza rezerwację. Status zmienia się na *Potwierdzona*.
4. **Lekarz** przyjmuje pacjenta: wpisuje wywiad, rozpoznanie i wykonane usługi, potem kończy wizytę.
   Rezerwacja ma status *Zakończona*.
5. **Administrator** widzi przychód w zakładce *Przychody*.

---

## 3. Co może każda rola

### Pacjent
- **Umów wizytę** — wybór usługi, lekarza i wolnego terminu.
- **Moje wizyty** — lista rezerwacji, można anulować nadchodzącą wizytę.
- **Historia leczenia** — wizyty i alergie. Dostępna dopiero **po weryfikacji tożsamości** w recepcji.

### Recepcja
- **Do potwierdzenia** — rezerwacje z internetu: *Potwierdź* lub *Anuluj*.
- **Kalendarz** — wizyty wszystkich lekarzy w wybranym dniu.
- **Pacjenci** — wyszukiwanie (nazwisko, PESEL, telefon), nowa karta, edycja danych,
  **weryfikacja tożsamości**, alergie, historia wizyt.
- **Nowa rezerwacja** — umówienie pacjenta. Rezerwacja jest od razu potwierdzona.
  Można ustawić własną godzinę, czas trwania i przerwę po wizycie.
- **Usługi** — dodawanie, zmiana ceny, ukrywanie usług.

### Lekarz
- **Moje wizyty** — lista pacjentów na dany dzień. Ciężkie alergie są oznaczone na czerwono.
- **Przyjmij pacjenta** — karta wizyty: wywiad, rozpoznanie, opis leczenia, zalecenia,
  wykonane usługi (z numerem zęba), przycisk *Zakończ wizytę*. Obok: dane pacjenta, alergie, historia leczenia.

### Administrator
- **Przychody** — suma za okres, wykres dzienny, podział na usługi.
- **Kalendarz** i **Pacjenci** — podgląd.
- **Usługi** — zarządzanie cennikiem.
- **Personel** — nowi pracownicy, usługi lekarzy i ich godziny pracy.

---

## 4. Ważne zasady

- Rezerwacja z internetu musi zostać **potwierdzona przez recepcję**.
- Dwie wizyty u tego samego lekarza **nie mogą się nakładać** (razem z przerwą po wizycie).
- Wolne terminy są co **15 minut** i tylko w godzinach pracy lekarza.
- Pacjent widzi **tylko swoje** wizyty. Lekarz może edytować **tylko swoje** wizyty.
- Cena wykonanej usługi jest zapisywana w chwili wizyty. Późniejsza zmiana cennika nie zmienia starych rozliczeń.
- Wszystkie godziny są w strefie czasowej **Europe/Warsaw**.

---

## 5. Jak to jest zbudowane

```
Przeglądarka
     │
   nginx  (http://localhost:8080)
     ├── /            → strona (HTML, CSS, JavaScript)
     ├── /api/auth/   → auth_serv
     ├── /api/recp/   → recp_serv
     └── /api/user/   → user_serv
                          │
                    PostgreSQL (baza „clinic”)
```

| Część | Technologia | Za co odpowiada |
|---|---|---|
| `auth_serv` | Python, FastAPI | konta, logowanie, token JWT |
| `recp_serv` | Java, Spring Boot | pacjenci, usługi, lekarze, godziny pracy, rezerwacje, wolne terminy |
| `user_serv` | Python, FastAPI | wizyty, wykonane usługi, alergie, historia, przychody |
| `frontend/` | HTML, CSS, JavaScript (bez frameworków) | strona po polsku |
| `nginx` | nginx | jeden adres dla strony i wszystkich API |

Po zalogowaniu przeglądarka dostaje token JWT w ciasteczku. Każdy serwis sam sprawdza ten token.
Serwisy rozmawiają ze sobą przez adresy `/internal/...` — z zewnątrz są one niedostępne.

Dokumentacja API (Swagger):
- auth_serv — http://localhost:8001/docs
- recp_serv — http://localhost:8002/swagger-ui.html
- user_serv — http://localhost:8003/docs

---

## 6. Najczęstsze problemy

| Problem | Rozwiązanie |
|---|---|
| Port 5432 jest zajęty | Wyłącz lokalnego PostgreSQL albo zmień port bazy w `docker-compose.yml` |
| Brak usług i lekarzy na stronie | Uruchom `docker compose exec auth_serv python -m scripts.demo_data` |
| Pacjent nie widzi historii leczenia | Recepcja musi kliknąć *Zweryfikuj tożsamość* w karcie pacjenta |
| Brak wolnych terminów | Lekarz nie pracuje w tym dniu albo wszystkie terminy są zajęte — wybierz inny dzień |
