# Releasing Utasync for Android

What is in place, what is not, and which parts only the owner can do. The point of this page is
that nothing here is a guess: everything marked done was run, and everything not done says what
it is waiting on.

## Current state

| | |
| --- | --- |
| `applicationId` | `net.ninjaruss.utasync` |
| `versionCode` / `versionName` | `1` / `0.1.0` |
| `minSdk` / `targetSdk` | 26 / 36 |
| Toolchain | AGP 8.13.2, Kotlin 2.2.21, KSP 2.2.21-2.0.5, Gradle 8.14.8, Room 2.7.2 |
| Release APK | 36 MB (the 36 MB Japanese dictionary seed dominates it) |
| Release AAB | 35 MB |
| R8 / resource shrinking | off, deliberately — see below |

## Build

```sh
# Signed, if a keystore is configured (see below); unsigned otherwise.
./gradlew :app:assembleRelease     # APK, for sideloading
./gradlew :app:bundleRelease       # AAB, which is what Google Play takes
```

Outputs land in `app/build/outputs/apk/release/` and `app/build/outputs/bundle/release/`.
A build with no keystore configured produces `app-release-unsigned.apk` and still succeeds, so CI
and contributors can prove the release variant compiles without holding the signing key.

Check what you built actually got signed, and with which key:

```sh
$ANDROID_HOME/build-tools/35.0.0/apksigner verify --print-certs app/build/outputs/apk/release/app-release.apk
```

## Signing

Copy `keystore.properties.example` to `keystore.properties` (gitignored) and fill it in; that file
carries the `keytool` command that creates the key. `app/build.gradle.kts` reads it, or the
`UTASYNC_*` environment variables, and signs `release` with it. Supplying some but not all four
values fails the build rather than quietly handing you an unsigned APK.

**The upload key is the one input that cannot be regenerated.** Lose it and `net.ninjaruss.utasync`
can never be updated again — a new key means a new package name and a new listing, with no upgrade
path for anyone who installed the old one. Back up the `.jks` and its passwords somewhere that
survives this laptop.

Verified on 2026-11-30, with a throwaway key that was deleted afterwards: with a keystore
configured the APK and AAB both build and `apksigner` reports the expected certificate; with none,
the unsigned APK builds; with three of the four values, the build fails with the message above.

## Releasing on GitHub

`.github/workflows/android-release.yml` builds the signed APK and AAB, proves the signature, and
attaches both to a **draft** GitHub release. It is draft on purpose: the assets are machine-made,
the notes are a product decision.

```sh
# 1. Bump versionCode and versionName in app/build.gradle.kts, and merge that.
# 2. Tag the merged commit. The tag must match versionName or the workflow fails.
git tag v0.1.0 && git push origin v0.1.0
# 3. Review the draft release on GitHub, write the notes, publish.
```

Running the workflow by hand from the Actions tab is a **dry run**: it builds, verifies signing
and keeps the artifacts for 30 days, but creates no release. Do that first, to prove the secrets
are right before a tag exists.

### Repository secrets it needs

| Secret | What |
| --- | --- |
| `UTASYNC_KEYSTORE_BASE64` | the `.jks`, base64-encoded: `base64 -i utasync-upload.jks \| pbcopy` |
| `UTASYNC_KEYSTORE_PASSWORD` | keystore password |
| `UTASYNC_KEY_ALIAS` | key alias (`utasync-upload`) |
| `UTASYNC_KEY_PASSWORD` | key password |

Base64 because a GitHub secret holds text, not a file; the job decodes it under `RUNNER_TEMP`,
points `UTASYNC_KEYSTORE_FILE` at it, and deletes it afterwards. These are the same four inputs as
`keystore.properties`, so nothing new is trusted.

### Why it checks two things that look redundant

A build with no keystore **succeeds** and quietly produces `app-release-unsigned.apk`, so "the
build passed" proves nothing about signing. The workflow therefore requires the file to be named
`app-release.apk` *and* runs `apksigner verify` on it. Both were confirmed against a real unsigned
build on 2026-12-01: the signed filename is absent, and `apksigner` exits 1 with `DOES NOT VERIFY`.
That matters because Android refuses an unsigned APK at install time with
`INSTALL_PARSE_FAILED_NO_CERTIFICATES` — publishing one would hand people a download they cannot
install.

The workflow also refuses a tag that disagrees with `versionName`, so `v0.2.0` cannot ship a build
that reports `0.1.0`.

## What is done

- **Launcher icon.** Adaptive icon (background, foreground, and a monochrome layer for Android 13+
  themed icons), generated from `public/icon.svg` — the same 歌 echo mark the web app uses — by
  `node scripts/generate-android-icon.mjs`. `LauncherIconTest` fails if the manifest stops
  declaring it or if the generated drawable drifts from the source SVG. No density-bucket PNGs are
  needed: `minSdk` is 26, so every supported device reads the adaptive icon.
  Before this, `res/` held no icon at all and the app installed with the stock Android silhouette.
- **Signing**, above.
- **A privacy policy that is true of this app**, at `public/privacy/android/` →
  `/privacy/android/`. The existing `/privacy/` page describes the *web* app: browser storage,
  model downloads, YouTube, Hugging Face. None of that happens here, and submitting it as the
  Android policy would be an inaccurate disclosure rather than a tidy shortcut.
- **One network call, confirmed by reading the code.** `https://lrclib.net/api` over HTTPS, sending
  title, artist and (exact-match only) duration, with a User-Agent of the app name, version and
  repository URL. No album, no audio, no identifiers. `:playback` references neither HTTP nor the
  lookup, so nothing in the playback path reaches the network.

## What is not done

### Blocking any release, GitHub or Play

- **The upload key does not exist yet.** Everything around it is built and tested — the Gradle
  wiring, the all-four-or-none guard, the release workflow — but all of it was proved with a
  throwaway key that was deleted. Until the owner runs the `keytool` command in
  `keystore.properties.example` and sets the four repository secrets, every release build comes
  out unsigned, and Android will not install an unsigned APK. This is the only blocker that
  nobody else can clear: see the warning above about why the key cannot be regenerated.

### Blocking a Google Play release

- **Edge-to-edge on Android 16 is unverified.** `targetSdk` is now 36, which Play has required
  since 31 August 2026
  ([target API level requirements](https://developer.android.com/google/play/requirements/target-sdk)).
  Android 16 enforces edge-to-edge with no opt-out. `MainActivity` already calls
  `enableEdgeToEdge()` and every screen is a `Scaffold`, so the groundwork is there and the build
  is clean — but nobody has watched it draw on an API 36 device, and the installed emulator image
  is API 35, where the enforcement does not apply. Until someone does, "it compiles" is all that
  is known.
- **Store listing assets**, which are uploads and not repository files: a 512×512 icon (render
  `public/icon.svg`), a 1024×500 feature graphic, and at least two phone screenshots.
- **Data Safety form, content rating questionnaire, and target-audience declaration.** These are
  signed declarations by the developer; a draft of the facts they need is below, but the answers
  are the owner's to give.
- **Closed testing, if this is a personal developer account created after 13 November 2023**: 12
  testers opted in continuously for 14 days before production access can be requested
  ([Play Console Help](https://support.google.com/googleplay/android-developer/answer/14151465)).
  Organisation accounts are described as exempt. Check which kind the account is, because it is two
  weeks of calendar time that cannot be compressed.

### Not blocking, but worth knowing

- **R8 is off.** Room, Kuromoji and Media3 all resolve classes and resources by name, so shrinking
  needs keep rules proven on a device first. An app that crashes only in the release variant is the
  worst kind of bug to ship, and the 36 MB APK is dictionary data that R8 would not shrink anyway.
  Turning it on is its own change, with its own device run.
- **`versionName` is `0.1.0`.** What v1 is called is a product decision, not a build setting.
- **ADR-0007 is still `proposed`.** It is the decision that defines what v1 *is*: no automatic
  alignment, so a song with no synced lyrics needs tap-along. Worth accepting or refusing before
  writing a store description that implies either.
- **The instrumented tests do not run in CI** and need a device or emulator; `../android/README.md`
  lists which, and the pin-guarantee ones matter most.
- **The app has been run on real songs exactly once** (2026-11-28, two songs, one emulator). The
  four defects that run found are fixed and merged, but one run is one run.

## Data Safety: the facts, for the owner to submit

Google asks what the app collects and shares. Stated plainly, from the code:

- **No accounts, no analytics, no advertising, no crash reporting, no third-party SDKs** of any
  kind. There is no Utasync server.
- **Nothing is collected** in Play's sense: no personal info, no identifiers, no files are
  uploaded, no location, no contacts. Audio never leaves the device.
- **One outbound request**, described above: song title, artist and duration, sent to LRCLIB, a
  third party, to look up lyrics. It is on by default and can be switched off, after which the app
  makes no network requests at all.
- **Encrypted in transit:** yes, HTTPS.
- **Android cloud backup is off** (`allowBackup="false"`), so the local database is not copied off
  the device by the system.

Whether a song's title and artist — read from the user's own file and sent to a third-party lyrics
database — has to be declared as collected data is a judgement about Play's categories, not a fact
about the code. The conservative reading is that it is not one of Play's listed data types, since
it is neither personal information nor an uploaded file. It is disclosed on the privacy page either
way. If in doubt, declare it: an over-declaration is a nuisance, and an under-declaration is a
policy violation.

## Licence obligations that must survive into the release

`:japanese` bundles JMdict/EDICT (CC BY-SA 4.0), which requires credit **in the app**, not only in
a file. That credit is `DICTIONARY_ATTRIBUTION` in `app/.../ui/ReadingSetting.kt`, shown under
**Credits on the Settings screen** (it moved there from the Lyrics screen when the app-wide
settings were split out), and a test holds it to naming each work and its licence. Kuromoji
(Apache 2.0) and its IPADIC dictionary need their notices kept. Do not strip either in the name of
APK size.
