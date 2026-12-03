# AudioYam store edition on Google Play — checklist

Build: Actions → Android APK → Run workflow on `work`, edition `store` → release `store-build`
has `AudioYam-store.apk` (to try) and `AudioYam-store.aab` (to upload to Play).

Already done in the store build:
- Same feature set as the App Store edition (no service named, no torrent / Usenet / home server).
- No self-update: no REQUEST_INSTALL_PACKAGES, no in-app update prompt (Play updates it).
- No USE_FULL_SCREEN_INTENT (Play allows it for alarms / calls only).
- targetSdk 36. Signed with the usual AudioYam key (use it as the Play **upload key**; turn on Play App Signing).

To decide before the first upload (can't be changed later):
- Package name: now `app.audiohub.player.store` (installs next to AudioYam). Keep it, or pick e.g. `app.audioyam`.

Play Console (needs the owner):
1. Developer account (one-time fee) → Create app "AudioYam", free, app.
2. Store listing: short + full description (same wording as the App Store), icon 512 px, feature graphic 1024×500, phone screenshots.
3. Privacy policy URL: the web app's `/privacy.html`.
4. Data safety: email (optional account, for sync) and library data synced if signed in; no ads, no tracking, data deletable in the app (Settings → Account & sync → Delete my account).
5. Content rating questionnaire; target audience 13+ (not for children).
6. Internal testing track first → closed testing (new personal accounts need 12 testers for 14 days before production) → production.
