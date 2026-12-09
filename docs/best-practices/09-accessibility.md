# 09 · Accessibility (Barrierefreiheit)

> Ziel: Die App ist mit Screenreader, großer Schrift, ohne Farbsehen und mit einer Hand bedienbar. Das hilft allen, auch verschwitzt mit Handschuhen im Gym.

Maßstab: **WCAG 2.2, Stufe AA**. Rechtlich: Der European Accessibility Act (seit Juni 2025, in Deutschland das BFSG) betrifft vor allem E-Commerce, Banking und Ähnliches; eine Fitness-App eines Kleinstunternehmens fällt eher nicht darunter. Sobald es In-App-Käufe/Abos gibt, neu prüfen. Unabhängig davon prüfen beide App-Stores Grundfunktionen von VoiceOver/TalkBack.

## Checkliste für DSCPLN

### Semantik
- [ ] Klickbare Elemente sind `<button>` oder `<a>`, keine `<div onclick>`. Wo `div` nötig ist: `role="button"`, `tabindex="0"` und Enter/Space-Handler.
- [ ] Icon-only-Buttons (✨, ➕, ⚙️, Timer, FAB „+ Übung") haben `aria-label`.
- [ ] Emojis als Bedeutungsträger: `aria-hidden="true"` auf dem Emoji und Text daneben, oder ein Label.
- [ ] Jedes Eingabefeld hat ein sichtbares `<label>` (Platzhalter reichen nicht). Gewichts-/Wiederholungsfelder: `inputmode="decimal"` bzw. `numeric`.
- [ ] `<html lang>` wechselt mit der App-Sprache (`de`/`en`).

### Modals
- [ ] `role="dialog"`, `aria-modal="true"`, `aria-labelledby` auf den Titel.
- [ ] Fokus springt beim Öffnen ins Modal, bleibt drin (Focus Trap), geht beim Schließen zurück zum Auslöser.
- [ ] Escape schließt.

### Sichtbarkeit
- [ ] Kontrast Text ≥ 4,5:1, große Schrift/Icons ≥ 3:1. Dunkles Theme mit grauer Sekundärschrift besonders prüfen.
- [ ] Information nie nur über Farbe (z. B. Abwesenheitsrahmen `mode-frame-*`, Muskel-Heatmap, PR-Markierungen): zusätzlich Icon/Text/Muster.
- [ ] Sichtbarer Fokusrahmen (`:focus-visible`).
- [ ] Text skaliert bis 200 % ohne abgeschnittene Inhalte (iOS „Größerer Text", Android Schriftgröße). Schriftgrößen in `rem`, nicht `px`.
- [ ] Kein `user-scalable=no` / `maximum-scale=1` im Viewport (ist aktuell korrekt nicht gesetzt).

### Bewegung & Zeit
- [ ] `@media (prefers-reduced-motion: reduce)` schaltet Splash-Animation, Konfetti und Seitenübergänge ab.
- [ ] Rest-Timer: zusätzlich zum Ton/Vibration eine sichtbare und eine `aria-live="polite"`-Ansage.
- [ ] Toasts: `role="status"` bzw. `aria-live`, lange genug sichtbar.

### Touch
- [ ] Touch-Ziele mindestens 44×44 px (Apple) bzw. 48×48 dp (Android), besonders Satz-abhaken, +/- Buttons.
- [ ] Wichtige Aktionen auch ohne Swipe/Long-Press erreichbar.

## Testen
1. **Lighthouse Accessibility-Score** (Ziel ≥ 95) und **axe DevTools** (Browser-Extension), automatisierbar mit `@axe-core/playwright` in der CI.
2. **Manuell:** einmal ein komplettes Workout mit **VoiceOver** (iOS) oder **TalkBack** (Android) durchspielen. Das findet mehr als jedes Tool.
3. Nur mit Tastatur bedienen (Desktop).
