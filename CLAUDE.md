# CLAUDE.md

Recordmendations: one album a day between two people (or a small group). README.md says
what it does and how it's built. Expo specifics are in AGENTS.md:

@AGENTS.md

## Commands

```bash
npm install && npm install --prefix server   # both, before anything else runs
npm run dev:api      # API on :8787, emails and notifications printed
npm run web          # the app in a browser
npm run verify       # tsc (app and server), vitest (also in UTC+14), removed decision marks, git status: before every commit
```

Read the closing `git status` of `npm run verify`: an uncommitted file looks exactly like a passing run.

## Rules

- **The album day belongs to `shared/day.ts`.** A person's day starts at their drop hour in their own
  time zone (`albumDayKey`), so 6 AM is still yesterday's album. Never cut a day out of
  `toISOString()` (UTC) or use a bare `new Date()` as "today". Fixtures are explicit instants with a
  stated zone; `npm run test:tz` runs the suite in three zones.
- **`deliverDue` (server/src/drops.ts) is the only place an album is delivered.** The timer, opening
  Today and queueing an album all call it. One a day per group per person, only on the group's album
  days (its cadence, `isDropDay`) and during the drop window (11 hours from the drop hour, so an
  evening pick waits for the morning); only someone joining gets the one waiting for them at any hour
  (`justJoined`), so a new person never starts on an empty page. Where everyone gets the same pick (mode `'club'`), `clubPick`
  chooses one rec per group per album day, the first time anyone's day comes round, so every time
  zone gets the same album. None is chosen once that day is over for a member (`clubDayOpen`), or they
  would never get it. A pick lined up for one person is held back there (`isHeld`) until its sender sends it to everyone.
- **An album lined up for someone is a surprise until it arrives.** Anything new that exposes a rec
  goes through `canSeeRec` (server/src/views.ts) and gets a case in `server/test/visibility.test.ts`.
  It arrives wrapped, and until they open it (`deliveries.opened_at`) nothing else names it: a list
  leaves it out, a message says only who it's from (`stillWrapped`, `server/test/wrap.test.ts`), and a
  screen asks `wrapOn` (src/lib/wrapped.ts) before it shows a title, a cover or the cover's colors.
  So does a refusal ("They already got this") and an admin's report. `canSeeRec` alone isn't enough to name a pick: it's
  true for one still wrapped, so ask `stillWrapped` too.
  Anything new that shows a review also goes through `reviewsHiddenFrom` (when everyone gets the same
  pick, reviews wait until you've rated) and `usesRatings` (a group can turn ratings off).
- **Every change checks permission in `server/src/actions.ts`**, not in the app. A group's admin-only
  changes go through `requireAdmin`, and `keepAnAdmin` makes sure a group always has one.
- **A screen, count, email or MCP tool that says what another code path decides calls that path's function**, never a
  second copy of the rule. When a rule gains an input, make the parameter required, so every caller has to decide.
- **Node runs the server's TypeScript directly**: imports use `.ts` extensions, type-only imports use
  `import type`, no enums or parameter properties. `shared/` is imported by both, so it keeps `.ts`
  extensions and no dependencies.
- **Migrations** (`server/src/db.ts`) are append-only once deployed: add yours at the end of
  `MIGRATIONS` and its hash at the end of `SHIPPED` in `server/test/migrations.test.ts`, which fails
  when a shipped one is edited, moved or has a new one put before it.
- **Screens take colors, sizes and type from `src/ui/theme.ts` and `src/ui/kit.tsx`**, never literals.
  The web and the phone share every screen; a platform difference goes in a `*.web.ts` /
  `*.ios.tsx` file beside the shared one.
- **Read colors with `useColors()` inside the component that draws**, never at the top of a screen that
  renders `AlbumTheme` itself: Today's cards and an album's page swap in the cover's colors through that
  provider (`src/ui/AlbumTheme.tsx`), so anything under it gets them and anything above it doesn't. A new
  color token needs a value in `albumPalette` (`shared/albumColors.ts`) and its contrast in the test.
- **Nothing waits on the server without showing it.** A screen shows its shape in gray until its data is here
  (`src/screens/Skeletons.tsx`, as close to the real layout as it can be, with the words that never change drawn for real: change a screen's layout, change its skeleton). A button spins (`busy`, `useBusy`), and a
  toggle or a choice changes at once and goes back if it can't be saved.
- **"The owner's choice" in a comment or doc marks a decision: ask before changing what it describes.** When the owner
  picks between options and a later session could undo it without noticing, leave a mark at the site: what was picked,
  what was turned down, and the date. `npm run verify` prints any such line your branch removes.
- **Mock up a new screen or a layout change and let the owner pick before building it.** Send the mock as an HTML file in
  the chat, not as an Artifact unless they ask (the owner's choice, 30 December 2026, over publishing an Artifact: the account ran out of room for them).
  The PR says `Mock: <shown and picked>` or `Mock: skipped, <why>`.
- **This repo is public.** No real person's name, email or story in code, tests, docs, commits or PRs. Use made-up ones.
- Tests cover `shared/` and the server. There is no component renderer: verify a UI change in the
  browser (`npm run dev:api` + `npm run web`) and say what you checked.

## Avoiding merge conflicts

**End a PR body with `Model:` and `Effort:` lines** for the session that did most of the work
(`get_session`). Leave out one you can't read or are told not to write.

Several branches change the same few screens and `src/ui/kit.tsx` at once, and the long lines of
inline styles in the screens collide easily. The default branch is `master`.

- **Merge `origin/master` into your branch before you start and again right before you push**
  (`git fetch origin master && git merge origin/master`), then `npm run verify`. Small, short-lived
  branches conflict far less than big ones: open the PR as soon as it works.
- **A change that touches many files at once (spacing, colors, a rename across screens) is the one
  that conflicts most.** Branch from a freshly fetched `master`, do it in one sitting, and push the
  same day. Don't let it sit open while other work lands.
- **Put new UI in its own component or file** and keep edits to a big screen to a line or two,
  rather than reworking its render.
- **Prefer changing a shared default in `kit.tsx` or `theme.ts` over editing the same value in every
  screen.** One edit conflicts once; thirty edits conflict wherever anyone else touched a nearby line.
- **Open every PR against `master`, never against another PR's branch**: one based on a branch that
  has already merged merges into that branch, and its work never reaches `master`. The pre-push hook
  (`.githooks/`, set up by `npm install`) refuses a push to a branch whose PR already merged; put the
  commits in a new PR instead.
- **Turn on auto-merge once the PR is open** (`gh api -X PUT repos/fdsimms/recordmendations/pulls/{n}/ccr/auto_merge
  -f merge_method=merge`) so it merges once CI is green, unless the owner has an open question or
  asked to see it first. Turn it off before asking one later. If GitHub refuses, say so; never
  merge by hand.
- **Never chain a merge into a commit.** `git merge ... && git add -A && git commit` stages and
  commits conflict markers when the merge stops, and a push after it publishes them. Run the merge
  alone, check `git status` for `UU` files, and `grep -rn '<<<<<<<' src` before committing.
- After resolving a conflict, read the merged code, not just the markers: both sides often change
  the same element (a renamed label and a new gap), and the result must keep both. Then verify.

## Model and effort

**Before starting a task, judge whether this session's model and effort fit it** (the owner's choice, 2 January
2027). If they're clearly wrong, say which to switch to and why in a line, then wait for the switch or a go-ahead.
If they fit, start without mentioning it. Never suggest a change of only one effort level on the same model
(e.g. Sonnet low to Sonnet medium). Speak up again if the task turns out much bigger than it looked. In a
scheduled or unattended session, don't wait. Look the current setting up with `get_session` where there is one,
and if you can't tell what it is, don't guess.

## Copy

**One fact per line; no dots between facts.** "Christmas 2026 · 7 of 7 still available" wraps mid-phrase on a phone. Give each fact its own line or a labeled row/badge, render each optional part only when it exists instead of joining parts with " · ", and cut a fact rather than squeezing them together. Applies to commas, slashes and hyphens used as separators too. A short byline that can't wrap ("You · Dec 3") is the exception.

Plain and friendly. Say what happened and what to do ("Couldn't save your rating", then the reason).
Buttons say what they do. An optional field passes `optional` to `Field`, which adds "(optional)" to
its label, and its placeholder holds only an example ("e.g. ..."). American English. No em dashes in anything a person reads, commit messages
and PR descriptions included (code comments are exempt).
