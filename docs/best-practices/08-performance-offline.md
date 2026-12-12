# 08 · Performance & Offline

> Ziel: Die App öffnet sich im Gym mit schlechtem Netz in unter 2 Sekunden und verliert nie einen eingetragenen Satz.

## Was schon gut ist

- Service Worker mit Precache aller Assets, App läuft offline.
- Daten zuerst lokal (`localStorage`), Sync im Hintergrund: Offline-first.
- Kein Framework, kein Bundle: wenig JavaScript-Overhead im Vergleich zu React-Apps.
- Wake Lock während des Trainings.

## Was verbessert werden sollte

### Ladezeit
- **~850 KB JavaScript** in ~40 Dateien, alle synchron im `<body>` geladen. Messen mit Lighthouse (Chrome DevTools → Lighthouse, Profil „Mobile"). Ziele: LCP < 2,5 s, INP < 200 ms, CLS < 0,1.
- `defer` an alle Skripte (Reihenfolge bleibt erhalten, HTML wird nicht blockiert).
- Selten genutzte Module erst bei Bedarf laden (Barcode-Scanner `html5-qrcode`, Konfetti, Muskelkatalog, Nutrition), z. B. mit dynamischem `<script>`-Insert beim ersten Öffnen der Seite.
- Optional später ein minimaler Build-Schritt (esbuild) für Minifizierung. Nicht nötig, solange Lighthouse gut aussieht.
- Fonts lokal hosten + `font-display: swap` (siehe Datenschutz).

### Speicher
- **`localStorage` ist auf ~5 MB pro Origin begrenzt**, synchron und blockiert den Main-Thread. Mit Base64-Fortschrittsfotos und jahrelanger Trainingshistorie wird das zum Problem (`QuotaExceededError` = Datenverlust-Risiko).
  - ✅ Kurzfristig: `QuotaExceededError` abfangen und dem Nutzer klar sagen, statt still zu scheitern. *(erledigt, `js/db.js`)*
  - Mittelfristig: Auf **IndexedDB** umziehen (z. B. mit der winzigen Bibliothek `idb-keyval`), Fotos als `Blob` statt Base64 (spart ~33 %).
  - ✅ `navigator.storage.persist()` anfragen *(erledigt, `js/db.js`)*, damit der Browser die Daten nicht bei Speicherknappheit löscht (iOS Safari löscht Daten von Web-Apps, die 7 Tage nicht genutzt wurden, *außer* die PWA ist zum Homescreen hinzugefügt).
- Nutzer auf Export/Cloud-Sync als Backup hinweisen, bevor iOS aufräumt.

### Sync
- Bei großen Accounts nicht immer alles laden: inkrementell nach `updated_at > lastSync`.
- Retry mit exponentiellem Backoff, Sync-Status sichtbar („Zuletzt synchronisiert vor 3 Min." / „Offline, 4 Änderungen ausstehend").
- Background Sync API, wo verfügbar (Android/Chrome), als Bonus.

### Service Worker
- Strategie dokumentieren: App-Shell *cache-first*, API *network-only*, Bilder von Open Food Facts *stale-while-revalidate* mit Limit.
- Alte Caches beim `activate` löschen (prüfen, dass das passiert).
- Update-Banner statt stiller Aktualisierung (siehe 05).

### Rendering
- Lange Listen (Historie, Übungen) nicht komplett per `innerHTML` neu bauen, sondern nur geänderte Teile; bei sehr langen Listen paginieren.
- Animationen nur mit `transform`/`opacity`, `prefers-reduced-motion` respektieren (siehe 09).

## Messen statt raten
- Lighthouse vor jedem größeren Release, Ergebnis im PR notieren.
- Test auf einem echten günstigen Android-Gerät mit gedrosseltem Netz (DevTools: „Slow 4G", CPU 4× langsamer).
