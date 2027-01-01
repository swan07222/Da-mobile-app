# Model3D mobile app

Android (and iPhone) app for the Model3D platform, "like DingTalk". It has its own screens and talks to the platform's API.
What they show comes from the site as data: every site page answers JSON (`{page, title, props}`) to a request with
`X-M3D-Page: 1` and the app's Bearer token. A page the app has no screen for opens inside the app as the site's own page
(**Pages of the site**, below).

- **Before anything else** the app says which information it uses, what for and who gets it, and asks for consent
  (`src/services/privacy.ts`, `src/ui/screens/account/Privacy.tsx`). Until then it contacts nobody. Error reports are a separate
  choice there. The same page stands under Me → Settings. The text describes what the code does today: change them together, and raise
  `NOTICE` when people must agree again. It was not written by a lawyer: have one check it, and the company named for JPush,
  before a release.

- **Sign in and join in the app**: account name + password (`/api/v1/auth/login`, whose `email` field carries the account
  name), two-step codes; joining (`/api/v1/auth/join`: account name, display name, password, note) signs in at once. A new
  account has no team: the home screen says so and leads to Teams, where one is searched and asked to join (`src/ui/screens/home/NoTeam.tsx`). An account
  that still waits for an admin gets a waiting screen that asks `/api/v1/auth/me` again (every 30 s and when reopened);
  password setup opens when the server requires it. Tokens in the phone's secure storage; the access token is renewed before
  it runs out.
- **Chat**: conversations and project channels, text, photos (taken with the camera or up to nine picked at once, shown before
  they are sent) and files (opened or saved through the share sheet), links, shots shared from the website, a full-screen photo
  viewer with zoom, unread counts, live updates while open. A message the connection lost, or one of too many in a minute, is sent again by itself within a day;
  one the site refused waits for a tap (`src/services/chat/resend.ts`). Lists show small copies of photos (`?thumb=1`), never of a GIF, which would
  stand still. The icons and GIFs of the picker come from the site while the app runs (`/static/chat-art/pack.json`,
  `src/services/chat/art.ts`); `assets/emoji.json` holds the few shown until that list is there. One icon or a GIF sent alone is shown
  large, without a bubble. Android shows the site's moving icons (animated WebP; `plugins/android-packaging.js` sets
  `expo.webp.animated=true`), an iPhone those the site also has as a GIF. Credit: Noto Emoji Animation, © Google LLC, CC BY 4.0
  (https://googlefonts.github.io/noto-emoji-animation), made smaller. Long-press a message: reply (a quote of the
  message answered; a tap on it shows that message), react (8 emoji, the same chips as on the website and the desktop app),
  copy, forward (to up to 10 chats, or people one has no chat with yet), edit, recall (it leaves a line) and delete (it leaves nothing, for everyone, at any time: in a
  chat of two any message, in a group one's own and for its owner everybody's; `src/services/chat/deleted.ts`). With the message field empty, hold the microphone to record and release to send.
  Slide up and release to cancel. Recordings shorter than 0.8 seconds are discarded. The limit is five minutes.
  Leaving the chat or switching apps cancels recording. Groups: make one from
  **New group** above the chats; the group button in the chat's title: rename, add people, the owner takes people out, leave.
  The field above the chats finds chats, teams and people (`GET /chat/api/people`, and an exact account name), also those one has no
  chat with yet. In a chat of two the menu in the title invites the other one to a team one manages.
  Messages are kept encrypted on the server (AES-256-GCM, `MODEL3D_CHAT_KEY`) and travel over HTTPS.
- **Translation**: long-press a message → Translate (`/chat/api/c/:id/messages/:seq/translate`).
- **Announcements** (under Me): search, read, confirm, open their files. What a phone notification is about opens in the app's own
  screen or as a page of the site; one that names no page opens the chats.
- **Tasks** (whoever has a work group's workbench or works in a project of general tasks): the workbench tabs (To do, Needs fix, In
  review, Approved…) from `/<org>/work…`; a shot shows its clocks, review reasons, notes and marked frames; take it (alone, or
  with its download), download its task ZIP to the phone (then open or share it), upload the finished result ZIP (resumable, in
  pieces, as the website: `src/services/tasks/upload.ts`), watch the clip and the comparison, appeal, give it up (the question
  says what that costs), ask about it (opens the chat with who can answer, with the shot attached).
- **Offline work** (offline taskers): the shots of the group and how they stand, in the Tasks tab (`src/services/tasks/offline.ts`).
  Taking, downloading and handing in many ZIPs at once is the site's page, which opens in the app.
- **General tasks** (projects whose work is not a white-model shot: `src/services/tasks/general.ts`, `src/ui/screens/work/`): the
  task list with what is free and what is one's own, terms and rules, claiming, handing in text, a link and files, the talk about
  the task, and the next task.
- **Project guide**: under Me for every project, and opened from a download that the site refuses until the guide was read.
- **Pay and plan** (people who are paid; taskers): the account's payouts, and the plan of this week and the next, which is changed there
  too (`src/services/plan.ts`), under Me.
- **Language**: Chinese or English as the phone, or the one chosen under Me → Settings; the app starts again in it.
- **Clients**: their projects with every package; a package's shots with their videos, remarks at a time, asking for changes or
  signing it off; accepting general tasks. Someone with view-only access sees the same without the buttons.
- **Pages of the site** (assigning, review, accounts, tutorials…): Me lists what the account's website menu has beyond the app's own
  screens. They open in a web view, signed in through a one-time address (`POST /api/v1/auth/web-ticket`), without the site's bar
  and menu (`src/ui/screens/site/SitePage.tsx`). Links to anywhere else open in the phone's browser.
- **Briefs** (team leads and admins): read briefs and their attachments,
  leave feedback, upload the team's sample (in pieces with a percentage; one request to a site without that route). An unsent
  comment or note stays as a draft. Publishing briefs stays on the website (admins only).
- **Teams** (`src/services/features/teams.ts`, `src/ui/screens/teams/`): one's own teams, search and ask to join, invitations; a
  leader or co-admin answers requests and invites people; an admin sees every team and makes a member a co-admin (the site may ask
  for the admin's password again). Trials, first steps and the Projects page (posts, answers, attachments) stand under Me.
- **Android updates** use the public `/api/v1/app/release` endpoint. Checks run on launch, on return to the app, when opening Me and every four hours while active. Android JobScheduler schedules background checks every four hours with a network constraint. Android may delay jobs during sleep, battery restrictions or after a force-stop.
  - Choose **Enable** at first launch or turn on **Me → Settings → Automatic updates**. On Android 8+, allow installs from Model3D in the system settings. Turning the switch off keeps checks and manual downloads available.
  - When enabled, the app downloads eligible updates on networks without a data charge (Wi-Fi). The verified APK is kept until it is installed or replaced, and the open app offers to install it. Installation in the background waits for the app to be in the background and for active transfers to finish. Android 12+ can allow self-updates without further interaction. If Android asks for confirmation, tap the update notification. If notifications are blocked, install it from the app's own prompt or **Me → Settings → Check for updates**.
  - Only the built-in HTTPS origin can serve automatic updates. The worker follows server rollout eligibility and verifies the size, SHA-256, package ID, version, increasing versionCode and installed signing certificates before committing a PackageInstaller session.
  - **Me → Settings → Check for updates** can also offer a public staged APK for manual download. A required update blocks normal use until installed. iOS uses the App Store or TestFlight.
- **Phone notifications**: the install registers with the platform; notifications go through JPush (Google's service does
  not reach phones in mainland China). In builds with a JPush AppKey (below) a card above the chats offers them; the app does
  not ask right after sign-in. JPush's SDK is not touched before the person turns notifications on, and its optional collection
  (location, Wi-Fi, SIM and the like) is switched off before it starts (`src/services/device.ts`). "Not now", refusing the phone's
  own question or the switch under Me → Settings keeps them off for that account.
- **Holiday banners** appear on sign-in and Home for 21 observances. Bundled illustrations and dates work offline. Banners refresh at Beijing midnight and when the app resumes. The lunar and solar term calendar covers 2025–2050.
- Tabs follow what the site says the account may open (`shared.places` with every page, read in `src/services/places.ts`): Chats,
  Tasks, Briefs, Projects (clients), Me. An older site is read by its menu. What could not be read stays as it was
  (`src/services/reader.ts` asks again), so a failed request takes no tab away.
- **Roles** (under Me; whoever has two or more): one button shows the role in use and opens the list of all, with what waits in
  each. The tabs and the pages under Me are that role's, at once, until another is chosen. The site says what each role
  view holds (`GET /api/v1/views?view=`, its menu with each group's `projects[]`); the app derives none of it
  (`src/services/views.ts`).

Android uses internet access, vibration and legacy storage permissions for older file pickers. User-started transfers use a data sync foreground service and a wake lock. On Android 13 and later the app requests notification permission for progress and recovery alerts when the first large transfer starts.
Biometrics and the Play install referrer are removed (`blockedPermissions` in app.json); the camera is asked for only when a photo is taken in a chat, the microphone only when a voice message is recorded.

Server side: `website/docs/specs/apps/spec.md` (branch `apps-backend`).

## Phones it runs on

| Phone | Works? | Notes |
| --- | --- | --- |
| Android 7.0 and later (Samsung, Xiaomi, OPPO, vivo…) | yes, APK | Installed from the browser; updates in the app. |
| Huawei / Honor with EMUI or HarmonyOS 2–4 | yes, APK | "Pure mode" (纯净模式) blocks APKs from the browser: the update screen says how to allow it (Settings > System & updates > Pure mode). |
| Huawei with HarmonyOS NEXT (5.x and later) | **no** | It runs no Android apps at all. It needs its own HarmonyOS (ArkTS) app, or people use the website. |
| iPhone / iPad (iOS 15.1 and later) | code ready, not built | Needs a Mac with Xcode and an Apple Developer account to build and sign (TestFlight / App Store). No in-app updates: the App Store updates it. |

What is done for each of them (in the code, so later builds keep it):
- Keyboard: Android draws edge to edge, so the screen no longer shrinks for the keyboard; the chat composer, the task notes
  and the brief feedback sit in `KeyboardScreen` (`src/ui/components/KeyboardScreen.tsx`), which lifts them above the keyboard on both systems. The
  composer and long pages keep clear of the iPhone home bar and the Android gesture bar.
- Menus: Android dialogs show at most three buttons (a fourth is dropped silently), so message, attach and task menus use
  `menu()` (`src/ui/components/Menu.tsx`): the iOS action sheet on iPhone, a bottom sheet on Android. Long-press a message → Copy,
  Translate, Edit, Recall.
- Photos: iPhone HEIC photos are sent as JPEG. Sample uploads accept any file and check it is a video or ZIP (Huawei and
  Xiaomi file pickers grey out ZIPs when asked for them by type).
- Secure connection: the live site's certificate goes back to "ISRG Root X1", which Android 7.0–7.1 phones do not have;
  `plugins/trust-isrg-root.js` puts it in the APK (`assets/certs/isrg-root-x1.pem`, Android's network security config).
  Android release builds require HTTPS. Only debug builds allow local HTTP for Metro and emulator tests.
- Signing out records a non-secret SQLite marker before deleting credentials. A restart retries interrupted deletion
  and skips automatic sign-in until an explicit login succeeds. Without a connection the refresh token stays in the secure
  storage under another name until the server has ended that session (`endSessions`); nothing signs in with it. Signing out also clears Android JPush alerts and temporary
  uploads. Unsent chat messages, their files and drafts stay in the account's private
  documents until sent, discarded or an explicit sign-out (`src/services/chat/outbox.ts`). They are not separately encrypted.
  The chat list marks them. Before signing out the app names the uploads, messages and drafts that would be lost.
- Without a connection the app opens with the account signed in last and shows what it kept: the menu, the chat list, the newest
  messages of chats opened before and the first page of the work tabs (`src/services/cache.ts`). These copies are encrypted with a key in
  the phone's secure storage; the key is deleted whenever the sign-in ends. The site confirms the account as soon as it answers.
- The company logo, launcher, splash and content follow the device appearance (`light` and `night` in `src/ui/theme.ts`). After a
  change the app starts again in the new palette, but only while its tabs or Settings are in front and no file is on its way
  (`src/ui/app/useAppearance.ts`), so nothing half written is lost. `plugins/light-only.js` prevents Android's automatic color inversion on top of that. Rebuild the logo assets with `node scripts/brand.cjs`
  after changing the artwork, then regenerate the native projects with Expo prebuild.
- The Back key on Android goes back to Chats from another tab before it leaves the app.
- A server error (5xx) or no network no longer signs people out; "mute notifications" is kept across starts.
- iPhone: the Info.plist says why photos are read, that the app uses only standard encryption (no export papers), and
  that on iPad it runs full screen. Bundle id `cn.model3d.mobile`.

## Develop

Use Node 24 and npm, as in CI. Android development requires JDK 17, the Android SDK and a device or emulator. iOS native builds require macOS and Xcode. Use a development build because Expo Go lacks the native modules.

```sh
npm ci
npm audit
npm run lint
npm run format:check
npm run typecheck
npm test
npm run android
```

The npm overrides pin patched versions of `minimatch` for Expo fingerprinting, `css-select` for SVG styles, and `plist` for the iOS project files Expo writes. Review them when upgrading `@expo/fingerprint`, `react-native-svg` or `simple-plist`. Remove each override when the parent accepts a patched release, then verify a clean install, audit, tests and both exports.

Use `npm start` to restart Metro for an installed development build. Run `npm run ios` on macOS. For a production bundle check, run `npx expo export --platform all --max-workers 2 --output-dir .expo/export-check`. Keep the output separate from signed APKs in `dist/`.

### Configuration

The default build uses `expo.extra.siteUrl` in `app.json`. Set it to an empty string for user-entered addresses. Newly saved refresh tokens are bound to the site in SecureStore. Legacy tokens get a site marker after the first successful renewal.

No environment file is required for a non-push build. See [the example](.env.example) for optional settings.

| Variable | Where to set it | Purpose |
| --- | --- | --- |
| `MODEL3D_JPUSH_APP_KEY` | .env.local or build environment | Enable native push before prebuild. Leave empty to omit the SDK. |
| `MODEL3D_JPUSH_PRODUCTION` | Expo environment | Set to 0 for the APNs sandbox. Defaults to production. |
| `MODEL3D_ANDROID_SIGNING` | Gradle environment | Absolute path to private signing properties outside the project. |
| `MODEL3D_CMAKE_DIR` | Gradle environment | Short, build-specific CMake staging path on Windows. |

### Architecture and conventions

```text
index.ts                 Expo entry point
App.tsx                  Startup and which screen shows: sign-in, waiting, required update or the app
src/
  services/              Logic and data: no React components, never imports from ui/
    chat/                Messages, unsent messages and drafts, catch-up and merging, chat list and contact grouping, hold to record
    tasks/               Workbench requests, list filtering, wording, deadlines, general tasks, resumable upload and transfer
                         journal, a shot's transfers as jobs, tidying of kept ZIPs
    platform/            iOS action sheet and Android notification permission
    api/                 Session, HTTP requests, sign-in steps; import it as services/api (index.ts)
    online.ts, form.ts   Connectivity, bounded read reuse and form encoding
    live.ts, badges.ts   WebSocket lifecycle and foreground unread counts
    places.ts, views.ts, reader.ts, briefs.ts, client.ts
                         What the account may open, whole and by role, the tabs of the home screen, the briefs and a client's
                         packages, read as data
    notify.ts            Which screen an address of the site opens (alerts, links in chats)
    privacy.ts, device.ts
                         What was agreed to on this phone, and phone notifications
    jobs.ts, fetchFile.ts
                         Files on their way, whichever screen is open
    database.ts          SQLite preferences and transfer journal
    files.ts, background.ts
                         Private files and the Android transfer service
    cache.ts, drafts.ts, unsaved.ts
                         Encrypted copies for offline use, typed words, and what a sign-out would lose
    failure.ts, fileErrors.ts
                         What went wrong with a request or a file, in words
    diagnostics.ts       Fixed categories of errors and crashes sent to the platform
    features/            Teams, trials, projects, first steps and people as data; import it as services/features (index.ts)
    i18n/                Translations (zh.ts, en.ts) and the language in use; import it as services/i18n (index.ts)
    site-words.ts, format.ts
                         The website's words used here; date, size and money formatting
    listeners.ts         The one list of listeners the services above use to say that something changed
  ui/                    Screens and components: import services, never the other way round
    app/                 Session, places and update hooks used by App.tsx, and the navigator
    components/          Shared controls, one per file; import them from components/index.ts
    hooks/               Page data (usePageData.ts, under useRemote.ts and useSitePage.ts), focus refresh, clock, keyboard and mounted state
    screens/             One folder per feature: account, briefs, chat, client, home, projects, start (first steps), tasks (shots),
                         teams, trials, work (general tasks), site (guide, video and pages of the site)
                         A screen puts its parts together; its state is in the use*.ts hooks beside it
    theme.ts             Colours, sizes and fonts
    festivals.ts, festivalDates.json
                         Holiday banner data, copied from the website
assets/                  Branding, fonts and public root certificate
plugins/                 Expo native configuration and Android transfer service
scripts/                 Build checks, translation generation and alert rules
tests/                   Node tests, one file per topic; shared fakes in helpers/, local fixtures and synthetic benchmark
.github/workflows/       Continuous integration
```

- Keep domain operations in TypeScript services. Pass typed results to screens. Use `api` for authenticated JSON, `page` for site pages and `postForm` for website forms. Check session identity across asynchronous work that touches local files or preferences.
- Keep two-space indentation, single quotes and explicit types at API boundaries. Biome lints the hand-written JS and TS and checks its format; `biome.json` lists the files. Run `npx biome format --write <file>` after editing one.
- Edit mobile translations in `src/services/i18n/zh.ts` and `en.ts`. Regenerate `src/services/site-words.ts` with `node scripts/site-words.mjs` when the sibling website's dictionaries change or a screen starts to use another of its words; `tests/words.test.cjs` fails when one is missing or no longer used. A name built at run time counts for every word it can become (`w(\`work.terms.rounds${n}\`)`). Change generated native code through `plugins/` and prebuild in a fresh directory.
- Run `npm run benchmark` to time grouping and suggestions for 5,000 synthetic contacts and 1,000 pins. It also measures client overhead for 1,100 uncached reads across 50 simulated sessions without network traffic. It reports Node medians after warm-up. See **Checking a release** for the separate database and device tests.

## Mobile appearance

- The native splash uses `assets/logo.png` on white. Keep its size and colour in `app.json` aligned with `Launch` in `src/ui/components/Feedback.tsx`. Regenerate the native project for changes to the splash configuration.
- The sign-in comparison uses the website’s two `soundstage-*.webp` files from `frontend/public/img/home3d`. Both frames have the same crop. The display face is the site's Archivo at width 70 and weight 800. These assets are bundled so launch and sign-in work without a connection to an asset host.
- For visual checks, use a separate debug application ID and the synthetic server in `tests/ui-site.cjs`. Check Chinese and English, short screens, keyboard focus, and the system's reduced-motion setting. The comparison should still respond to touch with animations disabled.

## What a version needs from the website

Version 1.0.14 (build 21) brings the icons and GIFs, one search for everybody and the lists of each role. It reads the icons from the
site's `/static/chat-art`: without them the picker has only a small list of its own.

Version 1.0.13 (build 20) brings the role switcher, the co-admin switch and the black and grey theme. Deploy the website
first: a site without `GET /api/v1/views` shows no role switcher.

Everything since version 1.0.9 (build 16) needs the website changes made with them (`shared.places`, the guide in
`can-download.json`, `path` in bell notices, the web ticket's language, `html.in-phone-app`): deploy the website first. Against an
older site the app reads its menu instead, a refused download does not open the guide, and pages of the site show their own bar.
Raise `version` and `androidVersionCode` before a release.

## Android releases

`package.json` holds the version of the current source. Version 1.0.8 (build 15), released 2026-12-22 to 100% of installs, shows the unread count on the app icon. Version 1.0.5 (build 12) was published without push and withdrawn within minutes; never reuse that version. Version 1.0.3 (build 10) introduced automatic updates. Earlier releases need manual installation. Version 1.0.1 build 8 was released to a 10% cohort. Older servers omit the build number, so increase the public version for every rollout on those servers. Build 7 is the previous non-push beta. Signed builds 1–4 of 1.0.1 omit the build parameter. The new release endpoint treats these as build 4. Build 5 and later report the native versionCode. Always increase it and give each APK a unique filename.

- Deploy the website backend changes first. Small photo copies, resumable brief samples and the `js` and `native` error kinds need them; against an older site the app shows full photos and sends a sample in one request. Chat advertises `boundedReads` and accepts `readThroughSeq`. The app withholds receipts on older servers. The small `/{org}/work/api/v1/deadlines` endpoint falls back to the workbench on HTTP 404.
- The server owns accounts, permissions, tasks and chat. Startup verifies the current account online, and shows only kept copies until it could. TanStack Query reuses contacts and quick replies for up to 60 seconds within a session. Other concurrent reads share an in-flight promise that is removed on success or failure. Writes and connection changes invalidate those reads. Chat messages are the only thing sent again automatically, with the id that keeps them from being saved twice. The app never queues business actions for automatic replay.
- The visible chat list supplies its own badge total. Typing signals do not refresh lists or badges. Covered lists pause live refreshes and recheck when the user returns.
- SQLite stores pinned conversation IDs, the diagnostic preference and transfer metadata per site and account. The first use imports legacy pins and pending ZIP records. ZIP contents stay in private files. SQLite is not separately encrypted. Refresh credentials remain in SecureStore.
- Error reporting is on until the person turns it off under Me. A render failure, another error in the app's code, and on Android 11+ a crash or freeze found at the next start each send a fixed category to the platform's authenticated app error endpoint. The server records the account and app version. A separate switch covers transfer error types. Neither includes exception text, filenames or stack traces. The server stores the Android build with the version. Its local /metrics endpoint counts accepted reports by category only. The optional Prometheus rule in `scripts/mobile-alerts.yml` starts at five reports of one kind in ten minutes. Adjust this sample threshold to the installation's traffic before enabling alerts.
- File uploads use the React Native XHR transport through `whatwg-fetch` so local URI parts stream from the device. The default Expo 58 fetch serializer rejects these parts before sending a request. Other requests still use Expo fetch.
- Chat retrieves missed messages in batches and acknowledges up to the highest visible message when the conversation is active. Downloads verify exact size and SHA-256 when supplied.

- What is being sent or fetched goes on when its screen is left (`src/services/jobs.ts`): a bar over the tabs shows it, a tap on it returns to the shot, brief or task, and what is over stays there until it was seen. Signing out ends it.
- Me shows task ZIPs whose transfer was cut off. An upload goes on from there at once; a submission is checked; for a download its shot opens.
- Downloaded task ZIPs stay on the phone while their shot needs them. They go once the shot is approved or left the group, or after a month (`src/services/tasks/zips.ts`). Me shows the room they take and can remove them.
- The app keeps one staged result per task in private documents. It requires free space for a copy of the selected ZIP. Submitting a different ZIP replaces the staged copy. Remove clears only the record and staged copy. It does not release a claim, cancel a submitted result or delete the original file.
- Submission stays manual. When the server might already have accepted a ZIP the app checks its status before offering to resume. Uploads continue from the server's confirmed offset when available. An interrupted download goes on from the bytes already there when the site proves that the file is still the same one, else it starts again (`src/services/tasks/download.ts`).
- While the app is open, Home shows the nearest workgroup deadline within 30 minutes, including fixes, full pay and claim release. Tap it to open that workgroup. These are in-app reminders. Background push requires JPush.

## Android background behavior

- Start a task file transfer while the app is visible. After it starts, switching apps or locking the phone keeps the transfer running subject to Android limits. Allow notifications to see progress and the Stop action. The app waits for you to return before checking a submitted result.
- Several transfers can run at a time; one notice stands for all of them and shows the one that began first. Leaving the task screen does not interrupt them. Signing out, removing the app from Recents or hitting the two-hour service limit does. Check the cut-off ZIPs under Me. Recovery requires a connection and user action. Attachments of up to 20 MB (chats, briefs, tasks) are fetched without a notice.
- WorkManager schedules a network-dependent reminder for the latest recoverable transfer after at least two minutes. It checks an opaque ticket and retries while that transfer is active. Android can delay the reminder. Successful completion, explicit cancellation, viewing pending transfers and signing out clear it. The worker never uploads files.
- The server checks deadlines and groups alerts by workgroup and deadline type. Remote alerts require a configured server, a push-enabled build and notifications left on. Local transfer notifications work independently of JPush.
- iOS has no equivalent native transfer service in this build. Keep the app visible during transfers on iOS.

## Session and transfer behavior

- Downloads are separated by platform, account and resource. Previously downloaded files in the old directories are left untouched and are no longer opened by the app.
- Opening a saved task ZIP requires an online permission check. Chat files and voice messages are fetched again when opened. A failed download leaves the last successful copy in place.
- Stop cancels the current upload request and prevents submission before finalization. Once the server accepts the finish request, closing the screen cannot withdraw the submission.
- A required Android update remains blocking across offline restarts of that build. Recheck after reconnecting to get the download link.

## Build the APK and publish it

1. The signing key exists (made 2026-12-18): `E:\Developing\Model3D\private\mobile-signing\` holds `model3d-release.keystore`
   and `signing.properties` (its passwords). Never put either in git, SVN, Da-site or a deploy, and keep a backup: losing them
   means every user must uninstall the app to update it. Certificate SHA-256
   `B6:45:99:F5:07:06:DC:8F:49:D4:49:62:08:69:8A:1C:E5:88:38:C7:2A:5B:22:09:6F:59:9A:0B:D3:D1:D4:11`.
   `plugins/release-signing.js` signs release builds with it (another place: `MODEL3D_ANDROID_SIGNING`); without it a release
   build stops with an error rather than using Android's shared test key.
2. The platform address the app opens with: `expo.extra.siteUrl` in app.json (now `https://ybtianke.com`; sign-in then asks for
   no address). Left empty, people type the address at sign-in.
3. On Windows, build from a short folder (paths over 260 characters break the native build): copy the project to e.g.
   `E:\m3a` (without `.git` and any `android/build`, `.cxx` folders) and build there (afterwards copy only the changed
   sources: `App.tsx`, `app.json`, `app.config.js`, `react-native.config.js`, `package*.json`, `src/`, `assets/`, `plugins/`; keep its `android/`, and when permissions in
   app.json change, mirror them in `android/app/src/main/AndroidManifest.xml` or prebuild again); `plugins/short-native-build-path.js`
   stages the native part in `C:\b` by default. Set `MODEL3D_CMAKE_DIR` to a short, separate directory such as `E:/b` for an isolated build. Needs `JAVA_HOME` = JDK 17 (here `C:\Users\Administrator\.jdks\jdk-17.0.21.1+2`)
   and `android/local.properties` with `sdk.dir`. The signing plugin looks for `../private/mobile-signing/signing.properties`
   beside the project, so a short copy such as `E:\m3a` needs `MODEL3D_ANDROID_SIGNING=E:/Developing/Model3D/private/mobile-signing/signing.properties`.
   `npx expo prebuild -p android` (the signing plugin wires the key in), then
   `cd android && ./gradlew assembleRelease` → `android/app/build/outputs/apk/release/app-release.apk`.
4. The version and the Android versionCode live only in `package.json` (`version`, `androidVersionCode`); bump them there for a release. On Windows use `MODEL3D_CMAKE_DIR=E:/b`. The packaging plugin compresses the native libraries, which Android extracts at installation, and shrinks unused resources.
5. After verifying the signing certificate, versionCode and checksum, copy the APK to the server. Publish using `node backend/scripts/app-release.js android model3d-X.Y.Z-buildN.apk --version X.Y.Z --build N --percent 100 --en "…" --zh "…"` with the notes for this version. Verify that the version before receives an optional offer and the new one receives none.

## Mobile interface checks

The mobile screens use the platform wordmark, black and grey: ink for primary actions, titles and selected filters, green for approved work, light grey for what is being worked on. A little blue marks what is in review, where you are, the field being typed in and how far something is, never a large area. Orange stays for warnings, red for what was refused or is late, the brighter green for who is online. The colours, text sizes and corners are the ones all four products share (website `docs/shared-look.md`). At night ink turns light, with dark text on it (`src/ui/theme.ts`). Keep the bottom labels short in both languages. Preserve the workgroup name on the workbench. Long contact roles and setting values move to a separate line on narrow screens or at larger text sizes.

To inspect the interface with synthetic data, use a separate build directory. Change the test copy's `expo.extra.siteUrl` to `http://127.0.0.1:18574`, generate Android, then change only the application ID to `cn.model3d.mobile.smoke` and use the debug build variant with Metro for the preview. Keep the original namespace and app entry point. Run `node tests/ui-site.cjs`, forward the port with `adb reverse tcp:18574 tcp:18574` and sign in with fictitious values. With that preview installed and the fixture running, `npm run test:e2e` runs the [Maestro](https://maestro.dev) flows in `.maestro/` (sign in, open a chat and long-press a message, switch tabs, sign out); install the Maestro CLI first. The fixture returns a sample account and static lists. It does not test authentication or persist writes. Never distribute the preview.

- Check sign-in with the keyboard open, code entry, application and error states. Verify that switching modes clears the password.
- Check all tabs with one-digit and two-digit counts, long names and 130% text. Scroll task status tabs and verify the selected tab stays visible.
- Open a conversation, long-press a message, dismiss the action sheet and return to the list. Confirm chat input remains above the keyboard.
- Verify the signed package separately, including the original platform address and versionCode.

## Checking a release

- `npm run test:site` runs the mobile service code against the sibling website's temporary test server and PostgreSQL database. Requires the website dependencies and its configured test database. The site creates its own synthetic accounts and drops the test database on exit. `tests/roles.cjs` signs in somebody in every role: every page of each one's website menu must be somewhere in the app and open, in the role views as well, and each one's work (guide, shot, upload, question, general task, client's answer) goes through with what the app sends. Run it whenever the website's menu or one of these pages changes.
- `npm run test:load` uses the same disposable setup with 50 synthetic accounts. It exercises 50 simultaneous sockets, concurrent reads, duplicate sends, missed messages, delayed read receipts, cross-account access checks, session renewal and logout. Timings measure local response headers overall and by operation. They do not predict production capacity.
- For latency comparisons, use the same server, database fixture, Node version and machine with emulators and builds stopped. Warm up once, alternate versions for at least three runs each, check request and status totals, then compare the median of each run’s p50, p95 and p99. Keep slow runs in the results.
- For Android transfer testing, use a separate build copy with `tests/transferSmoke.js` as the root `index.ts`. Change only the Android application ID to `cn.model3d.mobile.smoke`, keep the original namespace and use the debug build variant with Metro for the loopback test. Run `node tests/transfer-server.cjs` on the host and `adb reverse tcp:18572 tcp:18572` on the test emulator. Allow notifications. Tap Download and press Home during the transfer. After it completes, reopen, tap Upload and press Home again. Expect `Download-background` and `Upload-background` in the server log. The server validates all 16 pieces against the original 8 MiB fixture. Never distribute this test build.
- In the website workspace, `npm run benchmark` uses a temporary local site. `node --test backend/tests/ops/backup-restore.test.js` tests the restore drill on a disposable database. See the website operations guide for recovery from an actual offsite backup.
- On a phone, upgrade an older signed beta, sign in, reopen a task, interrupt and resume a ZIP upload, check a lost submission response, and switch accounts. Confirm chat read receipts and that account data stays separate.

## Background notifications with JPush

1. Sign in at [Jiguang](https://www.jiguang.cn/). Check 应用管理 for an existing Model3D app. If needed, choose 创建应用 and enter Model3D. Under 消息推送 select Android. Check the package carefully before saving it. It must be `cn.model3d.mobile`. See the [JPush setup guide](https://docs.jiguang.cn/jpush/quickstart/creat_app).
2. Copy the AppKey into `.env.local` in the **mobile build directory** as `MODEL3D_JPUSH_APP_KEY=your_app_key`. Alternatively, set that environment variable for both prebuild and Gradle. Use Node 22 or newer. Without a key the app omits JPush. Keep the Master Secret out of the mobile project, build process, source control and chat.
3. In the **website server's private environment**, set `MODEL3D_JPUSH_APP_KEY` to the same AppKey and `MODEL3D_JPUSH_MASTER_SECRET` to the matching Master Secret. `MODEL3D_PUSH_PREVIEW` decides what an alert says: not set, who wrote or which shot or project it is about, never the message itself; `0`, only that there is something new; `1`, the message text too, which the app's privacy page (`src/services/privacy.ts`) then has to say first. All of it passes through JPush. Deploy the matching website backend and restart it. The device registration response must report `pushConfigured: true` and `device.muted: false` before the app shows push as on. This checks credential presence only.
4. From a fresh build directory run `npx expo prebuild -p android --no-install`, then `npm run push:check`. Regenerate the native project whenever you change the key or switch between push and non-push builds. Use the signing steps above for the current build. Existing build 7 cannot gain push via a server change.
5. On a physical phone, sign in to a test account, choose **Turn on** on the card above the chats and allow notifications when asked. Check that **Me → Preferences → Notifications** is on. Press Home and lock the phone. From another test account send a test chat message. Verify one notification arrives and tapping opens the conversation. Repeat with the recipient app open, then with notifications disabled and after logout. Expect no remote alert in those cases.

Android may stop the process under battery restrictions. Test each supported phone brand. Delivery after process termination can require separate manufacturer channel credentials and native integrations. For iOS configure APNs signing and credentials. Set `MODEL3D_JPUSH_PRODUCTION=0` on both sides for APNs sandbox builds.

## Still to do
- Calls (LiveKit) on the phone: not yet. A call notification opens the chat and says to
  answer on the website or the desktop app.
- iPhone: needs a Mac and an Apple Developer account: `npx expo prebuild -p ios`, then build and sign in Xcode
  (or `eas build -p ios`) and send it to TestFlight. Server side, `app-release.js ios` can announce a required version.
- Huawei HarmonyOS NEXT: a separate native app (ArkTS) if those phones must be supported.
