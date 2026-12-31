# DSCPLN MCP server (Claude Connector)

Lets users connect their own Claude account (claude.ai, Desktop, mobile apps)
to their DSCPLN data. It replaces the old Gemini `ai-proxy` function.

- Read tools: `get_overview` (includes absences from the app calendar), `get_workouts`, `get_exercise_history`,
  `list_exercises` (with each exercise's muscles), `get_comeback_basis` (active program + recent workouts with last sets, the only exercises `set_comeback_plan` accepts), `list_muscles`, `get_templates_and_programs`, `get_body_measurements`,
  `get_supplements`, `get_nutrition`, `list_sports` (own sports of the Lab and their fields).
- Write tools (create and change, **never delete**): `create_exercise` (optionally with muscles),
  `set_exercise_muscles`,
  `create_template`, `update_template`, `create_program`, `update_program`,
  `create_supplement`, `update_supplement`, `set_comeback_plan` (temporary
  warm-up after a break: 1–6 units with targets per existing exercise and a
  validity in days, stored in `profiles.week_status.comeback`; the app removes
  it after the last unit or when it expires). They are annotated as not
  read-only, so Claude asks before using them. Rows are written in the shape
  of `js/sync.js` with `updated_at = now`; the app adopts them on its next sync.
  Type, department and muscles of an exercise go into
  `profiles.exercise_flags[<id>]` (`type`, `domain`, `muscles`), the same place
  the app stores them; there are no categories since app v5.47. Old category
  data is only translated on read (`exerciseTypes.ts`, mirrors `js/db.js` and
  `js/exerciseTypes.js`). The muscle list itself comes from `js/muscleData.js`,
  which the app and this function share (see `muscles.ts`).
  Templates take a target per exercise (`sets`, `reps_min`, `reps_max`), stored in
  `templates.targets` as `{ <id>: { sets, repsMin, repsMax } }` with the limits of
  `mobile/src/core/targets.ts`. `update_template` keeps targets that are not mentioned.
  `create_sport` only suggests: the row in `sports` always has `draft = true`, the user
  accepts it in the app. Existing sports are never changed and no sessions are logged.
  The field rules in `sports.ts` mirror `mobile/src/core/sports.ts`, checked by
  `mobile/tests/sports-mcp.test.ts`. Values of a session (`x_…`, e.g. effort) are not returned:
  that would need the consent page and the privacy policy to say so first.
  Unknown exercise names are only created when given as an object with a type, and
  duplicate names are refused.
- The database itself limits tokens of connected apps (claim `client_id`) to what these
  tools need: `20261231120000_connected_apps.sql`. A new write tool on a listed table needs a
  matching change there, otherwise it fails with `42501` or changes no row. A new table is only
  limited once it is listed (`tools/check-rls.mjs`).
- Every request uses the user's own OAuth access token, so Row Level Security
  limits all queries to that user's rows. No service role key is used.
- Claude's usage runs on the user's own Claude plan. There are no AI costs on
  our side.

Connector URL: `https://<project-ref>.supabase.co/functions/v1/mcp`

## One-time setup (Supabase dashboard)

1. **Authentication → OAuth Server**: enable the OAuth 2.1 server, set
   **Authorization Path** to `/oauth/consent`, and enable **Dynamic Client
   Registration** (Claude registers itself that way).
2. **Authentication → URL Configuration**: the **Site URL** must be the URL
   where the app's `index.html` is served. The consent page lives at
   `<Site URL>/oauth/consent/` (file `oauth/consent/index.html`).
3. Recommended: **Project Settings → JWT Keys**: switch to asymmetric signing
   keys (RS256/ES256), as Supabase recommends for the OAuth server.
4. Deploy the function **without** gateway JWT verification (the function
   checks the token itself and must answer `401` with a `WWW-Authenticate`
   header so Claude can find the login):

   ```sh
   supabase functions deploy mcp --no-verify-jwt
   ```

5. The old Gemini function is no longer used by the app. Delete the deployed
   `ai-proxy` function and the `GEMINI_API_KEY` secret when you are ready.

## Connecting in Claude

Customize → Connectors → Add custom connector → name `DSCPLN`, URL as above →
Connect → sign in with the DSCPLN account → Allow. The app shows the same
steps under the ✨ button in the header ("Mit Claude verbinden").

## Endpoints

- `POST /functions/v1/mcp`: MCP Streamable HTTP (stateless, JSON responses).
- `GET /functions/v1/mcp/.well-known/oauth-protected-resource`: protected
  resource metadata pointing to `https://<project-ref>.supabase.co/auth/v1`.
