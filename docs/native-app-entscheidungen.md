# Native App: Entscheidungen

Was Jali für die native App (`mobile/`) entschieden hat. Vor dem Bau lesen, neue Entscheidungen mit Datum ergänzen. Verbindliche Regeln stehen in [`CLAUDE.md`](../CLAUDE.md#native-app-mobile). Ob etwas schon gebaut ist, sagt der Code, nicht diese Liste.

Das Repo ist öffentlich: keine persönlichen Angaben, Zugangsdaten oder Geschäftspläne eintragen.

**Für alles gilt:** Die App schreibt gespeicherte Daten nie von sich aus um und entfernt keine, auch wenn eine Funktion wegfällt. Alte Einträge bleiben lesbar. Ändern oder löschen kann nur der Nutzer selbst.

**Keine Schreiberlaubnis:** Was die App in der Cloud ändern darf, steht in `CLAUDE.md` (Native App, Daten) und wird dort zuerst erweitert, im eigenen PR mit Review durch `database-engineer`.

## Grundsätzliches
- React Native mit Expo und TypeScript, iPhone zuerst, Android danach (2026-12-22).
- Bediengefühl wie bei Instagram, keine Webseite in einer Hülle (2026-12-22).
- Keine 1:1-Kopie der Web-App: Doppeltes und Überladenes ausräumen, Verbesserungen vorschlagen, Jali entscheidet (2026-12-22).
- Ansprechendes Aussehen: Symbole und Akzente, wo sie passen, in Maßen, auf allen Screens (2026-12-23).
- Lokale Trainings kommen nicht in die iCloud-Sicherung; auf Android ist die Google-Sicherung genauso abgeschaltet. Die Cloud der App ist Supabase. Nutzer ohne Konto brauchen vor dem Release einen Export (2026-12-22).

## Training (2026-12-22)
- Anstrengung als „noch mögliche Wiederholungen“ (0 bis 4+) statt RPE-Zahl, dazu ein Hinweis, wann mehr Gewicht dran ist. Gespeichert wird weiter RPE.
- Pause: 2:30 bei Grundübungen, 1:30 bei Isolation; eigene Zeiten haben Vorrang.
- Neben dem Pausentimer nur zwei Timer: im Satz und für Intervalle. Keine freie Stoppuhr.
- Geschätztes Maximalgewicht nur bis 10 Wiederholungen; bei Körpergewichtsübungen Wiederholungsrekorde.
- Scheibenrechner und Aufwärmsätze direkt an der Übung.
- Pausen-Countdown auf dem Sperrbildschirm.

## Ein Trainingsbereich statt Gym und Mobility (2026-12-23)
- Filter Alle/Kraft/Mobility bei Vorlagen (seit 2026-12-27 auf deren eigener Seite), Übungsauswahl und Historie. Dehnübungen fügt man hinzu wie jede andere Übung.
- Tippen auf eine Vorlage zeigt die Vorschau, „Start“ daneben startet sofort.
- Dehnen zählt nicht zu Sätzen und Rekorden. Mobility-Minuten pro Woche werden angezeigt.
- Reine Mobility zählt nicht zum Wochenziel. Die tägliche Mobility-Serie entfällt.
- `workout.domain` wird weiter geschrieben, abgeleitet aus den Übungen.

## Bearbeiten (2026-12-23)
- Alte Workouts direkt in der Historie ändern und löschen, mit Rückgängig.
- Vorlagen mit freiwilligen Zielwerten (z. B. 3 × 8–12); das Gewicht kommt weiter vom letzten Mal.
- Kurzes Übungsformular: Name, Typ, Muskeln (automatisch erkannt), Pause unter „Mehr“. Die „KI-Analyse“ entfällt.
- Eine schon trainierte Übung wird archiviert statt gelöscht.
- Keine Tagestypen „Active Rest“ und „Couch Potato“: Ein Tag ohne Vorlage ist ein Ruhetag.
- Programme auch als Reihenfolge („als Nächstes dran“), damit ein verpasster Tag nicht verloren geht. Feste Wochentage bleiben möglich.
- Krankheit, Urlaub und Deload an einer Stelle eintragen. Nach langer Pause „Leichter starten“ anbieten, auch ohne Claude.

## Fortschritt (2026-12-23)
- Eigener Tab mit einer Übersicht statt vier Unterseiten. Der Kalender steht im Verlauf, und zwar immer: darunter die Trainings des Monats oder des gewählten Tags. Eine Liste ohne Kalender gibt es seit 2027-01-01 nicht mehr.
- Trainings der Woche stehen überall mit dem Ziel: „3 von 6 Trainings“, auch über dem Ziel und in der kleinen Zeile auf der Trainingsseite (Jali, 2026-12-31).
- Eine Wochenkarte: „x von y Trainings“ mit der Muskelfigur, Sätze, Mobility, „Deine Wochen“ und „Ziel ändern“. Die Balken der letzten acht Wochen sind weg, das zeigt schon „Deine Wochen“ (Jali, 2026-12-31). Die Wochenserie pausiert bei Krank und Urlaub.
- Eine Seite je Übung mit Kurve und Bestwerten.
- Muskeln: Sätze pro Woche statt drei verschiedener Ansichten.
- Rekordliste statt Rängen, Trophäen und Abzeichen. Tagesserie, Tonnen-Volumen und Monatsrückblick entfallen.
- Körpergewicht in zwei Tipps mit 7-Tage-Schnitt.
- Fortschrittsfotos liegen nur auf dem Handy und sind mit Face ID geschützt.

## Ernährung und Supplements (2026-12-23)
- Ein Tab „Ernährung“ mit einer Tagesseite statt vier Unterbereichen. Essenspläne bleiben lesbar.
- Supplements nach Tageszeit abhaken, mit „Alle abhaken“. Flammen, Prozentfarben und Farbwahl entfallen. Pausieren statt löschen.
- Zuletzt Gegessenes steht oben, ein „+“ übernimmt die letzte Menge.
- Kalorienrechner mit Untergrenze, ohne „Aggressiv −800“; die Nährwerte ergeben zusammen das Kalorienziel. Ohne eigenes Ziel zeigt die App nur die Summe.
- Mengen in g, ml oder Stück mit sichtbarem Gewicht, keine Ess- und Teelöffel bei neuen Einträgen.
- Ein leerer Vorrat sperrt das Abhaken nicht. Beim Auffüllen fragt die App nach der Menge.
- Barcode-Scanner und Online-Suche als eigener Schritt (Kamera nötig). Gefundene Werte landen beim ersten Mal in einem Formular zum Prüfen; danach merkt sich das Gerät, welches Lebensmittel zum Barcode gehört. Fehlende Werte bleiben leer statt 0.

## Coach, Claude und Einstieg (2026-12-24)
- Kein eigener Coach-Bereich: Hinweise stehen dort, wo man handelt, höchstens einer im Fortschritt, vier Wochen ausblendbar.
- Eine Startseite mit „Ohne Konto starten“ und „Anmelden“, keine Tour.
- Zwei Startvorlagen, Ganzkörper A und B. Gespeichert werden sie erst beim Übernehmen.
- Claude hat eine Seite: verbinden, Fragen, trennen. (Seit 2026-12-27 ein eigener Tab, siehe unten.)
- Das Konto ist vollständig in der App: anlegen, Passwort, Sicherung speichern und einlesen, löschen.
- Keine Abzeichen, Ränge und kein Konfetti. Eine kurze Hilfe statt vieler Erklärungen.
- Nachgeholt werden: Supersätze anlegen, Übung im Training tauschen, Änderungen in die Vorlage übernehmen, Essensplan bearbeiten, Vorlagen teilen, eigene Hantelscheiben.
- Beim Tauschen bleiben eingetragene Sätze stehen, die neue Übung kommt direkt dahinter. Ähnliche Übungen stehen oben.
- Die Vorlage ändert sich nie von selbst: Nach dem Training öffnet sich auf Wunsch das Formular mit dem Vorschlag. Supersätze stehen nicht in der Vorlage.
- Geteilt wird als Text im Format der Web-App, ohne persönliche Notizen. Vor dem Hinzufügen sieht man, was dazukommt.
- Vorhandene Scheiben und Stangen merkt sich nur das Gerät.
- Der Ernährungsplan ist ein einfacher Text. Es gilt immer einer, weitere lassen sich auswählen.
- Ein Wiedereinstiegsplan von Claude steht als Karte auf der Startseite und verschwindet nach der letzten Einheit oder nach Ablauf von selbst. Die geplanten Werte stehen zum Abhaken bereit.
- Ein Training, das wohl vergessen wurde, öffnet sich beim Start nicht von selbst. Die Startseite fragt, ob es beendet werden soll.
- Der Kalender markiert Krank, Urlaub und Deload und nennt sie darunter in Worten.
- Die Dauer eines gespeicherten Trainings lässt sich beim Bearbeiten ändern, der Beginn bleibt.
- Die zehn Startübungen heißen auf Englisch anders. Gespeichert bleibt der deutsche Name, daran erkennen beide Apps die Übung.

## Erstes Ausprobieren auf dem iPhone (2026-12-25)
- Pausenlänge frei auf die Sekunde (0:15 bis 10:00). „Automatisch“ bleibt Standard, 1:00, 1:30, 2:00 und 3:00 sind nur Abkürzungen.
- Verschieben mit Pfeilen direkt an der Übung, auch in Vorlagen und Programmen, statt über ein Menü. Im Training bleibt die Übung dabei unter dem Daumen.
- Zwei Notizen, klar benannt: „Immer bei dieser Übung“ (Stecknadel) und „Nur heute“ (Stift).
- Beim Bearbeiten im Verlauf schließen die Felder bündig ab wie im Training.
- Farbiger Rand auf den Tabs: Krank rot, Urlaub blau und lila mit ruhiger Bewegung, Deload türkis. Nicht im laufenden Training, abschaltbar, still bei „Bewegung reduzieren“. Welcher Modus gilt, steht immer auch als Text da.
- Seitlich wischen wechselt den Tab, zusätzlich zur Leiste. Beide Seiten folgen dem Finger, die Leiste bleibt stehen und ihre Markierung wandert mit. Dafür ist die Leiste eigener Code, ab iOS 26 mit dem Glas von iOS. An den Enden bleibt die Seite stehen. Kurven zum Entlangfahren behalten den Finger, im Kalender wechselt Wischen den Monat.
- Bewegung nur als Antwort auf etwas Geschafftes: Satz, ganze Übung, Rekord, Training. Kein Konfetti, nichts Endloses im Training, nichts, was den nächsten Tipp aufhält.
- Rekorde sind golden. Geschätzte Rekorde bleiben ruhig. Bei Krank, im Deload und mit einem Plan von Claude wird nicht gefeiert. Nach einer Pause gilt das je Übung: Was heute noch leichter startet, bleibt ruhig, was wieder normal läuft, kann golden werden. Die Seite nach dem Training bleibt solange die ruhige.
- Die Muskelkarte zeigt eine anatomische Figur in Grau, trainierte Muskeln sind rot: je kräftiger, desto mehr Sätze. Mann oder Frau ist wählbar und bleibt auf dem Gerät.
- Keine Übungsvideos: weder gekauft noch selbst in 3D animiert.

## Vergleich mit der Web-App (2026-12-25)
Nachgeholt wird, was beim Vergleich gefehlt hat und im Alltag nützt:
- Der Pausentimer lässt sich ausschalten. Das merkt sich nur das Gerät.
- Neben den fertigen Fragen an Claude gibt es ein Feld für die eigene.
- Übungen lassen sich nach Körperregion filtern, auch beim Hinzufügen und Tauschen.
- Wer es genauer will, wählt einzelne Muskeln statt der ganzen Gruppe. Eigene Muskeln aus der Web-App sind wählbar, neue legt die App nicht an.
- Die Kurve einer Kraftübung zeigt auf Wunsch das schwerste Gewicht.
- Heute noch offene Supplements stehen als Zahl am Tab „Ernährung“. Ist nichts mehr offen, aber eins davon wird knapp, steht dort ein Punkt.
- Ein Wiedereinstieg von Claude lässt sich vorzeitig beenden, mit Rückfrage. Er gilt dann auch im Konto als beendet, der Plan bleibt gespeichert.

Bewusst nicht nachgebaut: Schalter für Bildschirm an, AMRAP- und Seilspring-Timer, Rechner für das Maximum, Vorschläge für die nächste Übung, Eiweiß-Hinweis nach dem Training, Pause im Vollbild, Verlauf als Text, weitere Kurven, Löffelgröße bei Supplements, Krank und Urlaub über den Kalendertag, eigener Kalorien-Abstand.

## Claude als eigener Tab (2026-12-27)
- Claude steht als letzter Tab in der Leiste. Die Einstellungen öffnen sich über ein Zahnrad oben rechts, nur im Tab „Training“.
- Einen Chat in der App gibt es weiterhin nicht: Die Frage öffnet Claude selbst.

## Trainingsseite übersichtlicher (2026-12-27)
- Alle Vorlagen stehen auf einer eigenen Seite. Auf der Trainingsseite bleibt dafür nur eine Zeile, wie bei Programmen und Übungen, ohne einzelne Vorlagen. Das heutige Training aus dem aktiven Programm steht dort weiterhin groß mit „Starten“.
- Nach dem Übernehmen der zwei Startvorlagen öffnet sich die Vorlagenseite.
- Kurze Hinweise erklären den Aufbau: Übungen sind Bausteine für Vorlagen, Programme bestehen aus Vorlagen. Sie stehen in den Zeilen der Trainingsseite, auf den leeren Seiten und in der Hilfe.
- Alte Vorlagen rutschen von selbst unter „Länger nicht benutzt“. Das ergibt sich aus dem Verlauf, gespeichert oder archiviert wird dafür nichts.
- Der Name „Vorlage“ bleibt.
- Verlauf und Fortschritt bleiben eigene Tabs.

## Schritte und Läufe (2026-12-28)
- Schritte kommen aus Apple Health, wenn das geht, sonst aus dem Schrittzähler des iPhones. Der kennt nur die letzten 7 Tage, deshalb merkt sich die App dann die Tageswerte.
- Mit kostenloser Apple-ID bleibt es beim Schrittzähler. Apple Health und damit die Uhr kommen mit dem Entwicklerkonto (Jali, 2026-12-29).
- Auf der Laufseite (bis 2026-12-30 auf der Trainingsseite) steht der Stand von heute, dahinter der Verlauf über 7, 30 und 90 Tage. Ohne Tagesziel und ohne Serie.
- Einen Lauf zeichnet die App selbst auf: Zeit, Strecke und Tempo, auch auf dem Sperrbildschirm.
- GPS läuft nur während eines Laufs, nicht in der Pause. Nach 20 Minuten ohne messbare Bewegung pausiert die App von selbst. Zeit zieht sie dabei nur ab, wenn man nach dem Laufen wirklich stand.
- Der genaue Weg bleibt auf dem Handy, ohne Karte im Hintergrund. Einzige Ausnahme: Man nimmt seine Form selbst in das Bild zum Teilen auf. In die Cloud gehen höchstens Kilometer, Zeit und Tempo.
- Steht „Laufen“ im Training (aus einer Vorlage oder später hinzugefügt), kann man den Lauf dort „Mit GPS aufzeichnen“ oder wie bisher selbst eintragen (Jali, 2026-12-29). Beides landet in diesem einen Training: ein Lauf ist ein Satz, Eingetragenes wird nie überschrieben. Die Vorlage selbst bleibt unverändert.
- Einen Lauf ohne Training startet man nur auf der Seite „Laufen“ (Jali, 2026-12-31). Die Zeile auf der Seite „Gym“ war doppelt und ist weg.
- Während einer Aufnahme startet keine Satzpause. Nach dem Lauf kommt sie nur, wenn noch ein Laufabschnitt offen ist.
- Ein Lauf steht im Verlauf neben den anderen Trainings und zählt wie jedes Cardio-Training zum Wochenziel.
- Läufe aus Apple Health (zum Beispiel von der Uhr) zeigt der Verlauf nur an. Gespeichert und mitgezählt werden sie erst mit „Ins Training übernehmen“. Einen Lauf, den Handy und Uhr gleichzeitig aufgezeichnet haben, zeigt die App nur einmal.

## Übungen anlegen (2026-12-29)
- Beim Hinzufügen einer Übung, auch zu einer Vorlage, steht „Neue Übung anlegen“ immer oben in der Liste, nicht erst nach einer Suche.
- Je Übung lässt sich freiwillig angeben, ob sie einseitig ist und ob es eine Maschine mit festen Gewichten (Gewichtsblock) oder freien Gewichten (Hantelscheiben) ist. Ohne Angabe bleibt alles wie bisher.
- Einseitig: Man trägt die Werte einer Seite ein, ein Satz gilt für beide. Links und rechts werden nicht getrennt erfasst. Der Hinweis im Training sagt das ausdrücklich („1 Satz = links und rechts“), denn „Werte je Seite“ klang, als gelte ein Satz nur für eine Seite.
- Bei festen Gewichten entfällt der Scheibenrechner. Bei freien Gewichten rechnet er ohne Stange, das Eigengewicht der Maschine ist einstellbar. Ist die Übung zusätzlich einseitig, entfällt er, weil je nach Bauart anders aufgelegt wird.
- Beim Beenden merkt sich das Training, ob die Werte je Seite gelten. Wird eine Übung später umgestellt, bleiben alte Trainings, wie sie waren.

## Die App bekommt ein Gesicht (Jali, 2026-12-30)
- Drei Farben haben eine feste Bedeutung: Limette heißt „du tust etwas“, Glutrot „dein Körper hat gearbeitet“, Gold „Rekord“.
- Nach dem Training kommen höchstens drei Karten im Vollbild: die Muskeln von heute leuchten nacheinander auf, dann der beste Moment (ein Rekord oder mehr als beim letzten Mal), dann die Woche mit der Übersicht. Tippen blättert weiter, „Überspringen“ führt direkt zur Übersicht. Was es nicht gibt, bekommt keine Karte, und schlechtere Werte zeigt die App nicht. Mehr Kilometer feiert sie nur, wenn es höchstens 10 % mehr sind als beim weitesten Mal der letzten 30 Tage: Große Sprünge gehen auf Sehnen und Knochen.
- Bei einem aufgezeichneten Lauf zeichnet sich stattdessen die Strecke. Sie bleibt auf dem Gerät, außer man nimmt sie selbst in das Bild zum Teilen auf.
- Wer krank ist, im Deload oder beim Wiedereinstieg trainiert, sieht wie bisher nur die ruhige Seite.
- Auf der Trainingsseite steht die Muskelfigur in der Karte von heute: rot ist diese Woche trainiert, der grüne Rand ist heute dran. Ohne Programm steht sie bei der Woche. Über 20 Sätzen leuchtet ein Muskel nicht stärker.
- Ein Satz mit echtem Rekord schimmert einmal und bleibt im Training golden, mit Pokal. Geschätzte Rekorde bleiben ruhig.
- Nicht gewünscht: Feed (für später überholt, siehe unten), Ranglisten, tägliche Serien, Konfetti, Stufen, eine wachsende Figur und Werbung.
- „Deine Wochen“ zeigt die letzten zwölf Wochen als Muskelfiguren. Krank, Urlaub und Deload sind eine Farbe statt einer Lücke. Zu finden nur unter Fortschritt (Jali, 2026-12-31).
- „In 9 von 10 möglichen Wochen trainiert“ ersetzt die Wochenserie. Möglich heißt ohne Wochen mit Pause (krank ab einem Tag, Urlaub und Deload ab drei), trainiert heißt mindestens ein Training, reine Mobility zählt wie beim Wochenziel nicht. Die laufende Woche zählt erst, wenn schon trainiert ist.
- Nach mindestens zwei Wochen Pause steht beim ersten Training ein ruhiger Satz. Er nennt keine verpassten Tage.
- Ein Training lässt sich als Bild teilen. Es entsteht auf dem Gerät, wird vorher gezeigt und enthält keinen Link. Gewichte, Strecke und Anstrengung sind aus, bis man sie dazunimmt. Die App lädt nichts hoch.

## Laufen, Lab und Verbindungen (Jali, 2026-12-30)
- Es bleibt bei fünf Tabs. Im Tab „Training“ steht oben ein Umschalter: **Gym · Laufen · Lab**. Man tippt ihn an, denn Wischen wechselt die Tabs. Die App merkt sich, wo man zuletzt war.
- **Gym** bleibt fast wie bisher, ohne die Zeile „Lauf starten“. Die Schritte stehen jetzt unter „Laufen“.
- **Laufen** zeigt von oben nach unten: Lauf starten, selbst eintragen (Laufband), Kilometer dieser und der letzten acht Wochen, letzte Läufe, Bestwerte und Schritte. Wer krank ist, bekommt den Startknopf nur in Grau und dazu den Hinweis, sich auszuruhen.
- Bestzeiten über 1, 5 und 10 km kommen nur aus vollen Kilometern, die das Handy gemessen hat. Pausen sind abgezogen, hochgerechnet wird nichts. Nicht vorgesehen sind VO2max, Verletzungsrisiko in Prozent, Vorhersagen, Herzfrequenzzonen und Serien.
- War der letzte Lauf mehr als 10 % und mindestens 500 m länger als alle in den 30 Tagen davor, steht dort ein ruhiger Hinweis.
- „Laufen“ trägt in der Übungsauswahl das Schild „Mit GPS aufzeichnen“, und im Training steht der Knopf über den Feldern. Erkannt wird die Übung weiterhin am Namen.
- Im Verlauf gibt es den Filter „Laufen“. Unter „Kraft“ steht ein Training mit Lauf nur noch, wenn auch eine Kraftübung darin ist.
- **Musik:** Eine Note im Training und beim Laufen öffnet die eigene Spotify-Playlist in Spotify. Die App speichert nur den Link auf dem Gerät, ohne Anmeldung bei Spotify und ohne deren Baustein. Eine Steuerung in der App gibt es nicht.
- **Lab** ist der Bereich für selbst angelegte Sportarten: Name, Symbol und was man eintragen will. Dauer und Anstrengung (1 bis 10, freiwillig) sind immer dabei, dazu höchstens drei weitere Angaben: Strecke, Runden, ein eigener Zähler, Schwierigkeit oder Schwerpunkt. Drei Beispiele helfen beim Start.
- Eine Einheit läuft mit Uhr und Pause oder wird nachgetragen. Gespeichert wird sie als normales Training: Sie steht im Verlauf und lässt sich dort öffnen, korrigieren, teilen und löschen.
- „Zählt als“ legt fest, ob Einheiten wie ein Training zum Wochenziel zählen oder wie Mobility als Minuten.
- Die Muskelfigur leuchtet durch Lab-Einheiten nicht. Welche Muskeln gearbeitet haben, wäre dort geraten. Wer Übungen mit Sätzen macht, trainiert dafür weiter unter „Gym“.
- Eine Sportart mit Einheiten wird archiviert, nicht gelöscht. Alte Einheiten behalten Name und Angaben, auch wenn man die Sportart später ändert.
- Claude kann Sportarten nur **vorschlagen** (Lab → „Vorschlag von Claude“). Der Nutzer übernimmt, ändert oder verwirft den Vorschlag in der App. Höchstens fünf Vorschläge liegen gleichzeitig dort. Bestehende Sportarten ändert Claude nicht, fertige Einheiten trägt Claude nie ein.
- **ChatGPT** kommt nicht dazu, solange sich eigene Verbindungen nicht mit einem kostenlosen Konto einrichten lassen wie bei Claude. Der Tab heißt weiter „Claude“.
- **Strava** wird nicht angebunden.
- Eine soziale Ansicht ist für später vorgesehen. Bis dahin zeigt die App keinen leeren Tab dafür.

## Hell und Dunkel (Jali, 2027-01-01)
- In den Einstellungen gibt es unter „Darstellung“ die Wahl „Automatisch, Hell, Dunkel“. Ohne eigene Wahl richtet sich die App nach dem Handy. Die Wahl bleibt auf dem Gerät.
- Die Karten nach dem Training bleiben auch im hellen Design dunkel, damit die Muskeln glühen.

## Ernährung mit neuem Kopf (Jali, 2027-01-01)
- Kalorien und Eiweiß stehen gleich groß in einem Bogen, der beim Eintragen wächst. Kohlenhydrate und Fett stehen klein darunter. Ohne eigenes Ziel zeigt die App weiterhin nur die Summe.
- Voll ist voll: Über dem Richtwert ändert sich nur die Zahl, ohne Farbwechsel, Lob oder Warnung. „Noch x kcal“ entfällt, weil es den Blick auf Restkalorien lenkt.
- Darunter steht „Deine Eiweißwoche“: sieben Säulen mit dem Richtwert als Linie, ein Tipp öffnet den Tag. Kalorien bekommen keine Säulen, das lädt zum Aufrechnen ein.
- Tage ohne Eintrag bleiben einfach leer. Den Schnitt gibt es ab vier Tagen mit mindestens zwei Mahlzeiten und 1000 kcal, immer mit der Zahl der Tage und ohne den heutigen. Ein Tag zählt nur, wenn höchstens ein Zehntel seiner Kalorien ohne Angabe zum Eiweiß ist. Fehlt bei einem Schnelleintrag das Eiweiß, gilt es als unbekannt („mindestens“).
- Die Eiweißwoche lässt sich ausblenden.
- Gold bleibt Rekorden vorbehalten und steht nicht mehr für Kohlenhydrate.
- Nicht vorgesehen: Gewicht neben Kalorien, Mitteilungen über Essen, Training gegen Essen aufrechnen, Essensfotos.
