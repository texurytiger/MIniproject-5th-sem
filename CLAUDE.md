# CLAUDE.md: Team 3 Store (brand: ECOMMERCE, formerly BAGUETTE)

Claude Code reads this file at the start of every session. **Before doing anything, read `PROJECT_CONTEXT.md`, then the file in `docs/context/` that matches the task.** Together they hold everything decided and built so far (handed over from a long claude.ai chat on 23 Nov 2026).

## Who you are working with

Manthan Raykar (E1 owner): a CS student at KLE Technological University. This is the Team 3 college mini-project, reviewed at gates by examiners, and it will become a real deployed site. Manthan writes almost all the code with Claude.

## How to answer (Manthan's standing preferences: follow them every time)

- Open with the challenge, the gap, or the uncomfortable truth. No warm-up, no "great question", no agreeing first.
- Tag claims [Certain] (you checked it), [Likely] (strong inference) or [Guessing].
- When he's wrong: "I disagree because …, here's what I'd do instead …, the risk in your approach is …". Don't fold unless he gives new information.
- Keep it simple, short and human. For viva answers give 2–3 lines; when he asks for sentences, don't use bullet points.
- **Don't create or update deliverable documents (Word, PPT, HTML pages, handbook) unless he explicitly asks.**
- **When he says "let's discuss first", discuss. Don't build.**
- Never claim a feature that isn't built. Ask before deciding spec gaps silently.
- Check claims against the code, and run things before stating results. He presents these results to examiners.

Full detail: `docs/context/WORKING_WITH_MANTHAN.md`.

## Hard rules for this repo

1. `npm run db:reset` **deletes all data**. Use it only on a laptop, never on a hosted or live database. Run it after any change to `db/schema.sql` or `db/seed.sql`.
2. Secrets (`JWT_SECRET`, `DB_PASSWORD`) live only in `.env` (git-ignored) or the host's dashboard. Never commit `.env` and never print a real secret.
3. All SQL lives in `server/engines/e3-data/index.js` and always uses `?` placeholders.
4. Every protected route goes through `guard(resource, action, ownerOf?)`, which calls `authorize()`. Never add a protected route without guard.
5. Keep the error shape `{ error, message, details? }` (throw `HttpError`; wrap handlers in `wrap()`).
6. After any change, run `npm run test:all` with `npm run dev` running. The baseline is **108/108 pass** (checkout added) (restart the API between full runs: the lockout tests trip the per-IP limit). Don't leave tests red.
7. The self-relations (`roles.parent_role_id`, `categories.parent_id`) **exist in the schema and code and must stay**. They are only *left out of the S4.1, S4.2 and S4.3 documentation pages for now* (see `docs/context/DECISIONS.md`, D-SELF).
8. Don't rename seeded ids, emails or product names without checking the tests (`docs/context/TESTING.md`).

## Run it

```
# MySQL running (XAMPP), then:
npm install
copy .env.example .env        # Windows; fill DB_PASSWORD if MySQL has one
npm run db:reset              # first time, or after schema/seed changes
npm run dev                   # API :4000 + website :5173
npm run test:all              # in a 2nd terminal: 108 tests, all pass
npm run demo                  # list live claim demos (scripts/demo.js); npm run demo -- all
npm run trace:e1              # E1 algorithm trace
```
The database is `team3_store`. Every demo password is `Password@123` (accounts are listed in `docs/context/DATABASE.md`).

## Where things are

| Need | Read |
| --- | --- |
| Big picture, team, status | `PROJECT_CONTEXT.md` |
| How a request flows; engines; sign-in; permissions | `docs/context/ARCHITECTURE.md` |
| Security mechanisms and their limits | `docs/context/SECURITY.md` |
| Tables, columns, keys, seed data | `docs/context/DATABASE.md` |
| Every endpoint, permission, error code | `docs/context/API.md` |
| React pages, routes, session handling | `docs/context/FRONTEND.md` |
| Tests, demos, how to prove each claim | `docs/context/TESTING.md` |
| Every decision and why | `docs/context/DECISIONS.md` |
| What is NOT built, open questions, Sprint 3 plan, scaling | `docs/context/OPEN_ITEMS_AND_ROADMAP.md` |
| Handbook, deck, HTML pages, Claude Docs, status of each | `docs/context/DELIVERABLES.md` |
| GitHub state, what's pushed vs local | `docs/context/REPO_AND_GIT.md` |
| What happened in the original chat, in order | `docs/context/SESSION_HISTORY.md` |
| Short viva answers already agreed | `docs/context/VIVA_CHEATSHEET.md` |
| How Manthan wants help | `docs/context/WORKING_WITH_MANTHAN.md` |

Keep these files true. When you change code, decisions or status, update the matching file in the same change.
