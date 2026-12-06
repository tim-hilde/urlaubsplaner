# Urlaubsplaner

Einfacher Urlaubsplaner für Arbeitnehmer in Deutschland. Jahresansicht mit Feiertagen je Bundesland, halben und ganzen Urlaubstagen, Brückentag-Vorschlägen und Statistik. Läuft komplett im Browser, speichert lokal, keine Anmeldung. Optional werden die Daten verschlüsselt über ein privates GitHub-Repo zwischen Geräten abgeglichen.

## Lokal entwickeln

```bash
npm install
npm run dev       # http://localhost:5173
npm test          # Vitest unit tests
npm run build     # baut nach dist/
npm run preview   # served den Build lokal
```

## Auf GitHub Pages deployen

Einmalig in den Repository-Einstellungen:

1. Settings → Pages
2. Build and deployment → Source: **GitHub Actions**

Danach: jeder Push auf `main` triggert den Workflow (`.github/workflows/deploy.yml`), der baut, testet und auf `https://<user>.github.io/urlaubsplaner/` deployed.

## Daten

Alle Eingaben (Jahr, Bundesland, Urlaubsanspruch pro Jahr, geplante Urlaubstage) werden lokal im Browser unter dem `localStorage`-Prefix `urlaubsplaner.v1.` gespeichert. Kein Server, kein Account, keine Cookies.

Ohne Sync bleibt alles lokal. Mit Sync liegen Bundesland, Urlaubsanspruch und Urlaubstage verschlüsselt (AES-GCM, Schlüssel per PBKDF2 aus deinem Passwort) als `urlaubsplaner.enc.json` in einem privaten GitHub-Repo. Das Passwort verlässt den Browser nie. Jahr, Farbschema und Feiertags-Cache werden nicht synchronisiert.

## Sync einrichten

1. Privates Repo `urlaubsplaner-data` auf GitHub anlegen.
2. Fine-grained Token anlegen: Repository access „Only select repositories“ → `urlaubsplaner-data`. Permissions → Contents „Read and write“. Expiration „No expiration“.
3. In der App: Sync → Repo, Token, Passwort → „Einrichten“.
4. Den angezeigten Sync-Code im Passwort-Manager speichern.
5. Auf jedem weiteren Gerät: Sync → Sync-Code einfügen → „Verbinden“. Liegen auf GitHub schon Daten, ersetzen sie die Daten auf diesem Gerät.

Nach einem gelöschten Browser-Cache reicht der Sync-Code, um alle Daten zurückzuholen.

## Feiertage

- Primäre Quelle: [feiertage-api.de](https://feiertage-api.de/) (kostenlos, JSON, deutsche Namen)
- Fallback bei API-Ausfall: lokale Berechnung über den Meeus/Easter-Algorithmus plus Bundesland-spezifische Regeln
- Schulferien: von [openholidaysapi.org](https://openholidaysapi.org/), nur geladen, solange „Schulferien zeigen“ aktiv ist
- Cache: pro `(Jahr, Bundesland)` in `localStorage`. Stale-while-revalidate. Manueller Refresh über den Status-Badge oder den "Feiertage neu laden"-Button

## Bedienung

- **Klick** auf einen Werktag: ganzer Urlaubstag (gold gefüllt)
- **Erneuter Klick**: halber Urlaubstag (gold-Dreieck)
- **Dritter Klick**: leer
- Feiertage und Wochenenden sind nicht klickbar
- **Brückentage**: Klick auf einen Vorschlag setzt alle dazugehörigen Tage als ganze Urlaubstage; erneuter Klick entfernt sie wieder
- **Touch-Geräte**: Wischen scrollt nur. Einen Tag etwa eine halbe Sekunde halten, dann ziehen, um einen Zeitraum zu markieren
- **Schulferien zeigen** (Legende): zeigt unter jedem Tag, an dem mindestens ein Bundesland Schulferien hat, eine Linie. Je mehr Länder Ferien haben, desto kräftiger die Linie (1–3, 4–9, ab 10 Länder); per Hover erscheinen die Bundesländer
