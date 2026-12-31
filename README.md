# Yggdrasil (working name)

A knowledge graph of current events drawn as a glowing world tree. Every thread is a
storyline, every light on it is a moment, every root is a tag. Clicking a light flies
the camera to it and opens what happened there; where another storyline flowed in, the
overlay splits to show both.

Storylines are grouped into realms (War and conflict, Technology, Economy), each with a
tree of its own at `/r/<realm>`. The landing page is the "Now" tree: the most recently
active storylines of every realm.

Where an event in one realm shaped an event in another, a glowing thread joins the two.
Beside a realm's tree the other realm's tree stands small (above it, on a phone held
upright), carrying only the storylines and events that are linked. The thread runs from
the node here to the event there and turns from one storyline's colour to the other's.
Pointing at the event over there says what it is and why the two are related; clicking
it, or the small tree's name, goes to it on its own tree. On the Now tree both ends are
on the same tree, and a link between two realms is drawn thicker than one inside a realm.

The name and the `@yggdrasil/*` package scope are placeholders.

## Run it

Needs Node 22+ and pnpm 9.

```bash
pnpm install
pnpm dev
```

- Web: http://localhost:3000 (Next picks the next free port if 3000 is taken)
- API: http://localhost:4000 (`/health`, `/v1/tree`, `/v1/realms/war/tree`)

No database to install. Unless told otherwise the API keeps everything in memory: it
loads the storylines under `apps/api/content` on start and forgets accounts when it
stops. [Database](#database) explains how to keep data in Firestore instead.
**Those storylines were researched and written by AI agents and have not been reviewed
by a person.** Every point links to its source, and the UI labels them "AI-drafted, not
yet reviewed".

Sign-in is off until you connect it (next section); the site is read-only without it.

### The mobile app

`apps/mobile` is the same tree as a phone app (iOS and Android), built with Expo and
React Native. It reads the same API and draws with the same layout code as the website.
To try it on your own phone you need no developer account and no Xcode or Android
Studio, only the free **Expo Go** app from the App Store or Google Play.

1. Start the API as above and leave it running: `pnpm dev`.
2. In a second terminal, from the repo root: `pnpm mobile`. A QR code appears.
3. Put the phone on the same Wi-Fi as the computer. On an iPhone, point the Camera app
   at the QR code and tap the link; on Android, scan it from inside Expo Go.

The first time, the computer may ask whether Node may accept incoming connections: say
yes, or the phone cannot reach it. Press `w` in that terminal to open the app in a
browser instead, which is handy for checking a change without picking up the phone.

The app finds the API by itself while it is being developed: it asks the computer it
loaded its code from, on port 4000. A published app has no such computer and must be
told where the API is hosted, with `EXPO_PUBLIC_API_URL` (see
`apps/mobile/.env.example`).

Expo Go runs one Expo SDK at a time, the newest. This app is on SDK 58, current in
December 2026, with SDK 59 in beta. When Expo Go moves on and refuses to open the app,
upgrade it: `npx expo install expo@latest --fix` in `apps/mobile`.

What it does today: the Now tree and each realm's tree, turned with one finger and
zoomed with two; storylines, entries with their sources and causes, and tags; sign-in
with the same accounts as the website, and [trees of your own](#your-own-trees); and, on
an entry, "Add new info" and "Suggest edit", which wait for review as they do on the
website.
**It has been run in a browser and bundled for both phones. The first try in Expo Go, on
29 December 2026, stopped as the app started; that is fixed, but nobody has yet seen it
draw on a real phone**; `docs/ARCHITECTURE.md` section 8 says what that leaves unknown.

#### Sign-in in the mobile app

There is nothing to set up twice. While it is being developed, the app borrows the
website's sign-in settings from `apps/web/.env.local` each time `pnpm mobile` starts, so
both sign in to the same Firebase project and an account made on one works on the other.

- **The website uses a real Firebase project** ([Connect a real Firebase
  project](#connect-a-real-firebase-project)): the app signs in too. Tap **Sign in** at
  the top right.
- **The website uses the local emulator** ("Try it locally"): a phone cannot reach an
  emulator that listens on the computer's own `127.0.0.1`, so on a phone the app says
  sign-in is not set up and only reads. The browser preview (press `w`) runs on the
  computer and does sign in with the emulator.
- **There is no `apps/web/.env.local`**: sign-in is off and the app only reads.

After changing the sign-in settings, stop `pnpm mobile` and start it again. The browser
preview keeps a cache of the old ones: clear it once with
`pnpm --filter @yggdrasil/mobile exec expo start --clear`.

A build that goes to a store has no website file beside it. Give it the four values as
`EXPO_PUBLIC_FIREBASE_*` variables instead (see `apps/mobile/.env.example`); when set,
they win over the website's.

#### A build for the App Store

A store build is made by Expo's build service, EAS, on its own machines, so the Mac needs
no Xcode. **This was set up on 31 December 2026 and has never been run: no build has been
made yet.** Three things are still missing before the first one:

- **A bundle identifier**: `ios.bundleIdentifier` in `apps/mobile/app.json`, and
  `android.package` for Google Play. It is the app's permanent name at Apple and cannot be
  changed after the first upload, so it waits for the domain.
- **Where the servers are.** Put these under `build.production.env` in
  `apps/mobile/eas.json`: `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SITE_URL` and the four
  `EXPO_PUBLIC_FIREBASE_*` values. All six are public by design. A build for the store
  stops before it starts without them, or with an address that is not `https://` or that
  names your own computer, and says which one is wrong (`apps/mobile/app.config.js`).
  Otherwise it would build, upload, and then show everybody who installs it that it
  cannot reach anything.
- **A real icon.** `apps/mobile/assets/icon.png` is still Expo's placeholder.

Then, in `apps/mobile`:

```bash
npm install --global eas-cli
eas login       # with a free account from expo.dev
eas init        # once: writes the project's id into app.json; commit that change
eas build --platform ios --profile production
eas submit --platform ios --latest
```

The first `eas build` asks for your Apple ID and makes the signing certificate itself.
`eas submit` uploads the build to App Store Connect, where it shows in TestFlight some
minutes later; install it from there on a phone before sending it to review.

What is already set: version 1.0.0, with EAS counting the build number up at every build
(`appVersionSource` and `autoIncrement` in `eas.json`); the answer to Apple's question
about encryption (`usesNonExemptEncryption: false`, since the app only uses HTTPS); and
iPhone only (`supportsTablet: false`), because the app has no tablet layout, and with
tablet support on Apple asks for iPad screenshots and reviews the app on one.

The build machine starts from a fresh checkout, so before the app is bundled it builds the
two packages the app shares with the website (`eas-build-post-install` in
`apps/mobile/package.json`). When the app starts to depend on another package of this
repository, add it there; a test fails until you do.

### Other commands

All from the repo root:

| Command | What it does |
| --- | --- |
| `pnpm mobile` | Starts the mobile app's development server ([The mobile app](#the-mobile-app)) |
| `pnpm test` | Every package's tests. The API's boot the app in-process, with data kept in memory |
| `pnpm test:firestore` | The same, plus the storage tests run against a local Firestore emulator. Needs Java |
| `pnpm typecheck` | Type-check every package |
| `pnpm build` | Production builds. The web build calls the API, so the API must be running |
| `pnpm emulators` | Starts a local Firebase Auth emulator on port 9099 |
| `node apps/api/content/check.mjs` | Checks the drafted storylines against the content rules |
| `node apps/api/content/check-links.mjs` | Asks every cited address whether it still exists |
| `node apps/api/content/review.mjs` | Shows how many nodes a person has reviewed; with a storyline, walks you through reviewing it ([Reviewing content](#reviewing-content)) |

The same type check, tests and content check run on every pull request and every push
to `main` (`.github/workflows/ci.yml`).

## Search

Type a person, a place or a topic and the camera flies to it.

- **On the website**: the Search button at the top right, or press `/` (or Ctrl+K, ⌘K on
  a Mac) anywhere. Results appear as you type. The arrow keys move through them, Enter
  goes to the one that is lit, Esc closes. The words you typed stay in the field, so
  opening it again and pressing Enter on the next result is quick.
- **In the app**: the magnifying glass in the header.

It finds three kinds of thing, and going to each is the same as clicking it on the tree:

| Result | Matched on | Where the camera goes |
| --- | --- | --- |
| A storyline | Its title, and the names of its tags and its realm | Along its thread |
| A root (tag) | Its name | To that root, with its storylines lit |
| An entry | Its headline and the text of its points | To that light on its thread |

When the result belongs to another realm's tree than the one on screen, the tree is
swapped first. A tree draws only the newest 8 entries of each storyline; for an older
entry the camera looks along its storyline's thread instead, and the entry opens as
usual.

How it matches: every word you type has to be found, as the beginning of a word
("micro" finds Microsoft), with accents and capitals ignored and a plural also finding
its singular. A hit in a title or headline counts for more than one in the text, and
among equals the newest comes first. It does not correct spelling and knows no synonyms:
"tariffs" finds nothing unless an entry uses that word.

It searches the public storylines only. Storylines people wrote on their own trees and
trees published to the community tab are not searched, whoever is asking.

The API's side is `GET /v1/search?q=`, at least 2 characters and at most 80, answering
with up to 5 storylines, 5 tags and 12 entries. It searches the content the API already
holds in memory, so it costs no database reads and needs no index or search service.

Tried on 26 December 2026 on the website in a browser and in the app's browser preview at
phone size, with the 13 drafted storylines. **Not tried on a real phone.**

## Sign-in

Accounts use Firebase Authentication: email and password, with a confirmation email.
Firebase keeps the email address and password. The API only verifies the token Firebase
issues and keeps its own record per account (handle, trust points).

### Try it locally, with no Firebase project

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
pnpm emulators   # in one terminal
pnpm dev         # in another
```

The emulator sends no email. The confirmation link is printed in the emulator's
terminal; open it, then choose "I've confirmed it" in the account dialog. Accounts made
this way disappear when the emulator stops.

### Connect a real Firebase project

Tried once, on 3 December 2026: signing up, the confirmation email and choosing a
handle worked. Resetting a password has only been tried against the emulator.

1. In the Firebase console, create a project. Under Authentication, enable the
   Email/Password sign-in method.
2. Under Project settings, add a Web app and copy its `apiKey`, `authDomain`,
   `projectId` and `appId` into `apps/web/.env.local` as the four
   `NEXT_PUBLIC_FIREBASE_*` values. Remove the emulator line.
3. In `apps/api/.env`, set `FIREBASE_PROJECT_ID` to the same project id and remove
   `FIREBASE_AUTH_EMULATOR_HOST`.
4. When the site has a real domain, add it under Authentication > Settings >
   Authorized domains.

The web values are public by design: every visitor's browser receives them. For
sign-in the API needs no Firebase key at all. Keeping data in Firestore does need one:
see [Database](#database).

### Deleting an account

A person deletes their own account by typing their password once more: on the website
under their handle, at the foot of the account dialog, and in the app at the foot of the
account screen. It is one account, so it goes from both. The page `/delete-account` says
what is removed and leads to the same form without the app; it is the address to give
Google Play, which asks for one.

Removed at once: the account with its handle and settings, the person's own trees with
what they wrote on them, the ones they published, their likes and comments, the suggestions
they sent, the reports they made or that were made about them with the copies of what was
reported, the list of storylines they follow with their choice of a digest, and the sign-in
at Firebase with its email address and password.
The trees are then gone for the people they were shared with too.
What stays is a note in Firestore (`deletedSignIns`) with the sign-in's id and the time.
It keeps a phone or tab that is still signed in from bringing the account back, and is
cleared when somebody else deletes theirs a day or more later.

One more thing stays when the account was **suspended** at that moment: the suspension,
with its date and reason, under a fingerprint of the email address (`suspendedAddresses`).
Whoever signs up with that address again gets an account that starts out suspended, and
the note is removed then; until then it stays. The address itself is not kept, but
somebody who has the database and guesses an address can test the guess against the
fingerprint. The page `/delete-account` tells people of both notes. Say so in the privacy
policy too.

The API removes the sign-in itself, so for this it needs more than the project id: the
same service-account key it uses for Firestore ([Database](#database), step 2). The key
the Firebase console generates is allowed to. With another service account, or on
Google's hosting, give it the role **Firebase Authentication Admin**. Without it the API
refuses the deletion before touching anything, and logs why. The local emulator needs
nothing.

Tried on 25 December 2026 against the Auth and Firestore emulators, on the website and in
the app's browser preview. **Not tried against the real Firebase project or on a phone.**

## Your own trees

A signed-in reader can keep up to 3 trees of their own. A tree holds up to 16 storylines
and is drawn exactly like a realm's tree. Some are public ones the reader chose
("pinned"); the others they write themselves.

- **Pin** a public storyline with "Pin to a tree" on its panel, or tick it in the tree's
  own list ("Edit tree").
- **Write** a storyline with "Write a storyline": a title, a colour and a first entry.
  More entries are added from its panel, in any order, because a storyline runs by date.
  An entry needs a headline and a date; points, their dates and sources, and up to three
  links to what led there are optional. A link can lead to a public entry or to one on
  the same tree. Up to 30 entries in each. Saving takes effect at once, and nobody
  reviews it.
- **Share** a tree with up to 20 people by their handle. They can read everything on it
  but change nothing. It asks for a confirmed email address first. A tree says whose it
  is and that nobody reviewed it, and a reader can report it, block its owner or take it
  off their list.
- **Invite** by email address when you do not know somebody's handle. They sign in or sign
  up with that address, confirm it, and accept; only then do you see their handle. An
  invitation takes one of the 20 places, lapses after 30 days, and can be taken back
  before. When somebody turns it down, you are not told.

The next time they open the site or the app, a card tells people what was shared with them
or who invited them, and "My trees" or "Shared trees" shows how many are new. There is no
push notification, and no email when you share by handle.

**Invitations are emailed only once you give the API a mail server.** Any provider that
offers SMTP will do. Set `SMTP_URL`, `MAIL_FROM` and `SITE_URL` together in `apps/api/.env`
([Configuration](#configuration)). Without them an invitation still works: the owner is
offered "Write to them", which opens their own email program with the message filled in.

On the website, "My trees" and, once somebody shares one, "Shared trees" are in the row of
realms, and a tree lives at `/y/<id>`. In the app both are under the "My trees" tab. To
anybody the tree is not shared with, its address answers "not found".

What readers report waits for a moderator ([Reports and moderators](#reports-and-moderators)).
To show one to everybody, publish it ([The community tab](#the-community-tab)).
Not built: images, videos or tags on what you write (`docs/ARCHITECTURE.md` section 10).

Tried on 25 December 2026 in a browser, on the website and in the app's preview, with two
accounts on the Auth emulator and the data in memory. The storage code passes its tests on
the Firestore emulator. Emailed invitations were sent to a stand-in mail server on the same
machine. **Not tried against the real Firestore, a real mail server or on a phone.** Apart
from the mail server nothing needs setting up: the collections appear on first use.

## The community tab

A signed-in reader with a confirmed email address can make one of their own trees public:
"Publish", on the tree or in its list. Everybody then finds it under "Community", with no
sign-in, at `/c` on the website and in a tab of its own in the app.

- **What is published is a copy.** It shows the public storylines on the tree and everything
  its owner wrote, under their handle and marked as not reviewed. What they change later
  stays private until they choose "Publish it again as it is now".
- **Take it back** removes the copy with its likes and comments. The tree itself stays.
- **Browse** by newest or most liked, and by realm, which its owner picks when publishing.
- **Like and comment** with a confirmed email address. A comment is plain text, up to 1,000
  characters. Its writer can delete it, and so can whoever published the tree.
- **Report or block** from the tree or from a comment. A report goes to the moderators (next
  section). Trees and comments by people a reader blocked are left out for them, and those
  people cannot like or comment on what the reader publishes.

Tried on 25 December 2026 in a browser, on the website and in the app's preview, with five
accounts on the Auth emulator and the data in memory. The storage code passes its tests on
the Firestore emulator. **Not tried against the real Firestore or on a phone.** Nothing
needs setting up for it: the collections appear on first use, and no index is needed.

**Take legal advice before you let strangers publish.** Anybody could then write something
about a real person on your site, and you would have to answer for how you deal with it.

## Following a storyline

A signed-in reader can follow up to 50 public storylines with "Follow" on a storyline's
panel, on the website and in the app. Who follows what is private. A storyline shows only
how many people follow it: the number that used to be labelled "Watching", which now counts
something.

- **A notice when it grows.** The next time they open the site or the app, or come back to
  it after five minutes away, a card says which storylines grew and by how much: new
  entries, and new points on older ones. Opening the storyline or the list counts as having
  seen it. There is no push notification.
- **Following** lists what they follow, the storylines that grew first, with each new entry
  and each entry that gained points: `/following` on the website and a "Following" tab in
  the app, both there once they follow something.
- **A digest by email**, off until they choose it on that page: daily, or weekly on
  Mondays, at 8:00 in the morning by the clock of the device they chose it on. It lists
  what grew since the last one. None is sent when nothing grew, or when they already saw it
  on the site. It goes only to a confirmed address, and each one ends with a link that
  stops them without signing in (`/digest/stop`).

**Digests are emailed only once the API has a mail server**, the same three settings as for
invitations: `SMTP_URL`, `MAIL_FROM` and `SITE_URL` ([Your own trees](#your-own-trees)).
Until then the choice is kept and the page says that nothing is sent. The API keeps no copy
of anybody's address: it asks Firebase for it each time, so it needs the service-account
key ([Database](#database), step 2), as deleting an account does.

Two things to know before relying on it:

- **A storyline has "grown" when it has more entries than at the reader's last look, or an
  entry has more points.** A correction that only changes a text is not growth.
- **Nothing on the site makes a public storyline grow yet.** Readers' suggestions are stored
  and not merged, so a storyline changes only when you edit its file under
  `apps/api/content` and run `db:seed`. The content rules allow 8 entries in a file, and
  all 13 storylines have 8, so until those rules change or merging is built, what followers
  hear about is new points.

The API process sends the digests itself and looks every ten minutes. One that is not
running at 8:00 sends when it next runs.

Tried on 26 December 2026 with an account on the Auth and Firestore emulators, on the
website and in the app's browser preview: following, the card, the list, the digest sent to
a stand-in mail server on the same machine, and its stop link. The storylines were grown by
a script, past the 8 entries the files allow. **Not tried against the real Firebase
project, a real mail server or on a phone.** Nothing needs setting up in Firestore: the
`follows` collection appears on first use and needs no index.

## Sharing a view

Any view of a tree can be sent to somebody as a link that opens it the same way: the same
tree, with the same storyline, entry or tag open on it, turned and zoomed as it was.

- **On the website** the share button is in the header, beside the account button, and in
  an open entry beside "Add new info". It gives the link, to copy or to send, and a picture
  of the view with a caption, to save, copy or send. The picture is made in the browser.
- **In the app** the same button in the header opens the phone's share sheet with the link.
  The link goes to the website, so whoever gets it needs no app. The app sends no picture.
- **In a chat**, a link to the site comes with a picture of what it opens: the tree, realm,
  storyline, entry or tag, drawn by the web server. For this the web server has to know its
  own public address: set `SITE_URL` where the website is built and run.
- **A link to somebody's own tree** opens only for the people that tree is shared with. The
  share button says so before it hands one out.

The link is the page's own address with up to four things added, as in
`/b/energy-transition?on=now&turn=24&tilt=-6&zoom=160`. `on` names the tree behind, when
the address alone would open another. `turn` and `tilt` are degrees away from where the
camera stands by itself, and `zoom` is a percentage of how close it stands. Being relative,
they frame the same thing on a phone as on a wide screen. A link does not say which day a
replay stood at: it opens the tree as it is today.

The app opens these links too. Installed as an app of its own it takes
`yggdrasil://b/energy-transition?on=now`; in Expo Go it takes
`exp://<your computer>:8081/--/b/energy-transition?on=now`. A link to the website still
opens in the phone's browser: sending those to the app needs the site on its own domain and
store builds, neither of which is set up.

Tried on 26 December 2026 in a browser, on the website and in the app's preview. **Not
tried on a phone**: neither the share sheet, nor a link arriving from another app. Nor has
a chat app fetched a preview from a hosted site.

## Replay a tree

"Replay", in the bottom corner of every tree on the website and above the foot of the
screen in the app, plays the tree growing from its first day to today.

- **One stop for each day on which something happened**, not one for each day of the
  calendar: the Now tree runs from 1933 to 2026 in 94 stops. Drag the slider, tap it, or
  move it with the arrow keys.
- **Play** goes through the days by itself: about 24 seconds for a whole tree, and never
  slower than 0.8 seconds a day or faster than a quarter of a second. At the last day the
  button offers to play it again.
- **The bar says what happened that day.** Choosing an entry there opens it. The replay
  waits while something is open and is still on the same day afterwards. Opening something
  that had not happened yet by that day ends it, and so does the cross or Escape.
- **Nothing moves.** The tree is laid out as it stands today, and the replay only decides
  what is lit. With the newest entries at the trunk (the default), a thread appears whole
  on the day its storyline began and its entries fill in from the tip towards the trunk.
  With the newest at the tip, the thread itself grows outward.
- A tree shows only the newest entries of a long storyline, so those are the ones a replay
  has. The thread still appears on the day the storyline really began.
- On a realm's tree, the small tree of another realm appears with the first link that leads
  to it, once the entry here and the event over there have both happened.
- For a reader who asked their device for less motion, it opens on the first day and waits.

It works on the Now tree, the realm trees, a reader's own trees, trees shared with them and
published ones. Tried on 26 December 2026 in a browser: the website on the public trees and
on a reader's own tree with a storyline they wrote (Auth emulator, data in memory), and the
app's preview on the public trees. **Not tried on a phone**, where the slider is drawn and
dragged by the app's own code.

## Reports and moderators

A moderator decides about what people report. Name yourself one: in the Firebase console,
under Authentication, copy your **User UID**, set `MODERATORS=<that id>` in `apps/api/.env`
and restart the API. Several ids go in a list with commas. It is an id and not a handle,
because a handle can be given up and taken by somebody else.

Your account on the website then has a line "Reports" that says how many wait and opens
`/moderation`, where they are read and decided. The app has no such page.

Two more settings belong with it:

- `MODERATION_EMAIL=<an address you read>` is where somebody writes who thinks you decided
  wrongly. Whoever is suspended, or had something taken down, is shown it beside the reason,
  on the website and in the app. Unset, they are told the reason and not where to object.
- With `SMTP_URL`, `MAIL_FROM` and `SITE_URL` set, as for invitations, **each moderator gets
  an email when something is reported**, at the address they sign in with, once they have
  confirmed it. It links to `/moderation` and leaves out what was reported. At most one an
  hour: the first report sends it at once, and reports that follow within the hour send one
  more when the hour ends, if any still wait. Without a mail server nobody is written to,
  and the line in your account is the only sign.

The API says in its log at start which of the two is missing.

- **A report** is about a shared tree, a published one, or a comment on one. It waits until a
  moderator decides. Several reports of one thing are one item. A moderator can read a
  private tree that somebody reported, and no other.
- **A copy is taken with every report** of what the thing said at that moment. Each report
  on the page says whether the thing still reads the same; when its owner changed or
  deleted it since, **What it said then** shows the copy. The copy stays after the
  decision, under "Reports of it that were decided about", for when somebody objects. It
  goes when the person who reported or the owner of the thing deletes their account.
- **Leave it up** closes the reports and changes nothing.
- **Take it down** hides it from everybody but its owner, who is told why. It is not
  deleted, and **Put it back** undoes it.
- **Suspend** stops an account from adding or changing anything, and hides its trees and
  comments from everybody else. The person can still read, delete what is theirs, and
  delete the account. They are told why, in their account. **Reinstate** undoes it.
- **Deleting the account does not lift a suspension.** Somebody who signs up again with the
  same email address starts out suspended, with the same date and reason. Other ways of
  writing the same mailbox count as the same address: capitals, `name+anything@`, and the
  dots in a Gmail name. Under "Decided" a line without a moderator's name says that they
  came back, and **Reinstate** on it lifts the suspension for good.

Every decision is kept with who made it, when and why (`decisions` in Firestore), until the
person it concerns deletes their account.

**Blocking** needs no moderator. Anybody can block a person, from a tree that person shares
with them or published, from a comment, or by handle in their own account: whatever the two
share with each other stops being shared, and neither can share with the other again until
the block is lifted. In the community tab the reader no longer sees what that person made,
and that person cannot like or comment on what the reader publishes.

Tried on 25 and 26 December 2026 with accounts on the Auth and Firestore emulators, on the
website and in the app's browser preview. **Not tried against the real Firebase project or
on a phone, and no email to a moderator has gone through a real mail server.** Nothing
needs setting up in Firestore. Still missing, and they matter once strangers use it: legal
advice on takedowns, and a way to keep a suspended person from signing up with a different
email address, which nothing here can tell from a new person.

## Rate limits

The API limits how often things may be done, and answers 429 with how long to wait. Every
limit is in one table, `apps/api/src/limits/limits.ts`: 600 requests a minute from one
network address, 240 a minute and 5,000 a day from one account, 60 changes a minute and
1,000 a day, and tighter ones for sharing (30 an hour), inviting by email address (20 a day,
3 of them to the same address), liking and following (120 an hour each), commenting (20 an
hour), publishing, reporting and proposing (10 an hour each), and the link that stops the
digests (30 an hour from one address). Signing in happens at Firebase, which
has its own.

The counts are kept in the API's memory, so a restart forgets them and two servers count
separately. A limit marked `kept` is counted in Firestore instead, as the 20 invitations a
day are.

**When you deploy, check `TRUSTED_PROXIES`.** Behind a load balancer with a public address,
or with the website hosted somewhere else than the API, name those machines there. Until
then all their visitors count as one address and share its 600 requests.

## Catch me up

On a public storyline with two or more entries, "Catch me up" gives a short recap of the
whole storyline: where things stand (or how it ended), then how it got there in up to
eight steps. Under each statement are the dates of the entries it rests on, which open
them, and the sources those entries give. The button is on the storyline's panel on the
website and in the app, and needs no sign-in.

Claude writes the recap, through the Claude API, the first time anybody asks for it. That
takes a while, so the reader is shown a note meanwhile. The recap is then kept (`recaps`
in Firestore, or in memory) and handed to everybody who asks, until the storyline changes.

**It is off, and the button does not show, until the API can reach Claude.** To switch it
on, on your own computer:

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

After `ant auth login`, also put `RECAPS=on` in `apps/api/.env`: a sign-in leaves no
variable the API could go by. With `ANTHROPIC_API_KEY=...` in `apps/api/.env` nothing else
is needed. A server takes the key. Restart the API, and its log says which model writes.

- **The model** is Claude Opus 5.6, or whichever `RECAP_MODEL` names. Anthropic gives Opus
  5.6 only to accounts that keep data for 30 days; an account set to keep none is refused
  until it names another model.
- **What Claude is given** is what any reader of the storyline sees: its title, whether it
  is over, and the headlines, dates and points of its newest 40 entries. Nothing about
  readers, and nothing from personal trees: a storyline somebody wrote has no recap.
- **What is checked.** Claude must name the points each statement rests on. A statement
  that names none that exist is left out, and a recap with nothing left is not shown. The
  links come from the storyline, never from Claude, so a recap cannot lead to a page the
  storyline does not cite.
- **What is not checked** is that a statement says what its points say. The recap says so
  under itself: it is written by AI and can get things wrong.
- **When Claude declines.** News is full of wars and weapons, which a safety check can take
  for something else. The request then goes to another model Anthropic picks for the case
  (`fallbacks`, a beta of theirs). If that fails too, the reader is told there is no recap
  and can try again after a minute.
- **At most 100 new recaps a day** for the whole site, because one account pays for them
  all (`recap` in the [rate limits](#rate-limits)). Recaps already written are still
  handed out. The count is in the API's memory, so a restart forgets it.
- **Cost**, by estimate only: a drafted storyline is a few thousand tokens to read and a
  recap a few hundred to write, plus what the model thinks, which comes to a few cents a
  recap at Opus 5.6's prices. It is spent once for each state of a storyline, not once a
  reader.

Tried on 26 December 2026 in a browser, on the website and in the app's preview, **against
a stand-in for the Claude API** that answered with recaps written by hand: the button, the
wait, the recap with its entries and sources, opening an entry and coming back, a storyline
that is over, and a request that was declined. 18 tests in the API, 6 on the website and 3
in the app, and the storage code passes its tests on the Firestore emulator. **No recap has
been written by Claude through the real API yet.** How well it writes them, how long one
takes and what one costs are therefore not known. Not tried against the real Firestore or
on a phone either. Nothing needs setting up in Firestore.

## Sources and trust

Every entry says where it comes from and how widely it is sourced, on the website and in
the app.

- **In an entry**, each point links to the pages it rests on, under the name of whoever
  published them ("Al Jazeera", not `aljazeera.com`). A "Sources" panel lists every
  outlet the entry draws on, what kind of place it is (news organisation, government or
  international body, reference work, a company's own pages, and so on), how many of the
  points lean on it, and its pages. The same panel says whether a person has checked the
  entry against those pages.
- **A three-bar meter** beside the entry's date, and beside each entry in a storyline's
  list, says how many separate outlets it draws on: one bar for one outlet, two for two
  or three, three for four or more. It shows a thinly sourced entry before it is opened.
- **Outlets are counted, not pages.** Two pages from one publisher are one voice:
  `about.fb.com` and `investor.atmeta.com` are both Meta. The panel warns when
  everything rests on one outlet, on Wikipedia alone, or on companies speaking for
  themselves.
- **"3 outlets agree"** appears on a point that names more than one outlet for the same
  fact. A point carries those in `otherSourceUrls`, beside the `sourceUrl` it rests on.
  A first research pass (December 2026) added further outlets to 82 of the 486 drafted
  points, in every storyline; a page was added only after opening it and finding the
  point's event, date and numbers there. Five points where a second outlet said
  something different were then reworded to say who reports what, and cite both
  outlets. Most points still have one source, and the brief for drafting and
  fact-checking agents asks for second sources.

The meter counts and names. It does not say that a page is right, or that it says what
the point claims: that is what review is for (below).

The outlets known by name are a list in `packages/shared/src/sources.ts`. An address
that is not on it still counts, under its site's name; add a line there to give it a
name and a kind.

## Content

The storylines are JSON files under `apps/api/content/storylines`, one per storyline,
with the links between them in `apps/api/content/influences.json`. They were drafted by
AI research agents working from the brief in
[apps/api/content/README.md](apps/api/content/README.md), which also describes the file
format. The rules a draft must meet are checked by `check.mjs`: every point has a source,
at least four different websites per storyline, at most a quarter of the points from
Wikipedia, dates in order, and any second source of a point from a different outlet
than its first.

Each storyline file names the one realm it lives in (`realm`), from the list `REALMS` in
`packages/shared`. Tags say what a node is about and never repeat a realm.

Passing the check means a draft is well formed and its links exist. It does not mean
the facts are right. Every point has been checked once against its cited page by a second
set of AI agents, which corrected about three in ten. No person has reviewed any of it.

### Reviewing content

A person reviews one node at a time: open every point's source, confirm it says what the
point says, then mark the node reviewed. The site then shows it as checked by a person
instead of "AI-drafted, not yet reviewed".

```bash
pnpm --filter @yggdrasil/shared build                          # once, so the script can load the rules
node apps/api/content/review.mjs                               # how far review has got
node apps/api/content/review.mjs ai-race --by <your-handle>    # review the nodes still to do
node apps/api/content/review.mjs ai-race --by <your-handle> --node 3   # review one node again
node apps/api/content/review.mjs ai-race --unmark 3            # take a review off
```

A point that does not hold: answer `n`, fix the file, and review the node again. The
review is saved in the storyline's file with the reviewer's handle, the date and a
fingerprint of the node. Editing a reviewed node voids its review: the site goes back
to calling it AI-drafted, and `check.mjs` (and so CI) fails until someone reviews it
again or takes the review off. Commit the file to publish a review; with Firestore, run
`db:seed` afterwards.

## Layout

```
apps/api         NestJS 12 on Fastify. Data in memory or Firestore. Serves /v1/*
apps/api/content The AI-drafted storylines, their brief and their checks
apps/web         Next.js 16 (App Router, Cache Components) + three.js scene
apps/mobile      Expo (React Native) app for iOS and Android, drawing the same tree
packages/shared  The API contract: Zod schemas, types and content limits
packages/tree    The tree apart from any screen: layout, camera poses, and the threads and nodes as drawn
docs/            Architecture, scaling, deployment, open questions
firebase.json    Local emulator settings
firestore.rules  Closes Firestore to browsers; only the API reads and writes
```

`packages/shared` is the single source of truth for what the API returns. The API builds
its responses to those schemas and the web app parses every response against them, so a
contract change that one side misses fails loudly instead of rendering wrong data.

The browser reaches the API through the website's own origin: `/api/v1/...` is forwarded
by Next to the API, so there are no cross-origin requests.

## Configuration

The API reads `apps/api/.env` if it exists; the website reads `apps/web/.env.local`; the
mobile app reads `apps/mobile/.env`, and borrows the website's sign-in settings.

| Variable | Used by | Default | Meaning |
| --- | --- | --- | --- |
| `DATABASE` | api | `memory` | Where content and accounts are kept: `memory` or `firestore`. `firestore` is required when `NODE_ENV=production`, and needs `FIREBASE_PROJECT_ID` |
| `GOOGLE_APPLICATION_CREDENTIALS` | api | unset | Path to a service-account key file, for reaching Firestore from a machine that is not on Google's hosting. Read by Google's library, not by this code |
| `FIRESTORE_EMULATOR_HOST` | api | unset | Address of a local Firestore emulator, such as `127.0.0.1:8080`. Refused in production |
| `CONTENT_SET` | api | `drafts` | What is held in memory, and what `db:seed` writes to Firestore: `drafts` for the AI-drafted storylines, `demo` for the invented fixture the tests use |
| `PORT`, `HOST` | api | `4000`, `0.0.0.0` | Listen address |
| `WEB_ORIGINS` | api | empty | Comma-separated origins allowed to call the API directly from a browser. Empty allows any localhost port in development and none in production. The website itself needs no entry |
| `SITE_URL` | api | unset | Where the website is, such as `https://example.com`: for the links in an invitation, in a digest and in the email that tells moderators of a report |
| `SMTP_URL` | api | unset | The mail server that invitations, digests and the emails to moderators go out through, with its name and password: `smtps://name:password@smtp.example.com:465`. A secret. Special characters in the password must be percent-encoded. Needs `SITE_URL` and `MAIL_FROM`. Unset, no email is sent |
| `MAIL_FROM` | api | unset | Who that email comes from, such as `Yggdrasil <hello@example.com>`. Use an address your mail provider lets you send from |
| `MODERATORS` | api | empty | Who decides about reports: comma-separated Firebase user ids, from the **User UID** column under Authentication in the Firebase console ([Reports and moderators](#reports-and-moderators)) |
| `MODERATION_EMAIL` | api | unset | Where people write to object to a suspension or a takedown: shown to them beside the reason. Unset, they are not told where to object |
| `TRUSTED_PROXIES` | api | `loopback,linklocal,uniquelocal` | The machines whose word is taken for a visitor's address: load balancers and the website's own server, as addresses, networks or those three names for private networks. What these machines ask themselves is not limited by address ([Rate limits](#rate-limits)) |
| `RATE_LIMITS` | api | `on` | `off` lifts every limit, for tests and measurements. Refused in production |
| `ANTHROPIC_API_KEY` | api | unset | A key for the Claude API, which writes the recaps ([Catch me up](#catch-me-up)). A secret. Read by Anthropic's library, not by this code. Unset, and with no `RECAPS=on`, there are no recaps |
| `RECAPS` | api | `on` with a key, else `off` | `on` offers recaps on a machine signed in with `ant auth login`, which has no key to go by. `off` keeps a key that is there for something else from being used |
| `RECAP_MODEL` | api | `claude-opus-5-6` | The Claude model that writes recaps |
| `FIREBASE_PROJECT_ID` | api | unset | Firebase project whose sign-in tokens are accepted. Unset turns sign-in off |
| `FIREBASE_AUTH_EMULATOR_HOST` | api | unset | Address of the local Auth emulator. The API refuses to start with this set in production, because the emulator's tokens are unsigned |
| `API_URL` | web | `http://127.0.0.1:4000` | Where the web server reaches the API. Also read at build time, for the `/api` forwarding |
| `SITE_URL` | web | unset | Where people reach the website, such as `https://example.com`: for the address of the picture a chat shows beside a link ([Sharing a view](#sharing-a-view)). Also read at build time |
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `..._AUTH_DOMAIN`, `..._PROJECT_ID`, `..._APP_ID` | web | unset | The Firebase web app's public config. Unset turns sign-in off. Read at build time |
| `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL` | web | unset | Address of the local Auth emulator, such as `http://127.0.0.1:9099` |
| `EXPO_PUBLIC_API_URL` | mobile | unset | Where the API is hosted. Unset, the app asks the computer running `pnpm mobile`, on port 4000 |
| `EXPO_PUBLIC_SITE_URL` | mobile | unset | Where the website is, for the links the app's share button hands out. Unset, the app names the computer running `pnpm mobile`, on port 3000 |
| `EXPO_PUBLIC_FIREBASE_API_KEY`, `..._AUTH_DOMAIN`, `..._PROJECT_ID`, `..._APP_ID` | mobile | the website's values | The same Firebase config, for a build with no `apps/web/.env.local` beside it. With neither, sign-in is off |
| `EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL` | mobile | the website's value | Address of the local Auth emulator. Only the browser preview can reach it; on a phone it turns sign-in off |

## Database

The API keeps its data in one of two places, chosen with `DATABASE`:

- `memory`, the default. The storylines are loaded from `apps/api/content` on every
  start, and accounts are forgotten on every stop. Nothing to set up.
- `firestore`. Content and accounts live in the Firebase project's Firestore.

Either way the API holds the content in memory and answers every public read from
there. With Firestore it asks about once a minute whether anything changed, which costs
one document read, and then loads again only the storylines that did.

### Keep data in Firestore

Tested on 4 December 2026 against the local Firestore emulator: the storage tests
(`pnpm test:firestore`), the tree and account tests with the whole API on it, and the
site itself. The same day the storylines were written to a real project's Firestore
and the site was served from it. An account made by signing in was stored there and
was still there after the API restarted. **Renaming a handle has not been tried on the
real database.**

1. In the Firebase console, open Firestore Database and create a database. Choose
   **production mode**: it closes the database to browsers, and only the API reads and
   writes. The location you pick cannot be changed afterwards.
2. Under Project settings > Service accounts, generate a new private key. The file
   that downloads is a password to the whole Firebase project. Save it as
   `apps/api/service-account.json`, which git ignores, and do not paste its contents
   anywhere.
3. In `apps/api/.env`, set `FIREBASE_PROJECT_ID` to the project id and add:

   ```
   DATABASE=firestore
   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json
   ```

4. Write the storylines to Firestore:

   ```bash
   pnpm --filter @yggdrasil/api build
   pnpm --filter @yggdrasil/api db:seed
   ```

5. Start the site with `pnpm dev`. The API logs
   `Keeping data in Firestore in project "..."`.

Run `db:seed` again whenever the storyline files change. That includes the change that
gave every storyline a realm (5 December 2026): storylines stored before it have none,
show only on the Now tree, and make the API log a warning until they are stored again.

`db:seed` makes Firestore match the files. It writes storylines that are new or
different, leaves identical ones alone, and **removes any storyline that is not in the
files**. That is right while the files are the only way content is written. Once the
site itself can change content, it must stop being how content gets there.

On Google's own hosting (Cloud Run, Firebase App Hosting) step 2 is not needed: the
credentials are built in.

Without billing, Firestore allows 50,000 document reads and 20,000 writes a day. A
start of the API reads every storyline and node once (about 120 documents today), a signed-in
request reads one, and `db:seed` writes only what changed.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for what is and is not built.
