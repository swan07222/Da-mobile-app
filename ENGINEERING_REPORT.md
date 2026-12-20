# Model3D mobile engineering report

## Scope and priorities

Reviewed the tracked Expo project, native configuration plugins, Android transfer service, test fixtures, scripts, assets and CI. Started from a clean working tree. Prioritized account isolation and regression tests, followed by list processing, lifecycle cleanup, developer tooling and release checks. The [README](README.md#architecture-and-conventions) contains the updated directory tree and setup instructions.

## Implementation

- **Sessions.** The old request helper attached a bearer to unsigned requests. Authentication and server probes now omit it. Password and code verification share one implementation. Late 401 responses reuse a sibling request's rotated bearer. Refresh rejects an unexpected account before storing its credentials. SecureStore retains the existing refresh key and adds an origin marker. A legacy token without a marker is trusted for its first renewal at the configured site.
- **Navigation and input.** The typed Home screen owns role-based tabs. Malformed route IDs no longer throw while decoding. Resetting an account clears deferred notification taps. A changed site is probed before it is saved. Platform-specific menu and permission calls live in `src/platform/`.
- **Chat and notices.** Split the 702-line combined list module into conversations, notices and independently tested directory logic. Kept the previous module exports for compatibility. Pin ranks and contact suggestions use maps. Search pagination now cancels with its query. Screen cleanup cancels pending file and voice downloads. Request revisions guard menu, brief and announcement refreshes.
- **Tasks.** Moved workbench data access, task lookup and deadline fallback into `src/tasks/workbench.ts`. Extracted cancellable receipt polling into the upload service. Repeated percentages no longer update the task download view. SQLite schema, journal entries, manual submission and receipt rules are unchanged.
- **Cleanup.** Removed ten unused app imports, an unused script import, unused list styles, an unused height constant, duplicated authentication logic and an unused font registration. Kept the font source and existing user assets. No runtime package was verified redundant. Native linking, Expo configuration, dynamic JPush loading and navigation peers account for dependencies outside the static import graph. Added Biome as a pinned development dependency. CI checks lint, formatting of the extracted modules and tests, and stricter TypeScript settings.

## Measurements

| Check | Original | Final |
| --- | ---: | ---: |
| Node tests passing | 35 | 48 |
| Conversation grouping median | 11.791 ms | 1.662 ms |
| Contact suggestions median | 40.678 ms | 0.210 ms |
| Exported assets | 31 | 30 |
| Combined Android and iOS export, bytes | 7,722,469 | 7,703,695 |
| Android Hermes bytecode, bytes | 3,709,111 | 3,720,069 |
| iOS Hermes bytecode, bytes | 3,704,920 | 3,715,860 |
| 50-session local HTTP header latency, p50 / p95 / p99 | 52 / 179 / 316 ms | 59 / 215 / 427 ms |

The paired Node benchmark used the original grouping and suggestion functions extracted from git and the final service, each with 5,000 synthetic contacts, 1,000 pins, four warm-ups and 15 timed runs. Run `npm run benchmark` for the current implementation. These are CPU timings on the development machine. Phone rendering and startup times were not measured. Dropping a 40,544-byte font offset the increase in Hermes code. Export sizes include metadata and shared assets, and do not predict installed APK size.

Each load run made 2,325 requests with the same response status totals. An intermediate run measured 42 / 166 / 340 ms and another during Android verification measured 88 / 390 / 533 ms. The last run with the emulator stopped was slower than baseline. Repeat under controlled load before drawing a latency conclusion.

## Validation and remaining work

- Passed strict type checking, all 48 Node tests, disposable PostgreSQL site integration, 50 simultaneous sessions, both Expo production exports and git whitespace checks. Runtime module traversal found no local cycles. Biome reported zero errors or warnings and 90 informational style suggestions. The formatter check covers 14 files. Existing files outside that scope retain local formatting.
- A separately identified Android x86_64 debug build with embedded JavaScript launched in a read-only emulator. The synthetic fixture exercised sign-in, all five tabs, a conversation, the long-press menu and task details. Real authentication was tested by the service integration suite. No production account, release signing or deployment was used.
- The default local push check needs an AppKey. An isolated Android prebuild with a synthetic key passed the JPush configuration, microphone permission, transfer service, keep-rule and certificate checks. Physical push delivery, background transfers, voice recording and iOS native execution remain device checks.
- npm reported six moderate dependency findings through `css-what` and `minimatch` and no high or critical findings. Its forced fixes downgrade React Native SVG and Expo across major versions. Track compatible upstream fixes and review Gradle deprecation notices before upgrading. The package-lock clean install dry run passed.
- Larger chat and task screens still combine rendering with interaction state. Further extraction should follow device-level regression coverage, particularly recording, transfer recovery and account changes.
