# Model3D mobile engineering report

## Scope and priorities

Reviewed the tracked Expo project, native configuration plugins, Android transfer service, test fixtures, scripts, assets and CI. Started from a clean working tree. Prioritized account isolation and regression tests, followed by list processing, lifecycle cleanup, developer tooling and release checks. The [README](../README.md#architecture-and-conventions) contains the updated directory tree and setup instructions.

## Implementation

- **Sessions.** The old request helper attached a bearer to unsigned requests. Authentication and server probes now omit it. Password and code verification share one implementation. Late 401 responses reuse a sibling request's rotated bearer. Refresh rejects an unexpected account before storing its credentials. SecureStore retains the existing refresh key and adds an origin marker. A legacy token without a marker is trusted for its first renewal at the configured site.
- **Navigation and input.** The typed Home screen owns role-based tabs. Malformed route IDs no longer throw while decoding. Resetting an account clears deferred notification taps. A changed site is probed before it is saved. Platform-specific menu and permission calls live in `src/platform/`.
- **Chat and notices.** Split the 702-line combined list module into conversations, notices and independently tested directory logic. Kept the previous module exports for compatibility. Pin ranks and contact suggestions use maps. Search pagination now cancels with its query. Screen cleanup cancels pending file and voice downloads. Request revisions guard menu, brief and announcement refreshes.
- **Tasks.** Moved workbench data access, task lookup and deadline fallback into `src/tasks/workbench.ts`. Extracted cancellable receipt polling into the upload service. Repeated percentages no longer update the task download view. SQLite schema, journal entries, manual submission and receipt rules are unchanged.
- **Cleanup.** Removed ten unused app imports, an unused script import, unused list styles, an unused height constant, duplicated authentication logic and an unused font registration. Kept the font source and existing user assets. No runtime package was verified redundant. Native linking, Expo configuration, dynamic JPush loading and navigation peers account for dependencies outside the static import graph. Added Biome as a pinned development dependency. CI checks lint, formatting of the extracted modules and tests, and stricter TypeScript settings.

## Initial audit measurements

| Check | Original | After initial audit |
| --- | ---: | ---: |
| Node tests passing | 35 | 48 |
| Conversation grouping median | 11.791 ms | 1.662 ms |
| Contact suggestions median | 40.678 ms | 0.210 ms |
| Exported assets | 31 | 30 |
| Combined Android and iOS export, bytes | 7,722,469 | 7,703,695 |
| Android Hermes bytecode, bytes | 3,709,111 | 3,720,069 |
| iOS Hermes bytecode, bytes | 3,704,920 | 3,715,860 |
| 50-session local HTTP header latency, p50 / p95 / p99 | 52 / 179 / 316 ms | 59 / 215 / 427 ms |

The paired Node benchmark used the original grouping and suggestion functions extracted from git and the refactored service, each with 5,000 synthetic contacts, 1,000 pins, four warm-ups and 15 timed runs. Run `npm run benchmark` for the current implementation. These are CPU timings on the development machine. Phone rendering and startup times were not measured. Dropping a 40,544-byte font offset the increase in Hermes code. Export sizes include metadata and shared assets, and do not predict installed APK size.

Each load run made 2,325 requests with the same response status totals. The two individual results above prompted the controlled comparison below.

## Dependency and latency follow-up

### Dependency resolution

Two nested packages accounted for the six moderate findings. The lockfile now resolves `css-select@5.2.2` to `css-what@8.1.0` and `@expo/fingerprint@0.22.0` to `minimatch@11.0.19`. These npm overrides are limited to those parent versions. Expo and React Native SVG remain unchanged. Both overrides cross the parents’ declared major-version ranges. The dependency tests exercise SVG selector matching and Expo fingerprint ignore rules through the installed consumers. Recheck the pins when updating either parent.

### Client work

Uncached reads now share only a pending promise keyed by session, revision, page mode and path. A completed or rejected request releases its entry immediately. Contacts and quick replies retain their 60-second TanStack Query cache. Tests cover concurrent requests, retry after failure, mutations during a read and signing into a different account before a response arrives.

In Node, 1,100 synthetic reads across 50 sessions took 9.94 ms on `4054390` and 0.54 ms after the change. These are medians of nine timed batches after three warm-ups, with a resolved promise in place of the network. Instrumenting TanStack Query’s timeout manager counted 2,200 cleanup timers before and zero after. Run `npm run benchmark` for the current timing.

### Initial load comparison

The local load harness compiles each TypeScript service once per process and gives each phone separate module state. It measures from the start of fetch to receipt of response headers. Service setup and client work before fetch are outside those timings. It now reports p50, p95 and p99 by operation as well as overall.

The comparison used Node 24.15.0, the same installed dependencies, the same local website checkout (`d3066b87`), and a fresh disposable PostgreSQL fixture per run. The emulator and builds were stopped. The harness loaded each revision’s API, online and chat synchronization services. After one warm-up, six rounds covered all six orders of the three versions. All 18 runs exercised 50 sessions and returned 1,950 HTTP 200s, 325 HTTP 201s and 50 expected privacy-check 404s each.

| Client | Median p50 (ms) | Median p95 (ms) | Median p99 (ms) | Range of p95 (ms) |
| --- | ---: | ---: | ---: | ---: |
| Before audit `2bfa19c` | 46.5 | 229 | 346 | 184–364 |
| After audit `4054390` | 42.5 | 194.5 | 363.5 | 173–266 |
| First implementation | 44.5 | 215.5 | 330 | 171–383 |

These are medians of per-run percentiles. The first implementation had the lowest median p99 and a higher median p95 than `4054390`. The table includes a run with an overall p99 of 1,167 ms during a spike in message sends. That run’s POST messages p95 was 1,168 ms. Message sends bypass the read cache.

### Same-server comparison

To separate client effects from differences between runs, a temporary harness assigned the 50 accounts to the three API and online service revisions in round-robin order. It advanced the starting revision by one each run. Each series had one warm-up and six measured runs, so every account ran twice on each revision. All clients shared the same server and database during a run. Each revision saw identical operation and status counts. The following percentiles pool 4,650 response times per revision within each series.

The first implementation deferred the fetch to another promise callback. Its p95 was 203 ms versus 172 ms on `4054390` in that series. Starting the fetch immediately removed the delay. The final series produced the following results.

| Client | p50 (ms) | p95 (ms) | p99 (ms) |
| --- | ---: | ---: | ---: |
| Before audit `2bfa19c` | 42 | 225 | 325 |
| After audit `4054390` | 42 | 225 | 324 |
| Final, immediate reads | 42 | 224 | 324 |

In each of the six runs, the final p95 was within 1 ms of both other clients. The original single-run increase did not reproduce under matched load. The client processing improvement is measurable in isolation. The HTTP results show no meaningful speed difference between versions. Local timing still varies, particularly during concurrent sign-ins, workbench reads and message sends. These tests do not establish production latency or capacity.

### Follow-up validation

- A separate clean `npm ci --offline` installed 530 packages from the lockfile. Both compatibility tests passed in that installation. `npm audit` reported zero vulnerabilities. Expo fingerprint generation succeeded for Android.
- All 53 Node tests, type checking, lint, formatting, the disposable site integration and both production Expo exports passed. The two exports totaled 7,704,209 bytes including shared assets and metadata.
- A final standalone `npm run test:load` using only the updated client passed with 2,325 requests and p50 / p95 / p99 of 39 / 196 / 351 ms. The harness now checks the request count and reports timings by operation.

## Initial audit validation and device checks

- Passed strict type checking, all 48 Node tests, disposable PostgreSQL site integration, 50 simultaneous sessions, both Expo production exports and git whitespace checks. Runtime module traversal found no local cycles. Biome reported zero errors or warnings and 90 informational style suggestions. The formatter check covers 14 files. Existing files outside that scope retain local formatting.
- A separately identified Android x86_64 debug build with embedded JavaScript launched in a read-only emulator. The synthetic fixture exercised sign-in, all five tabs, a conversation, the long-press menu and task details. Real authentication was tested by the service integration suite. No production account, release signing or deployment was used.
- The default local push check needs an AppKey. An isolated Android prebuild with a synthetic key passed the JPush configuration, microphone permission, transfer service, keep-rule and certificate checks. Physical push delivery, background transfers, voice recording and iOS native execution remain device checks.
- Larger chat and task screens still combine rendering with interaction state. Further extraction should follow device-level regression coverage, particularly recording, transfer recovery and account changes.
