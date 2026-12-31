# Recordmendations

One album a day, picked by someone who knows you. Two people each line up albums for the
other, and every morning the next one arrives. It also works for a small club of friends.

- **iPhone app** (Expo, built locally like Franki) and the **same app on the web** at
  [recordmendations.com](https://recordmendations.com/).
- **Your own streaming service.** Each person picks Spotify, Apple Music or YouTube Music, and albums
  open in theirs, whatever the sender uses (as a search there when the exact album can't be matched,
  which is always the case for YouTube Music, and for Spotify without Spotify credentials). Find an album by searching, or paste a link from Spotify,
  Apple Music, YouTube Music, Bandcamp, Tidal or Deezer (a song link finds its album). The page
  someone pasted is kept only for an album that isn't in Apple's catalog, where there's nothing else to open. On iPhone,
  share it straight from the music app: "Recordmendations" in the share sheet finds the album and
  sends it without leaving Spotify.
- **Your queue.** Line up to two at a time in each club: one for next time and one in reserve for a
  busy week, but never so many that picking stops being a choice you make for that person, that
  week. With two lined up, another can take the place of either one. A reminder the evening before
  (which you can turn off) says when it's your pick and nothing's
  lined up. Each person gets one album a day per group, at their own hour (7 AM by default) in their
  own time zone. Where everyone gets their own picks, one you haven't listened to stays on Today, and the next
  arrives the day after you listen (pressing play counts, or mark it for one played elsewhere). Where everyone gets
  the same pick they keep coming, and the unheard ones stay on Today. The first one doesn't wait for that hour: if something is lined up when you join, it's there
  straight away (except where everyone gets the same pick). Someone new starts where the others are:
  picks for everyone that went out before they joined aren't lined up for them, and if nothing is waiting they
  get the latest one. When several people have albums lined up for you, they take turns. An album sent to
  everyone in a club reaches each person on a day of their own. Albums lined up for you stay a
  surprise: you see how many are waiting and from whom, never which ones.
- **Each pick arrives wrapped.** Whoever sends it chooses wrapping paper (their own color and emoji) or
  a record mailer, and their note goes on the front. You rip the paper off or pull the mailer's tab to
  see what it is, or tap "Just show me". Until then nothing names it: not the notification, the email,
  the Shelf or `GET /status`. "Wrap new picks" in Settings turns it off for you.
- **A record player.** Press play and the pick goes on a record player: its cover is the label, its songs
  are the bands on the record, and the arm moves across as it plays. Drag the arm to any part of it (it
  catches on the start of each song), tap a song, or turn the record over. When it's finished it asks how it
  was. It's for Apple Music albums on the iPhone.
- **A tape deck for podcasts.** An episode goes in as a cassette with your name on its label. Turn a reel to
  move through it (one turn is a minute), hold a key to wind, or drag along the line. A comment someone
  pinned to a moment has a flag on the line and comes up when the tape gets there, and an episode with a
  transcript shows the words as they're said.
- **A TV for videos.** A YouTube video plays on a TV in its own colors, and the lights go down while it's on.
  The dial moves through it. The TV remembers where you turned it off.
- "Record player, tape deck and TV" in Settings turns all three off for you, which leaves plain buttons.
- **Podcast episodes too.** A club can share albums, podcast episodes, videos and mixes, or any
  combination of them (whoever started it chooses). Find an episode by searching for the show and
  picking from its recent episodes, or paste or share a link from Apple Podcasts, Spotify, Overcast
  or Pocket Casts. Everyone picks their own podcast app (Apple Podcasts, Spotify, Overcast, Pocket
  Casts or YouTube), and most episodes can also play in any web browser. Apple Podcasts and Spotify
  open the exact episode. Pocket Casts does too when the server finds it in Pocket Casts' catalog
  (`server/src/pocketcasts.ts`, an undocumented API, so it falls back to the show). Overcast has no
  way to look an episode up, so it opens the show with a hint for finding the episode, unless someone
  pasted that episode's link from Overcast's own share button.
- **Following shows.** Follow a podcast from its page in search, or paste its RSS address on Send's Podcasts
  tab. Followed shows are listed there with how many episodes are new; pick one to send it as usual.
  Following never sends or lines up anything. A feed is read when you look, at most once an hour
  (`server/src/follows.ts`). A show from search keeps its Apple Podcasts link when the catalog has the
  episode; one followed by address plays from its audio file. Private feeds are refused when the address
  carries a key or the feed asks not to be listed, which can't catch every one.
- **Plays in the app.** A pick plays on its own screen, above your rating and note (press the record to start it or to open its player), so you can listen and write without leaving. Videos play in YouTube's player (on the TV, through `public/tv.html` on our own site, because YouTube refuses to play for an app that doesn't say where it is), mixes in SoundCloud's or Mixcloud's (NTS still opens on its site), and an album in your own service's player when its exact album is known (Spotify, Apple Music, or YouTube Music's playlist). Those players are web pages: an album plays in full only once you sign in to that service inside the player, and they stop when the app is in the background. A podcast episode with an audio file plays in the app's own player instead: it keeps playing with the screen off, has lock screen controls, speed, back 15 and forward 30, remembers where you were, and shows a mini player on every screen while it's loaded, the player screens included. Anything without a player keeps "Open in...".
- **Transcripts and pinned moments.** An episode from a show that publishes a transcript in its feed (the Podcast 2.0 `<podcast:transcript>` tag, as WebVTT, SubRip or JSON with times) shows it under the player, with the line being spoken highlighted. Tap a line to play from there or pin it: the pinned moment goes with your next comment as the time and the words said there, and anyone it reaches can listen from that spot. The server finds the feed through the Apple catalog and fetches the transcript the first time anyone opens the episode (`server/src/transcripts.ts`, `transcriptFetch.ts`), then keeps it; a show with none is looked at again after a week. Settings, Transcripts turns it off. Following along and "Play from here" need the app's own player (an audio file); an episode that only plays in a service's player shows the transcript to read and pin from. A plain text or HTML transcript is skipped since it has no times.
- **Say more than a note.** Along with why they'll like it, a pick can carry what it means to you and the
  tracks you love most, checked off from the album's own list. They show to the people it reaches, and
  you can change them any time. Each loved track can carry a line you love from it, in your own words. Every track has a Lyrics link that opens a Genius search: the app never shows lyrics itself, since there's no source of them that's both free and licensed.
- **Videos and mixes.** A club can also share YouTube videos (a Tiny Desk concert, a live set, a
  music documentary) and mixes on SoundCloud, Mixcloud or NTS. These come by link, pasted or shared
  from the app, and play on their own site in any web browser.
- **Everyone gets the same.** A club can work the other way instead: everyone gets the same pick on
  the same day and talks about it in one thread, and the pick passes from member to member (someone
  with nothing lined up is skipped). A pick lined up for one person before a club switched to this
  waits until its sender sends it to everyone, since the note with it was for that person. Good for a team or a club of friends. Whoever starts a club
  picks which way it works, and how often picks come: every day, weekdays, or once a week on a chosen
  day. Nobody sees the others' ratings and notes until they've rated it themselves, so the first
  person to love (or hate) it doesn't sway everyone else.
- **Ratings are optional.** A club can turn star ratings off and share notes and comments only.
  Ratings already given are kept, just hidden, and come back if it's turned on again.
- **Listening.** Rate it (1 to 5), write a note (it saves as you type, like the old app), heart your
  favorite tracks, and talk about it in a comment thread with whoever sent it.
- **Notifications** when your album arrives and when someone reviews or comments, on iPhone and in the
  web app (on an iPhone, the web app sends them once it's added to the Home Screen). Email is the
  fallback for a browser that can't.
- **dundundun.** Settings can make a key that opens `GET /status` and nothing else: today's album per club, whether you've rated or noted it, and whether a pick is yours to line up. The dundundun app reads it and turns them into tasks. Only a hash of the key is stored, and it can't send albums or write reviews.
- **Apple Music listening (iPhone only).** Two switches in Settings, both off until turned on. "Suggest albums from my Apple Music" shows the albums you play most at the top of Send, read on the phone through MusicKit (`modules/apple-music`) and sent nowhere. "Share what I'm playing" sends those albums to the server about once a day, and people who share a club with you see them under "What <name> has been playing" on Send and as "Playing lately" on your profile. Blocks hide it both ways, a report older than 30 days stops showing, and turning it off deletes it (`server/src/listening.ts`). It needs an Apple Music subscription to have anything to show. No key or server secret is involved: MusicKit makes its own developer token, once the **MusicKit App Service** is switched on for the app's ID (developer.apple.com, Certificates, Identifiers & Profiles, Identifiers, `com.fdsimms.recordmendations`, App Services). CI builds the Swift (`.github/workflows/ios.yml`) but can't run it, so check it on a phone after `npm run build:ios`.
- **A playlist of favorites (iPhone).** A third switch in Settings, off until turned on: songs you favorite from then on (the hearts, and the ones you pick on something you send) go in a "Recordmendations" playlist in your Apple Music library, and taking a favorite away takes the song out. It needs an Apple Music subscription with Sync Library on, and an album with an exact Apple Music link. Nothing goes through our server (`src/lib/favoritesPlaylist.ts`).
- **Playing an album in the app (iPhone, Apple Music listeners).** Once Apple Music is allowed, an album plays through MusicKit's own player on the person's subscription, with a scrubber in the playing song's row (`src/screens/RecTracks.tsx`, `modules/apple-music`); next and previous are in the bar above the tabs and on the lock screen. Before that, or where MusicKit can't play it (no subscription, the web), pressing the record opens Apple's embedded player, with a button to allow Apple Music. A bar (`AppleMiniPlayer`) shows it on every screen, the record player included. Starting an album stops an episode and the reverse, so only one thing plays. The record player (`src/screens/RecordPlayer.tsx`, `src/ui/turntable`) drives the same player: it follows the music, so a skip on the lock screen moves the needle too. Nothing goes through our server. CI builds the Swift but can't run it, so check it on a phone after `npm run build:ios`.
- **Up next.** Picks can be lined up to play one after another: "Add to Up next" on a pick's page, or "Play all" on Still to listen, which leaves out the ones still wrapped. A line on top of the player bar says what's next and opens the list, where picks can be moved, removed or played now, and the ones that just played can be rated. A video, and anything else a button here can't start, waits in the bar for you to press play, and so does the first one left when nothing is on. The rules are in `shared/upNext.ts` and `src/lib/upNext.tsx` carries them out. Albums one after another are handed to Apple Music ahead of time (`setNext` in `modules/apple-music`), so they're meant to carry on with the phone locked; going from an album to an episode needs the app awake. The list stays on the device.
- **The cover sets the color.** An album's page takes its colors from the album's cover, as does each pick's card on Today: the page, the highlighter marks behind the title and artist, the stars and the buttons. The server reads a cover's main colors once, when it first sees the album (`server/src/coverColors.ts`; a timer catches up on older ones), and `shared/albumColors.ts` turns them into a light and a dark palette, keeping every text and icon color readable. Until a cover has been read, or when it can't be, the page uses the app's own colors.
- **Club colors.** Each club has a color, shown as a rounded square with its first letter beside its name in Settings, on Send and on Today when you're in more than one. It starts as one picked from the club's id; an admin can choose another of six on the club's page.
- **Light or dark**, or matching the device (the default), chosen in Settings and kept on that device.
- **Profiles.** Tap a sender on an album's page, a person in a club, or "Your profile" in Settings to see what someone has sent: their picks, the clubs you share, an average rating and what is between you. A club's page shows its totals and best rated picks. Only picks that have reached you appear (never ones lined up), only from clubs you're both in, and ratings follow the same hiding rules as the album page.
- **The shelf**: everything you've sent and been sent, by month, with what everyone thought.
- **Admins.** Whoever starts a club is its admin, and can make others admins too. Admins can pause a club where everyone gets the same pick (nothing goes out and the queue waits), change how
  the club works, rename it, make new invite links and remove people; everyone can share the link and
  leave. A club always has one: when the last admin leaves, whoever joined next takes over. Removing
  someone also gives the club a new invite link, since they have the old one (leaving on your own doesn't).
- **After you leave a club** (or are removed), the albums you sent and got there stay on your shelf, with
  the comments and reviews the others had written by then. What they write after that isn't shown to you,
  unless you come back (`server/src/departures.ts`).
- **Invite-only.** On the live server, a new email can only sign up after opening a club's invite
  link (or being on the `SIGNUP_EMAILS` list). Anyone with an account signs in as usual. The link says what
  the app is and names the club before sign-in (`GET /invites/:code/club`, the name and nothing else);
  who's in it shows after.
- **Limits on sign-in codes.** Every code is an email, so there's a limit to how many go to one address, to
  people on one network, to new people from one invite, and to new people altogether in a day
  (`server/src/signInLimits.ts`). They're set so that a club of 15 signing up in one house is never refused.
  Someone who already has an account is only held to the first two.
- **Report and block.** A "…" button on a comment, a note, an album someone sent, or a person in a club opens a
  sheet to report it, block them, or both. A report is saved and emailed to `REPORTS_EMAIL` with what
  was written. Blocking hides that person's comments, notes and albums from the person who blocked them
  (and stops their notifications and deliveries); they aren't told. Blocked people are listed in
  Settings, where they can be unblocked. A club's admins also see its open reports on the club's page
  (never who reported) and can mark them handled. A report about something an admin can't see yet (an album
  that hasn't reached them, others' notes before they've given their own) is listed without what was written.
  One person can send 20 reports a day.
- **Word filter.** Every name, note and comment is refused, with a message saying which, if it holds a slur or
  tells someone to kill themselves (`server/src/wordFilter.ts`, matched by whole word, so ordinary
  swearing and words that merely contain one get through). Favorite lines aren't filtered, since they quote lyrics, and
  nor are reports, so they can quote what they report.
- **App Review account.** Apple's reviewers can't read an email or follow an invite, so one email
  (`REVIEW_EMAIL`) signs in with one fixed six-digit code (`REVIEW_CODE`) and no email is sent. The account
  gets a "Demo club" with made-up members, an album that arrived today, another from yesterday, notes and
  comments to report or block. It's rebuilt on every sign-in, so deleting the account (which reviewers
  check) leaves nothing broken. It opens only that account and does nothing until both are set. Wrong codes are
  limited for each network, and an invite to a club that account made signs nobody new up. Put the
  email and code in App Store Connect, under App Review Information, "Sign-in required".
- **Privacy policy, terms and support.** `public/privacy.html`, `public/terms.html` and `public/support.html`,
  served at recordmendations.com/privacy.html, /terms.html and /support.html (privacy and support are the URLs
  App Store Connect asks for), linked from Settings and the sign-in screen, which says that signing in agrees
  to the terms. The contact address in them is hello@recordmendations.com. If what the
  app keeps or who it sends data to changes, change the policy in the same PR.
- **Printed invites.** "Print an invite" on a club's page makes a page to give someone: their name,
  a note, and a QR code that opens the invite, with the link and code written out. It stops working when
  the club gets a new invite link.

## How it's built

```
src/app       routes (Expo Router), each a thin wrapper around a screen
src/screens   the screens
src/ui        the design system: theme tokens, kit.tsx (type, buttons, fields, cards), icons, album art;
              the wrapping is in src/ui/wrap (shared/tear.ts works out the tear)
              the record player in src/ui/turntable (shared/turntable.ts has its sides and geometry),
              the tape deck in src/ui/tape and the TV in src/ui/tv (shared/tape.ts has their winding,
              shared/tv.ts what the TV and public/tv.html say to each other)
src/lib       the API client, the session, notifications, small platform helpers (*.web.ts for the web)
shared/       pure TypeScript both sides use: album days (day.ts), who sends next (rotation.ts),
              music links (links.ts), the API's shapes (types.ts)
plugins/      config plugins: the App Group, and the share extension's Xcode target (lib/nativeTarget.js,
              copied from Franki)
targets/share the share extension (Swift): finds a shared album and sends it, as whoever is signed in
server/       the API: Hono + SQLite (node:sqlite) on Fly.io, run as TypeScript by Node directly
tests/        tests for shared/; server/test/ for the API (an in-memory database, a fake clock)
```

Albums come from Apple's catalog (the free iTunes Search API: search, artwork, track lists, the Apple
Music link). With Spotify credentials the server also finds the exact Spotify album; without them,
"Open in Spotify" opens a Spotify search for it. YouTube Music has no API, so it's always a search.

A pasted link, a show's feed or a cover can be anywhere, so the server fetches those with `safeGet`
(`server/src/safeFetch.ts`): public addresses only, checked as it connects and again on every redirect, and
only so much of each. Anything new that fetches an address someone gave goes through it too. A request
to the API can be up to 2 MB (`server/src/readBody.ts`).

## Working on it

```bash
npm install && npm install --prefix server
npm run dev:api        # the API on :8787; emails and notifications are printed, not sent
npm run web            # the app in a browser (expo start --web)
npm run ios:device     # a development build on a plugged-in iPhone (needs a Mac with Xcode)
npm run verify         # typecheck app and server, run the tests (also in UTC+14), print decision marks the branch removes, git status
```

To point a phone at the API on your computer: `EXPO_PUBLIC_API_URL=http://<your-mac's-ip>:8787 npx expo start`.

## Setting it up

Once:

1. **API on Fly.io.** `fly apps create recordmendations-api`, `fly volumes create recordmendations_data --size 1 --region ewr`,
   then the secrets: `fly secrets set RESEND_API_KEY=...` (the same Resend account as Wishy; add
   recordmendations.com there and put the DNS records it shows in Namecheap, so mail can go out from
   hello@recordmendations.com). Optional: `SPOTIFY_CLIENT_ID` and
   `SPOTIFY_CLIENT_SECRET` from a Spotify developer app, for exact Spotify links. Spotify blocks the
   Web API for an app whose owner has no Premium subscription, so skip these without one. Sign-ups are
   invite-only (`SIGNUPS = "invite"` in `fly.toml`), so the first account needs to be allowed in:
   `fly secrets set SIGNUP_EMAILS=you@example.com` (a comma-separated list). For App Store review, `fly secrets set REVIEW_EMAIL=... REVIEW_CODE=...`
   with six random digits, since that code never changes (`node -p "crypto.randomInt(1e6).toString().padStart(6, '0')"`
   prints some), and `fly secrets unset REVIEW_EMAIL REVIEW_CODE` once the review is over. Reports from the app are
   emailed to `fly secrets set REPORTS_EMAIL=you@example.com`; without it they're only saved in the
   database. Deploy with
   `fly deploy --ha=false`, then `fly certs add api.recordmendations.com` for the API's own address, or add a `FLY_API_TOKEN` repo secret (`fly tokens create deploy`) and every
   push to master that touches the server deploys it. For notifications in the web app, make a key
   pair once, `npx web-push generate-vapid-keys`, then `fly secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=...`;
   without them the web app doesn't offer notifications (the iPhone app is unaffected). The machine stays on (about $2 a month) so
   albums and notifications arrive on the hour; see the comment in `fly.toml`.
2. **Web app on GitHub Pages.** Settings, Pages, Source: GitHub Actions. Each push to master that
   touches the app publishes it at recordmendations.com: set the custom domain under Settings, Pages,
   and enforce HTTPS once its certificate is ready.
   DNS (Namecheap, Advanced DNS): four `A` records for `@` pointing at GitHub Pages
   (185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153), a `CNAME` for `www` to
   `fdsimms.github.io`, and a `CNAME` for `api` to `recordmendations-api.fly.dev`. Remove any old
   records for `@` and `www` (a Netlify one, or Namecheap's parking page) first.
3. **iPhone app.** `npx eas-cli init` once (it creates the Expo project and writes its id into
   app.json; notifications need it), then `npm run build:ios` on the Mac builds it locally, and
   `npx eas-cli submit -p ios` sends it to TestFlight for both phones.

## Backups

Everything is in one SQLite file on one Fly volume. Fly takes a snapshot of the volume every day and
keeps each for 5 days by default. See them with:

```bash
fly volumes list                                  # the volume's id
fly volumes snapshots list <volume id>
fly volumes update <volume id> --snapshot-retention 14   # optional: keep new ones 14 days (60 at most)
```

A host failure can still lose what changed since the last snapshot, and snapshots live with Fly, so
save a copy of your own now and then, and before anything risky:

```bash
fly ssh console -C 'node server/scripts/backup.ts'
fly ssh sftp get /data/backup.db recordmendations-$(date +%F).db
fly ssh console -C 'rm /data/backup.db'
```

Don't download `recordmendations.db` itself: its latest changes can be in the `-wal` file beside it.
The copy holds everyone's email address, notes and comments, so keep it somewhere private and delete
old ones.

**Restoring a snapshot.** This starts a second machine on a new volume made from the snapshot, then
removes the old machine. Anything newer than the snapshot is lost, including what people do between
the two steps, so do them back to back. (Don't scale to 0 first: Fly can't scale back up from there.)

```bash
fly machine list                                 # the old machine's id
fly scale count 2 --with-new-volumes --from-snapshot <snapshot id>
fly machine destroy <old machine id> --force
```

Open the app and check it. The old volume is left alone in case you need it. Once you're sure,
`fly volumes destroy <old volume id>` deletes it for good; until then Fly charges for both.

**Restoring your own copy.** This replaces the database, so save a copy of the current one first.

```bash
fly ssh sftp put recordmendations-2026-12-22.db /data/restore.db
fly ssh console -C 'sh -c "mv /data/restore.db /data/recordmendations.db && rm -f /data/recordmendations.db-wal /data/recordmendations.db-shm"'
fly machine restart
```

## Acting on a report

The terms promise every report is looked at within 24 hours, and that what breaks them comes down,
with the account that posted it. A club's admins can remove someone from their club; anything more
is done on the server with `server/scripts/moderate.ts` (logic in `server/src/takedown.ts`). Each
report email starts with the commands for that report. Each one says what it would do, and only does
it when run again with `--yes`:

```bash
fly ssh console -C 'node server/scripts/moderate.ts reports --db /data/recordmendations.db'
fly ssh console -C 'node server/scripts/moderate.ts remove <report id> --yes'
fly ssh console -C 'node server/scripts/moderate.ts remove-account <report id or email> --yes'
```

`remove` deletes a reported comment, or clears a reported note (on an album someone sent, what they
wrote on it; on a review, the note), and marks the report handled. `remove-account` removes the account
the report is about exactly as Delete my account does, marks every report about them handled, and
gives each club they were in, or had left, a new invite link. The old links stop working, so coming
back takes someone in the club sending them the new one.

## Bringing over the old app

A one-off for the two people whose history is in the Airtable version, so it's a script rather than a
feature. Both of you sign in to the new app once and put yourselves in a club (say "Us"). Then:

1. In Airtable, open the old table and use the view menu's "Download CSV".
2. Copy it onto the server: `fly ssh sftp shell`, then `put ~/Downloads/Table\ 1-Grid\ view.csv /data/old.csv`.
3. Check it, then run it:

   ```bash
   fly ssh console -C 'node server/scripts/import-airtable.ts /data/old.csv --db /data/recordmendations.db --group "Us" --person "Frankie=you@example.com" --person "Maya=them@example.com" --dry-run'
   fly ssh console -C 'node server/scripts/import-airtable.ts /data/old.csv --db /data/recordmendations.db --group "Us" --person "Frankie=you@example.com" --person "Maya=them@example.com"'
   ```

`--person` says whose email each name in the file's Recommendee column is, so use the two names as
they're written there. Running it again adds
nothing new. Artwork fills in over the next few minutes.
