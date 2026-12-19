# Model3D mobile app

Android (and iPhone) app for the Model3D platform, "like DingTalk". It has its own screens and talks to the platform's API;
it never shows the website (no web view). Pages it shows come from the site as data: every site page answers JSON
(`{page, title, props}`) to a request with `X-M3D-Page: 1` and the app's Bearer token.

- **Sign in and join in the app**: email + password, or a code sent to the email address (`/api/v1/auth/code`,
  `/code/verify`), two-step codes; joining (`/api/v1/auth/join`) checks the address with a code and signs in to an account
  that waits for an admin: the app shows a waiting screen that asks `/api/v1/auth/me` again (every 30 s and when reopened)
  and goes on once the account is active. Tokens in the phone's secure storage; the access token is renewed before it runs out.
- **Chat**: conversations and project channels, text, photos and files (sent, and opened or saved through the share sheet),
  unread counts, live updates while open, failed sends retried with a tap. Long-press a message: reply (a quote of the
  message answered; a tap on it shows that message), react (8 emoji, the same chips as on the website and the desktop app),
  copy, forward (to up to 10 chats), edit and recall. Voice messages: the microphone button when nothing is typed
  (up to 5 minutes; played after the file is fetched, since an encrypted file has no byte ranges). Groups: make one from
  New chat, then the group button in the chat's title: rename, add people, the owner takes people out, leave.
  Messages are kept encrypted on the server (AES-256-GCM, `MODEL3D_CHAT_KEY`) and travel over HTTPS.
- **Translation**: long-press a message → Translate (`/chat/api/c/:id/messages/:seq/translate`).
- **Notices**: a tap opens the app's own screen for the page the notice names (a brief, a shot, the tasks); other pages
  (dispatch, review…) are offered in the phone's browser.
- **Tasks** (online taskers, repairers of a work group): the workbench tabs (To do, Needs fix, In review, Approved…) from
  `/<org>/work…`; a shot shows its clocks, review reasons, notes and marked frames; take it, download its task ZIP to the
  phone (then open or share it), upload the finished result ZIP (resumable, in pieces, as the website: `src/upload.ts`), appeal.
- **Briefs** (team leads; the tab shows when the site lets the account open `/briefs`): read briefs and their attachments,
  leave feedback, upload the team's sample. Publishing briefs stays on the website (dispatch only).
- **Updates without a store** (Android): at start and in Me the app asks `/api/v1/app/release`; when a newer APK is out it
  shows what is new and a button that opens the APK's download address in the phone's browser, which installs it. A required
  update must be installed to continue. The app asks for no install permission.
- **Phone notifications**: the install registers with the platform; notifications go through JPush (Google's service does
  not reach phones in mainland China). **Not active yet**: needs a JPush account (below).
- Tabs follow the account's roles (`/api/v1/auth/me`): Chats, Notices, Tasks (work group members), Briefs (leads), Me.

Permissions in the APK: INTERNET, VIBRATE, and READ/WRITE_EXTERNAL_STORAGE on Android 12 and older only (the file pickers).
Camera, biometrics, install-packages and the Play install referrer are removed (`blockedPermissions` in app.json); the microphone is asked for only when a voice message is recorded.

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
  and the brief feedback sit in `KeyboardScreen` (`src/ui.tsx`), which lifts them above the keyboard on both systems. The
  composer and long pages keep clear of the iPhone home bar and the Android gesture bar.
- Menus: Android dialogs show at most three buttons (a fourth is dropped silently), so message, attach and task menus use
  `menu()` (`src/ui.tsx`): the iOS action sheet on iPhone, a bottom sheet on Android. Long-press a message → Copy,
  Translate, Edit, Recall.
- Photos: iPhone HEIC photos are sent as JPEG. Sample uploads accept any file and check it is a video or ZIP (Huawei and
  Xiaomi file pickers grey out ZIPs when asked for them by type).
- Secure connection: the live site's certificate goes back to "ISRG Root X1", which Android 7.0–7.1 phones do not have;
  `plugins/trust-isrg-root.js` puts it in the APK (`assets/certs/isrg-root-x1.pem`, Android's network security config).
  Plain http is allowed only to localhost and the emulator's host address.
- Dark mode: the app is light only; `plugins/light-only.js` stops Huawei / Xiaomi / OPPO / vivo "dark mode for all apps"
  from inverting its colours, and `expo-system-ui` keeps the system light.
- The Back key on Android goes back to Chats from another tab before it leaves the app.
- A server error (5xx) or no network no longer signs people out; "mute notifications" is kept across starts.
- iPhone: the Info.plist says why photos are read, that the app uses only standard encryption (no export papers), and
  that on iPad it runs full screen. Bundle id `cn.model3d.mobile`.

## Develop

```
npm install
npx tsc --noEmit                 # type check
npx expo run:android             # needs JDK 17 and the Android SDK; a phone with USB debugging, or an emulator
```

Expo Go cannot run it (native modules); use a development build (`npx expo run:android`).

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
   sources: `App.tsx`, `app.json`, `package*.json`, `src/`, `assets/`, `plugins/`; keep its `android/`, and when permissions in
   app.json change, mirror them in `android/app/src/main/AndroidManifest.xml` or prebuild again); `plugins/short-native-build-path.js`
   stages the native part in `C:\b`. Needs `JAVA_HOME` = JDK 17 (here `C:\Users\Administrator\.jdks\jdk-17.0.21.1+2`)
   and `android/local.properties` with `sdk.dir`.
   `npx expo prebuild -p android` (the signing plugin wires the key in), then
   `cd android && ./gradlew assembleRelease` → `android/app/build/outputs/apk/release/app-release.apk`.
4. Raise `version` and `android.versionCode` in app.json for every release.
5. On the server: `node backend/scripts/app-release.js android model3d-1.0.0.apk --version 1.0.0 --zh "…" --en "…"`.
   The download address for people: `<site>/app/download/android/model3d-1.0.0.apk`.

## Still to do
- **JPush**: create the app at jiguang.cn (package `cn.model3d.mobile`), add `jpush-react-native` + `jcore-react-native`
  with the AppKey, return the registration id from `pushId()` in `src/device.ts` (`pushService: 'jpush'`), and set
  `MODEL3D_JPUSH_APP_KEY` / `MODEL3D_JPUSH_MASTER_SECRET` on the server. On a tapped notification call
  `openNotification(extras)` from `src/notify.ts`: it already opens the chat, notices tab or page the server names. For notifications while the app is closed, also the
  Huawei / Xiaomi / OPPO / vivo / Honor vendor channels (each needs a developer account).
- Uploads and downloads run while the screen is open; a result upload stopped by leaving the app carries on from the last
  piece when the same ZIP is chosen again. No background transfer service yet.
- Calls (LiveKit) on the phone: not yet. A call notification opens the chat and says to
  answer on the website or the desktop app.
- Offline start: today an app started without network shows sign-in; it should open with the kept sign-in and reconnect.
- iPhone: needs a Mac and an Apple Developer account: `npx expo prebuild -p ios`, then build and sign in Xcode
  (or `eas build -p ios`) and send it to TestFlight. Server side, `app-release.js ios` can announce a required version.
- Huawei HarmonyOS NEXT: a separate native app (ArkTS) if those phones must be supported.
- A test APK is built (`dist/model3d-1.0.0-test.apk`, signed with the debug key: for testing only; a phone that has it must
  uninstall it before installing a release-signed APK). A release-signed build was made 2026-12-18 and runs on the
  emulator; not yet tried on a real phone.
