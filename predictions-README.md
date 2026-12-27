# ⚽ The Prediction League

A single-file web app (`predictions.html`) for running a Premier League score-prediction
league with your mates. No app to install — it runs in the browser from GitHub Pages.

## What it does

- **Weekly predictions** — every player predicts the score of each Premier League fixture
  in the gameweek. The whole week locks at its **first kick-off** and everyone's picks are
  revealed together (before that you only see *who* has predicted). Missed it? The admin can
  tap **🔓 Let someone in late** (Admin → Gameweek control): that player can predict any game
  that hasn't kicked off, and doesn't see anyone's picks until they've saved. (Admin →
  Settings can switch to locking **each game at its own kick-off** instead.)
- **🐒 The Monkey** — no pick by the lock? The Monkey picks for you: a random-but-fixed
  scoreline, marked 🐒 everywhere, that scores like any other pick. Nobody needs chasing.
  The Monkey also plays every week as a ghost in the table; finish below it and you earn
  the *Beaten by a Monkey* badge. (Admin → Settings switches it off.)
- **Scoring** — correct result = **6 pts**, exact scoreline = **10 pts** (both configurable
  in the Admin tab; changes never affect weeks already finalised).
- **Automatic fixtures & results** — a GitHub Action pulls fixtures and full-time scores
  from the free Fantasy Premier League API four times a day. No API key needed. Admins can
  also enter/override any result by hand.
- **Winner & runner-up each week** — the admin hits "Finalise" after the weekend and the
  week's winner and runner-up are declared (ties handled: tied players share the win).
- **History** — season and per-month leaderboards ranked by weekly wins, then total points.
  Tap anyone for their **player card**: form, trophy cabinet, badges, nemesis/bunny and a
  you-v-them boxing match. Tap your own name at the top for yours (and Sign out).
- **Monthly in/out** — players pay monthly (you collect the money yourself); toggle anyone
  **Out** and they're excluded from that gameweek *and every one after it* (sticky) until you
  toggle them back **In** — the weeks they missed stay recorded as out.
- **The pot** — a money ledger (no real payments): stake per player per week (default £5,
  configurable). The pot for the week shows on the Gameweek tab. On finalise the winner takes the whole pot (joint first splits it
  evenly; the runner-up gets glory only). The Leaderboard tab tracks each player's
  staked/won/net since the last pay-out; the admin hits "Settle up & reset" whenever they
  true up — weekly, monthly, or any period — and past pay-outs are kept as history.
- **Login codes, no passwords** — you create each player in the Admin tab; the system
  generates a unique login code (like `KX7M-29QF`). Send it to them on WhatsApp (there's a
  copy-ready invite button). They log in by picking their name and typing the code. Lost
  code? Reset it in one click.
- **Admins** — you're the admin; you can nominate (and demote) other admins any time.
- **Last Man Standing side pot** (optional, off by default) — switch it on in Admin and a
  *Last Man* tab appears. Each week every survivor picks one team to win; each team once
  per round; a draw, a defeat or no pick by the week's last kick-off and you're out. If everyone
  left goes out in the same week, nobody wins and the whole pot **rolls over** into the next
  round, which anyone can buy back into — the pot keeps growing until there's a genuine last
  man standing. Admin ticks who's in and who's paid, sets the buy-in (pot = rollover + buy-in ×
  players in), sees what each player has put into a rolling pot, and banks / rolls over /
  resets rounds. A Last Man pick can be switched until the week's first kick-off, then it's
  locked. Forgot? The 🐒 Monkey picks a random team you haven't used this round, locked like any
  pick (from GW16; before that you could still pick from games not yet kicked off). Past rounds are kept.
  Needs the `lmsPicks` rules block below.
- **Banter features** — all computed in the app, nothing to set up:
  - *Shame the stragglers*: from 24h before the first kick-off the Gameweek tab names everyone
    who hasn't finished their picks (or their Last Man pick, or can't cover the stake), with
    🤠 **Wanted poster** (a sepia poster of their heads to share), 📋 Copy nag and 💬 WhatsApp.
  - *Deadlines in your calendar*: 📅 adds every gameweek's first kick-off to your phone with
    reminders a day and two hours before — or subscribe to `data/deadlines.ics` (published by
    the fixtures bot) and it keeps itself up to date.
  - *Monday Recap*: the first time you open the app after a week is finalised, a tap-through
    story — crown drop for the winner, flush for the mug, the Monkey's week, the Last Man
    trapdoor, your week, the table and share buttons. ▶ Recap replays it.
  - *Costumes*: last week's winner wears a crown and the **mug of the week** (bottom)
    a red MUG stamp on every head of theirs until the next week is finalised —
    and the winner can **rename the mug** for the week (needs the `nicknames` rules block).
  - *💩 Shit pick*: tap a mate's pick once picks are showing (even before the game) to call it
    shit — counts on the pick, a splat on their head; tap again to take it back (up to
    full time). If the pick comes in, the 💩 lands back on whoever threw it (needs the `tomatoes`
    rules block).
  - *Season awards video*: 🏆 under the Leaderboard — champion, serial mug, sniper, banker, most
    deluded and where the Monkey would finish.
  - *Goal flashes*: when a goal lands mid-game, a toast says what it did — whose exact
    score just died, who's now on for one, who's taken the lead. Tap it for the match facts.
  - *Result card*: on a finalised week 📤 Share makes a
    1080×1350 image — winner's head, table, pot, superlatives and the roast — for the group.
    Phones open the share sheet; elsewhere you get the image to press-and-hold or download.
  - *Superlatives*: a weekly line-up on a finalised week (Sniper, Lone genius,
    Deluded, Duck, Photo finish, Daylight…).
  - *Badges*: season titles that move with the record holder (🎯 Sniper, 💰 The Banker,
    🤪 Serial Mug, 🤡 Deluded) and permanent achievements (🎩 Hat-trick, 👑 Back-to-back,
    🦆 Duck, 🐒 Beaten by a Monkey), shown beside names on the Leaderboard and on player cards.

Everything is free: GitHub Pages hosting, GitHub Actions, the FPL API, and Firebase's
free tier (which for ~15 players you won't get anywhere near the limits of).

---

## Setup (one-off, ~15 minutes)

### 1. Create the Firebase project (the database)

1. Go to <https://console.firebase.google.com> → **Add project** (any name, e.g.
   `prediction-league`). You can switch off Google Analytics.
2. In the project: **Build → Authentication → Get started → Email/Password → Enable → Save.**
   (The app uses hidden accounts behind the login codes — nobody ever types an email.)
3. **Build → Firestore Database → Create database → Start in test mode** (pick a European
   region, e.g. `europe-west2`). Test mode is temporary — step 4 below locks it down.
4. **Project settings (⚙) → General → Your apps → Web (</>)** → register an app (no
   hosting needed) and copy the `firebaseConfig` object it shows you.
5. Open `predictions.html`, find `FIREBASE_CONFIG` near the top of the `<script>`, and
   paste your config over the placeholder. Commit/push.

### 2. First run — found the league

1. Open the site: `https://<your-github-user>.github.io/<repo>/predictions.html`
2. Because no players exist yet, you'll see **"Found the league"**. Enter your name — the
   app creates your admin account and shows **your login code. Save it.**
3. Now lock the database down: Firebase Console → **Firestore → Rules**, replace the test
   rules with the rules below, and **Publish**. (Do this straight away — test mode leaves
   the database open, and it expires after 30 days anyway.)

<details>
<summary><b>Firestore security rules (copy–paste)</b></summary>

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function signedIn() { return request.auth != null; }
    function myPid() {
      return get(/databases/$(database)/documents/uids/$(request.auth.uid)).data.pid;
    }
    function isAdmin() {
      return signedIn()
        && exists(/databases/$(database)/documents/uids/$(request.auth.uid))
        && get(/databases/$(database)/documents/players/$(myPid())).data.admin == true;
    }

    // Player roster — names are readable pre-login so the sign-in list works.
    match /players/{pid} {
      allow read: if true;
      allow write: if isAdmin();
    }

    // Maps hidden auth accounts to players.
    match /uids/{uid} {
      allow read: if signedIn();
      allow write: if isAdmin();
    }

    // Login codes — admins only.
    match /codes/{pid} {
      allow read, write: if isAdmin();
    }

    // League settings (points values).
    match /config/{doc} {
      allow read: if signedIn();
      allow write: if isAdmin();
    }

    // Weekly in/out lists, manual results, finalised tables.
    match /gameweeks/{gw} {
      allow read: if signedIn();
      allow write: if isAdmin();
    }

    // Recorded pay-outs (money resets).
    match /settlements/{id} {
      allow read: if signedIn();
      allow write: if isAdmin();
    }
    // Player heads (cropped photos) — league members only, admins upload.
    match /avatars/{pid} {
      allow read: if signedIn();
      allow write: if isAdmin()
        && request.resource.data.img is string
        && request.resource.data.img.size() < 400000;
      allow delete: if isAdmin();
    }

    // Last Man Standing picks — anyone logged in can read; you can only write your own.
    match /lmsPicks/{docId} {
      allow read: if signedIn();
      allow create, update: if isAdmin() || (
        signedIn()
        && request.resource.data.pid is string
        && docId == (request.resource.data.round + '_gw' + string(request.resource.data.gw) + '_' + request.resource.data.pid)
        && get(/databases/$(database)/documents/players/$(request.resource.data.pid)).data.uid == request.auth.uid
      );
      allow delete: if isAdmin();
    }

    // Kitty "I've paid" notes — anyone logged in can read; you can only write your own.
    match /kittyClaims/{pid} {
      allow read: if signedIn();
      allow create, update, delete: if isAdmin() || (
        signedIn() && get(/databases/$(database)/documents/players/$(pid)).data.uid == request.auth.uid
      );
    }

    // Tomatoes — anyone logged in can read; you can only throw your own.
    match /tomatoes/{docId} {
      allow read: if signedIn();
      allow create, update: if isAdmin() || (
        signedIn()
        && request.resource.data.pid is string
        && docId == ('gw' + string(request.resource.data.gw) + '_' + request.resource.data.pid)
        && get(/databases/$(database)/documents/players/$(request.resource.data.pid)).data.uid == request.auth.uid
      );
      allow delete: if isAdmin();
    }

    // Nicknames — the week's winner renames the mug until the next week is finalised.
    match /nicknames/{docId} {
      allow read: if signedIn();
      allow create, update: if isAdmin() || (
        signedIn()
        && request.resource.data.by is string
        && docId == ('gw' + string(request.resource.data.gw))
        && get(/databases/$(database)/documents/players/$(request.resource.data.by)).data.uid == request.auth.uid
        && get(/databases/$(database)/documents/gameweeks/$(docId)).data.winnerPids.hasAny([request.resource.data.by])
      );
      allow delete: if isAdmin();
    }

    // Predictions — anyone logged in can read; you can only write your own.
    match /predictions/{docId} {
      allow read: if signedIn();
      allow create, update: if isAdmin() || (
        signedIn()
        && request.resource.data.pid is string
        && docId == ('gw' + string(request.resource.data.gw) + '_' + request.resource.data.pid)
        && get(/databases/$(database)/documents/players/$(request.resource.data.pid)).data.uid == request.auth.uid
      );
      allow delete: if isAdmin();
    }
  }
}
```
</details>

### 3. Fixtures feed

The workflow `.github/workflows/update-fixtures.yml` fetches Premier League fixtures and
results and commits them to `data/fixtures.json` on the `gh-pages` branch.

- It runs on a schedule (4× daily) **once the workflow file is on the default branch**
  (`gh-pages`), and you can run it any time from the repo's **Actions tab → Update
  fixtures → Run workflow**. Run it once now to replace the bundled sample data.
- If Actions are disabled for the repo, enable them under **Settings → Actions**.

### 4. Add your players

Admin tab → **Add a player** → enter their name → the app generates their login code.
Hit **📋 Copy** next to a player for a ready-made WhatsApp invite (link + code). Done.

---

## Running the league (your weekly routine)

1. **Before the weekend** — check everyone who's paid is **In** for the gameweek (Admin →
   Players). Toggle anyone not playing to **Out** — they stay out until you bring them back.
2. **Players predict** — any time up to each match's kickoff.
3. **After the weekend** — results arrive automatically from the feed (within a few hours
   of full time). Check the table on the **Gameweek** tab — once every result is in, admins
   get a **Finalise GW** button right there (or use Admin → Gameweek control) to declare
   the winner & runner-up. Only finalised weeks count in the Leaderboard.
4. **Money** — with the kitty on (below) there's nothing to do each week. Without it, sort
   the money out over WhatsApp as usual.

### The kitty (Admin → 💰 Kitty)

Everyone pays in up front (e.g. £20 = 4 weeks). The app keeps a balance per player:

- **Comes off:** the stake for every week they're playing, as soon as it kicks off (from the
  "Counts from GW" week on), and the Last Man buy-in for every round they're ticked into.
- **Goes on:** weekly winnings (when you finalise the week) and Last Man winnings — they stay
  in the kitty. "You should be holding" adds the pot of a week that's under way.
- **You record:** top-ups (**+£20**, or confirm a player's "✅ I've paid"), cash-outs
  (**Paid out**) and corrections (**Set…** — use it once at the start to enter what everyone
  has left).
- Players see their balance at the top of the app and tap it to pay (your Starling Settle Up
  link and/or bank details with a ready-made reference). Anyone who can't cover next week is
  on the nag; anyone below £0 keeps playing but gets an **IOU** stamp on their head.
- "You should be holding" = everyone's balances + any Last Man pot still in play — check it
  against your account.
- Needs the `kittyClaims` rules block above for the "I've paid" button.

**Postponed match or feed hiccup?** Admin → Results manual entry — a hand-entered score
always beats the feed, and you can finalise a week even with a game outstanding (or wait).
**Got something wrong?** Un-finalise the week, fix it, finalise again.

## Notes & honest limitations

- Player **names** are visible to anyone who has the page URL (they're needed for the
  login list). Predictions, tables and codes need a valid login. Don't post the URL
  publicly and it's a non-issue for a friends league.
- The per-game lock (each game's kick-off) is enforced in the app (the page disables and
  ignores late edits). A determined cheat with dev-tools knowledge could try a late write;
  everyone's pick for a game is visible from its kick-off, so late changes are easy to spot. For a mates' league this is plenty; true server-side lock enforcement would
  need a paid backend.
- The FPL feed marks scores final within a couple of hours of the final whistle. The
  "sample fixtures" banner disappears once the workflow has run for real.
- Firebase free tier limits (50k reads/20k writes a day) are far beyond what 15 players
  can generate.

## Near-real-time live scores (optional, free — Cloudflare Worker)

Out of the box, live scores flow through GitHub (fetch → commit → page poll),
which adds up to a minute on top of FPL's own delay. A tiny Cloudflare Worker
lets everyone's phones poll FPL almost directly, cutting the app's added lag
to ~10-20 seconds:

1. Create a free account at https://dash.cloudflare.com (no card needed).
2. Workers & Pages → Create → Create Worker → name it (e.g. `lefuck-live`) → Deploy.
3. Edit the code, replace everything with:

   ```js
   // LEFUCK hybrid live-score worker: FPL is the source of truth, ESPN's
   // public scoreboard accelerates it (ESPN registers goals faster). Scores
   // only ever come forward — if ESPN is unavailable you get pure FPL.
   const HDRS = {
     "Content-Type": "application/json",
     "Access-Control-Allow-Origin": "*",
     "Cache-Control": "public, max-age=10",
   };
   const SYN = { spurs: "tottenham", man: "manchester", utd: "united", "nott'm": "nottingham", wolves: "wolverhampton" };
   const toks = n => (n || "").toLowerCase().replace(/[^a-z' ]+/g, " ").split(/\s+/)
     .filter(w => w && !["fc", "afc", "the", "club"].includes(w)).map(w => SYN[w] || w);
   function subsetMatch(a, b){
     const A = new Set(toks(a)), B = new Set(toks(b));
     const [s, l] = A.size <= B.size ? [A, B] : [B, A];
     if (!s.size) return false;
     for (const t of s) if (!l.has(t)) return false;
     return true;
   }
   export default {
     async fetch(){
       const ua = { "User-Agent": "prediction-league-live" };
       const [fixR, bootR, espnR] = await Promise.allSettled([
         fetch("https://fantasy.premierleague.com/api/fixtures/", { headers: ua, cf: { cacheTtl: 10, cacheEverything: true } }),
         fetch("https://fantasy.premierleague.com/api/bootstrap-static/", { headers: ua, cf: { cacheTtl: 3600, cacheEverything: true } }),
         fetch("https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard", { headers: ua, cf: { cacheTtl: 10, cacheEverything: true } }),
       ]);
       if (fixR.status !== "fulfilled" || !fixR.value.ok)
         return new Response("[]", { status: 502, headers: HDRS });
       const fixtures = await fixR.value.json();
       try {
         if (bootR.status === "fulfilled" && bootR.value.ok && espnR.status === "fulfilled" && espnR.value.ok){
           const boot = await bootR.value.json();
           const espn = await espnR.value.json();
           const teamName = {};
           for (const t of (boot.teams || [])) teamName[t.id] = t.name;
           const events = (espn.events || []).map(e => {
             const comp = (e.competitions || [])[0] || {};
             const home = (comp.competitors || []).find(c => c.homeAway === "home");
             const away = (comp.competitors || []).find(c => c.homeAway === "away");
             if (!home || !away) return null;
             return {
               h: home.team?.displayName || home.team?.name,
               a: away.team?.displayName || away.team?.name,
               hs: parseInt(home.score, 10), as: parseInt(away.score, 10),
               state: comp.status?.type?.state || e.status?.type?.state, // pre | in | post
             };
           }).filter(Boolean);
           for (const f of fixtures){
             if (f.finished || f.finished_provisional) continue;
             const hn = teamName[f.team_h], an = teamName[f.team_a];
             if (!hn || !an) continue;
             const matches = events.filter(e => subsetMatch(e.h, hn) && subsetMatch(e.a, an));
             const ev = matches.length === 1 ? matches[0] : null;
             if (!ev || ev.state === "pre" || isNaN(ev.hs) || isNaN(ev.as)) continue;
             const fplStarted = f.team_h_score !== null && f.team_h_score !== undefined;
             const ahead = !fplStarted || (ev.hs + ev.as) > (f.team_h_score + f.team_a_score);
             if (ahead){ f.team_h_score = ev.hs; f.team_a_score = ev.as; }
           }
         }
       } catch (e) { /* any ESPN hiccup -> serve pure FPL */ }
       return new Response(JSON.stringify(fixtures), { headers: HDRS });
     },
   };
   ```

4. Deploy, copy the worker URL (like `https://lefuck-live.<you>.workers.dev`).
5. In the app: Admin → League settings → paste it into **Live score proxy URL** → Save.

That's it — while games are live, the app polls the worker every 12 seconds
(the worker's 10-second edge cache means Cloudflare, not FPL, absorbs everyone's
polling). If the worker is ever down the app quietly falls back to the GitHub
feed. Free-tier limits (100k requests/day) are ~10× more than a 15-player
league can use.

## Player heads (optional)

Admin → Players → **📷 Photo** on any player card. Upload a cut-out of just the
head: a transparent PNG is best (on iPhone, long-press the person in Photos →
Copy/Share gives you one), and a plain white background is also stripped
automatically. Heads appear on the winner / loser / still-in cards, above names
in the predictions grid, and beside names in the tables. They're stored in
Firestore behind the login (never in this public repo), so add the `avatars`
block from the rules above before uploading.

## Tests

`tests/logic.test.js` (scoring, money, eliminations, live maths — plain Node) and
`tests/browser.test.js` (the app end-to-end in headless Chromium via Playwright,
against the frozen sample feed in `tests/fixtures-sample.json`):

    node tests/logic.test.js
    NODE_PATH=$(npm root -g) node tests/browser.test.js   # needs playwright

Screenshots land in `tests/shots/` (git-ignored).
