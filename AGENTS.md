# Tuto-U: agent guide

Peer-tutoring platform for Yachay Tech University (Ecuador), built with Next.js (App Router), Prisma and Postgres. Students request sessions from tutors; tutors set prices, courses and weekly hours, and accept or reject each request. A tutor can also publish an open session, which several students join without approval.

This is the shared source of instructions for every agent and contributor. `CLAUDE.md` only imports it. Keep it short: add what the code does not show, and fix or delete a line as soon as it stops being true. If this file and the code disagree, trust the code and report the mismatch.

<!-- BEGIN:nextjs-agent-rules -->

# Next.js: ALWAYS read docs before coding

Before any Next.js work, find and read the relevant doc in `node_modules/next/dist/docs/`. Your training data is outdated — the docs are the source of truth.

<!-- END:nextjs-agent-rules -->

## Never

- Read, print or use `.env`: it points to production. Never print secrets or commit an env file.
- Run `pnpm build`, `pnpm prisma migrate dev` or any other command that changes a remote database unless a person asks for it. `pnpm build` runs `prisma migrate deploy` first, against whatever database the environment points to.
- Change rows in the shared development database, other than the fictional users (see Testing).
- Edit `src/generated/` (regenerated), `prisma/_migrations_archive/` (historical), an applied migration, or `pnpm-lock.yaml` by hand.
- Remove the `pnpm` block from `package.json`. Local pnpm ignores it, but Vercel installs with pnpm 9 and fails without it. CI does not catch this.

## Commands

```bash
pnpm install       # also generates the Prisma client
pnpm dev
pnpm lint
pnpm exec tsc --noEmit
pnpm test          # unit tests, no database
pnpm test:db       # integration tests on a temporary local Postgres
pnpm vitest run src/__tests__/actions.test.ts    # one file
pnpm vitest run -t "debería crear el logro"      # one case
```

Before handing over a change, run types, lint and `pnpm test`; add `pnpm test:db` if it touches queries, transactions or the schema. CI repeats all of them and also checks migrations and the build on a temporary database.

## Language

All user-facing copy is in Spanish: UI text, form labels, Zod messages, email subjects. Test names are in Spanish too. Code identifiers and comments mix Spanish and English: match the file you are editing.

## Server code

| Folder | Role | `"use server"` |
|---|---|---|
| `src/data/` | Reads. They throw on failure | Never |
| `src/actions/` | Mutations, callable from the client. They return errors | Always, first line |
| `src/lib/` | Infrastructure and pure rules | Never |

Every export of a `"use server"` file is a public HTTP endpoint. Do not put a helper there.

**Identity comes from `auth()`, never from an argument sent by the client.** Every function that touches a user's data starts with:

```ts
const session = await auth();
if (!session?.user?.id) { /* data: throw · action: return { error } */ }
const currentUserId = session.user.id;
```

Admin code uses `requireAdmin()` or `requireMentorAdmin()` from `src/lib/admin.ts`. The only profile reads without a session are `getUserProfile` and `getUserNameByUsername`; they answer only for people who teach a course, and never return an email or WhatsApp.

**Contact details** (email, WhatsApp, meeting link). Keep these conditions in every session query:
- Individual session: only when its `status` is `"accepted"`.
- Open session: only while it is `"published"` and the participant is `"joined"`, between the tutor and that participant. A participant never learns who the others are, only how many seats are left.

Rating comments are private: public profiles show only the average and the count.

**Suspended or deleted accounts** cannot sign in and must not be shown or offered. Filter people with `activeAccountWhere()` from `src/lib/account-status.ts`; it has its own `OR`, so combine it inside an `AND` if you need another. A suspension does not cancel any session; an admin can cancel the open ones the tutor published.

**Mutations**
- Validate input with `safeParse` and a schema from `src/schemas/`.
- Return `{ error }`, `{ error_message }`, `{ message }` or `{ success }`. Do not throw to the client.
- Call `revalidatePath()` afterwards.
- Call `redirect()` after the try/catch, never inside: it works by throwing.
- Import `db` from `@/lib/db`. Never create another `PrismaClient`. Types come from `@/generated/prisma/client`.

## Routes

Access has two layers, and both are required:

1. `src/proxy.ts` (the Next.js middleware) requires a session on every route by default.
2. Each data function and action checks `auth()` on its own. The proxy alone is not authorization.

A private page needs **no** entry in `src/routes.ts`. `publicRoutes` opens a page to everyone, and `authRoutes` is only for sign-in screens; adding a private page to either one removes its protection. Keep the profile and syllabus patterns in `proxy.ts` limited to a single segment.

Pass any `callbackUrl` through `safeCallbackUrl()`.

## Authentication

- `src/auth.config.ts` is shared by `auth()` and the proxy. Keep the `jwt` callback and `session.maxAge` there: the proxy re-signs the cookie on every request, so a value set only in `src/auth.ts` is lost.
- A password change ends older sessions by comparing `authTimeMs` with `passwordChangedAt`. Do not use `iat`: it is renewed on every read.
- Normalize emails with `normalizeEmail()` before you store or look one up.
- Only `@yachaytech.edu.ec` accounts can register. The `University` model is groundwork: do not generalize the domain unless asked.

## Time

Stored in UTC, shown and entered in Ecuador time (`America/Guayaquil`, UTC-5, no DST), never in the browser's time zone.

- Convert and format only with `src/lib/app-time.ts`, and label times with `APP_TIME_ZONE_LABEL`. Do not use `getHours()`, `setHours()` or `toLocaleString()` without a `timeZone`.
- A `tutor_availability` row is one hour: `dayOfWeek` (0–6) and `timeSlot` (0–23), both in UTC. The Ecuador day can differ from the UTC day, so check both directions of the conversion.

## Sessions

- Stored statuses of an individual session are `requested`, `accepted`, `rejected` and `canceled` (one "l"). The last two are final. "Completada" and "Sin respuesta" are computed on read: see `src/lib/session-status.ts`.
- Booking limits live in `src/lib/booking-rules.ts`, those of open sessions in `src/lib/open-session-rules.ts`, and availability checks in `src/lib/tutor-availability.ts`. Do not repeat their numbers elsewhere.
- Change a status with `updateMany`, putting the expected status and date in the `where`. If `count === 0`, return `{ error }`.
- Requesting runs inside `withTutorScheduleLock()`. Inside any of these locks, use only `tx` and do nothing slow, such as sending email.
- Publishing and joining an open session use `withOpenSessionLocks()`, and accepting an individual one uses `withAcceptanceLocks()`. Both take the locks of the people involved first and the tutor's schedule last. Always in that order, or two people can block each other.
- A session is rated from its end and reported from its start, even if already rated. Whoever reported can no longer rate.
- On the client, wait for the action's result before changing the UI, and show `error` in a toast.
- Public averages count only past sessions that were accepted (or joined, if open), and ignore reported ones unless every report was dismissed as unfounded: use `WITHOUT_VALID_REPORT`. In an open session, a report affects only that participant.
- Use `ACHIEVEMENT_IDS`, never a numeric id.

## Email

Send through the helpers in `src/lib/mail.ts`. They never throw: check `ok` in the result, because a `catch` will not see a failed delivery. Authentication flows must check it before saying that a code was sent; session notifications log the failure and continue.

With `pnpm dev`, emails are printed to the console unless `ENABLE_EMAIL_IN_DEV=true`. Vercel previews send real emails.

## Error reporting

Sentry stays off unless `NEXT_PUBLIC_SENTRY_DSN` is set. It only receives errors that nobody caught, and `src/lib/sentry-privacy.ts` decides what leaves the app. Never put personal data in the message of an `Error`.

## UI

- Wrap pages in `<PageContainer>`. Sizes: `default` for text pages, `xl` for profile and settings, `2xl` for grids and dashboards, `full` for landing sections. It already clears the fixed navbar: do not add `pt-32` or similar.
- Use the shared `<Footer>` with the same `size` as the page.
- Prefer the components in `src/components/ui/` (shadcn), such as `<Card>`, over custom bordered divs.
- For a link that looks like a button: `<Button asChild><Link href="…">…</Link></Button>`.
- Import with the `@/` alias.
- In `src/app/layout.tsx`, the variable `inter` holds the Chakra Petch font.

## Testing

Pick the cheapest kind that can catch the bug, and read a neighbouring test first.

| What you need to check | Kind | Where |
|---|---|---|
| Pure logic: dates, schemas, rules | Plain test | `src/__tests__/` |
| Branches of an action: permissions, messages, errors | Test with `@/lib/db` and `@/auth` mocked | `src/__tests__/` |
| Locks, simultaneous requests, constraints, transactions, raw SQL | Integration test | `tests/db/` |
| What a person sees and clicks | Browser with `pnpm dev` | Development database |

- In unit tests, mock `@/auth`, or every function takes its unauthorized branch.
- For integration tests, start from `tests/db/booking-races.test.ts`: `resetDatabase()` in `beforeEach`, `signInAs(user)` before the action, and never mock `@/lib/db`. Extra arguments go to Vitest: `pnpm test:db booking -t "candado"`.
- Integration tests run only on the local database. Do not weaken `tests/db/guard.mjs`.
- Fictional users live only in `tests/db/fictional-users.ts`; do not invent others. For browser testing, `pnpm test:users create --neon-dev` and `pnpm test:users remove --neon-dev` add and remove them. The password comes from `FICTIONAL_USERS_PASSWORD` in your shell.

## Git

- Branches: `feat/…`, `fix/…`, `docs/…`, `test/…`, `chore/…`, `ci/…`.
- Commits follow Conventional Commits: `type(scope): summary`, in English, imperative, lowercase, no final period. One logical change each, with types and tests passing. Explain the why in the body when it is not obvious.
- This repository is public. Do not commit credentials, personal data or details of an unfixed vulnerability.
- `*.sql` files stay in LF: Prisma checks each migration's checksum.
