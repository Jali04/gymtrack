# 11 · Rechtliches (Impressum, AGB, Haftung, Lizenzen)

> Ziel: Die App ist rechtlich so aufgestellt, dass keine Abmahnung und keine Store-Ablehnung droht.

**Keine Rechtsberatung.** Diese Liste zeigt, *woran* du denken musst. Für die Texte Generatoren nutzen (eRecht24, IT-Recht Kanzlei, Händlerbund) und vor Monetarisierung einmal anwaltlich prüfen lassen.

## Impressum

> **In Arbeit:** Entwurf in PR #68 (`legal/impressum.html`), Name/Anschrift/E-Mail werden ergänzt, sobald die eigene Domain und Support-Adresse stehen.

Du sitzt in **Österreich**, deshalb gilt in erster Linie österreichisches Recht: Informationspflichten nach **§ 5 E-Commerce-Gesetz (ECG)** und Offenlegung nach **§ 25 Mediengesetz**. Für deutsche Nutzer ist das deutsche Pendant **§ 5 DDG** (früher TMG); inhaltlich deckt ein vollständiges österreichisches Impressum das in der Regel ab. Generatoren für Österreich: z. B. WKO-Musterimpressum.

Pflicht für „geschäftsmäßige" Dienste, das umfasst in der Praxis jede öffentlich angebotene App, auch kostenlos, sobald sie nicht rein privat ist. Inhalt: Name, ladungsfähige Anschrift (kein Postfach), E-Mail, ggf. Telefon/Kontaktformular, ggf. USt-ID. Erreichbar mit max. 2 Klicks, in der App (z. B. Einstellungen → „Impressum & Datenschutz") und auf der Website.

Wenn du deine Privatadresse nicht veröffentlichen willst: Impressum-Service / Geschäftsadresse mieten (ladungsfähig muss sie sein).

## Datenschutzerklärung
Siehe [02-datenschutz-dsgvo.md](02-datenschutz-dsgvo.md).

## Nutzungsbedingungen (AGB)

Bei einer kostenlosen App nicht zwingend, aber sinnvoll:
- **Kein medizinischer Rat:** „DSCPLN ersetzt keine ärztliche Beratung. Trainingsvorschläge (inkl. Wiedereinstieg nach Krankheit, Coach-Hinweise) sind allgemeine Informationen. Bei Beschwerden Arzt fragen." Diesen Hinweis auch **in der App** beim Comeback/Krankheitsmodus und beim Coach anzeigen. ✅ *(erledigt in PR #66)*
- Haftungsbegrenzung (im Rahmen des deutschen Rechts: Vorsatz/grobe Fahrlässigkeit und Leben/Körper/Gesundheit lassen sich nicht ausschließen).
- Regeln zur Kontonutzung, Kündigung/Löschung, Änderungen der Bedingungen.
- Claude-Connector: Nutzung von Claude unterliegt Anthropics Bedingungen; DSCPLN ist nicht mit Anthropic verbunden. Kein Anthropic-Logo/-Branding ohne Erlaubnis verwenden.

Sobald **Abos/Bezahlung** kommen: AGB, Widerrufsbelehrung (14 Tage, bei digitalen Inhalten mit Verzicht), **Kündigungsbutton** (§ 312k BGB) im Web, Preisangaben, ggf. Gewerbeanmeldung und Steuern (Kleinunternehmerregelung prüfen). Bei Store-Käufen übernehmen Apple/Google einen Teil (Widerruf, Abrechnung).

## Gewerbe
In Österreich: Gewerbeanmeldung über das Unternehmensserviceportal bzw. die WKO, Steuerfragen mit dem Finanzamt/Steuerberater klären. Abo-Verträge mit Verbrauchern unterliegen dem KSchG und dem FAGG (Widerrufsrecht im Fernabsatz).

Eine kostenlose App ohne Einnahmeabsicht ist meist kein Gewerbe. Mit Abos, Werbung oder Spenden mit Gegenleistung schon → Gewerbeanmeldung, Finanzamt. Beim Finanzamt/Steuerberater klären, bevor Geld fließt.

## Marke & Name
- „DSCPLN" auf Kollisionen prüfen: DPMA-Register, EUIPO (TMview), App Stores. Ggf. Wortmarke anmelden (DPMA ab ~290 €), bevor du Reichweite aufbaust.
- Domain(s) sichern.

## Lizenzen (Open Source)

- Bereits gut: `LICENSES/` für das Body-Muscles-Asset (Apache-2.0) inkl. NOTICE.
- Für jede eingebundene Bibliothek die Lizenz notieren: supabase-js (MIT), canvas-confetti (ISC), html5-qrcode (Apache-2.0), Fonts (SIL OFL). Eine Seite „Open-Source-Lizenzen" in der App ist Best Practice und bei Apache-2.0 faktisch Pflicht (NOTICE weitergeben).
- **Open Food Facts:** Daten unter ODbL, Bilder unter CC BY-SA → Quellenangabe „Daten von Open Food Facts" in der Nutrition-Ansicht. User-Agent mit App-Namen setzen (deren API-Regeln).
- ✅ **Eigene Lizenz** *(erledigt in PR #66: proprietär, „alle Rechte vorbehalten“, Font-Lizenzen in `LICENSES/`)*: Das Repo `Jali04/gymtrack` ist öffentlich, hatte aber keine `LICENSE`-Datei. Ohne Lizenz gilt „alle Rechte vorbehalten" (darf niemand nutzen) – bewusst entscheiden: proprietär (dann ausdrücklich so vermerken) oder Open Source (MIT/AGPL). Wenn proprietär: überlegen, ob das Repo privat sein soll (GitHub Pages geht mit privaten Repos nur im bezahlten Plan; alternativ Cloudflare Pages/Netlify).

## Barrierefreiheit
Siehe [09-accessibility.md](09-accessibility.md) (BFSG eher nicht anwendbar, aber sinnvoll).

## Medizinprodukte-Abgrenzung
Solange die App Training dokumentiert und allgemeine Vorschläge macht, ist sie kein Medizinprodukt. Vorsicht bei Formulierungen wie „Therapie", „Reha nach Verletzung", „diagnostiziert", „heilt". Comeback-Funktion als „Wiedereinstieg ins Training" beschreiben.
