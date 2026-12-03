# AudioYam — App Review notes (store edition)

Paste into App Store Connect → App Review Information → Notes. Fill in the demo login first.

---

AudioYam is an audiobook and ebook player for books you already have:

- **Your Audiobookshelf server** (Audiobookshelf is free, open-source, self-hosted media server software). Settings → Your books → Audiobookshelf.
- **Files on the device**: audiobook folders (MP3 / M4B) and EPUB / PDF / comics, added with the Files picker or the app's folder in the Files app (On My iPhone → AudioYam).
- **Your own cloud folders**: WebDAV (Nextcloud, Synology…), Dropbox, a home shared folder (SMB), OPDS catalogs (Calibre and others).
- **Free public-domain audiobooks** (LibriVox, via the Internet Archive) shown on Home, so there is always something to play.

Nothing else comes with the app. In Settings → **Bring your books**, a user can paste a link to a catalog add-on or the key of a cloud storage account **they already have**; the app only reads what that account or add-on serves to them. The app does not include, sell or point to any book source by default.

**Book pages** show where a book can be bought or borrowed (Audible, Libro.fm, Spotify, Google Play Books, Kobo, Kindle, WorldCat libraries). These are plain links to the stores' own pages; AudioYam sells nothing and takes no commission.

**How to test**

1. Open the app: Home shows *Free audiobooks* — tap one, then Play. Background audio, lock-screen controls, sleep timer and speed are in the player.
2. Audiobookshelf demo: Settings → Your books → Audiobookshelf →
   - Server: `<demo server address>`
   - User: `<demo user>` · Password: `<demo password>`
   Its books then show on Home ("On your server").
3. Ebooks: Library → Ebooks, or open a free classic from Discover → Free classics → Read.

**Account**: optional (email sign-in, only to sync your library between devices). Settings → Account & sync → Delete my account removes it and its data.

**AI features** (Ask, X-Ray, recaps) work only with the user's own AI key (Settings → AI); none is built in.

**Permissions**: microphone (ask by voice, voice notes), speech recognition (live transcript of what's playing), camera / photos (find a book from a photo of its cover), local network (the user's own Audiobookshelf / shared folders).

Privacy policy and support: `https://<pages address>/privacy.html` (support: `#support`).
