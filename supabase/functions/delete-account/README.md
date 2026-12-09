# delete-account

Löscht das Konto des aufrufenden Nutzers und per `on delete cascade` alle seine Zeilen (Profil, Übungen, Workouts, Vorlagen, Programme, Messungen, Fotos, Supplements, Ernährung). Aufgerufen aus der App: Konto verwalten → „Konto und alle Daten löschen“.

- Verlangt das App-Session-Token **und** das aktuelle Passwort (erneute Anmeldung).
- Tokens von OAuth-Clients (z. B. der Claude-Connector, JWT-Claim `client_id`) werden abgelehnt.
- Der Service-Role-Key wird nur für `auth.admin.deleteUser(<eigene ID>)` genutzt; er ist in Edge Functions automatisch als `SUPABASE_SERVICE_ROLE_KEY` vorhanden.

Antworten: `200 {deleted:true}`, `400 password_required`, `401 unauthorized`, `403 wrong_password | oauth_client_not_allowed`, `500 delete_failed`.

## Deploy

Mit Gateway-JWT-Prüfung (Standard, **kein** `--no-verify-jwt`):

```sh
supabase functions deploy delete-account
```

Erst im Dev-Projekt testen, dann Prod.
