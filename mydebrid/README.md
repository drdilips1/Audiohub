# My debrid (for AudioYam, full edition)

Your own small "debrid" on your home PC or NAS: qBittorrent downloads, and AudioYam lists, plays
(with seeking) and adds magnets through it — like TorBox, but on your computer. Zip / rar / 7z are
unpacked on the computer, and finished downloads are removed after 14 days (`DELETE_AFTER_DAYS`,
0 = never).

Not like a paid debrid: nothing is "cached" — every book downloads fresh and needs seeders, and
your own internet connection is the one in the torrent. Only download what you have the right to.

## Set up (once)

1. Install Docker (Docker Desktop on Windows / Mac; most NAS have a Docker / Container app) and
   Tailscale on the same computer (and on your phone, signed in to the same account).
2. Copy this `mydebrid` folder to the computer. In it, make a file `.env` with one line
   `QBIT_PASS=placeholder`, then start its qBittorrent once: `docker compose up -d qbittorrent` →
   open `http://localhost:8081`, sign in as `admin` with the temporary password from
   `docker compose logs qbittorrent`, then Tools → Options → Web UI → set your own password.
   (It has its own ports 8081 / 6882 and folders, so a qBittorrent you already run is not touched.)
3. Put that password in `.env`: `QBIT_PASS=your-password`.
4. In `docker-compose.yml`, set `PUBLIC_URL` to the computer's Tailscale name, e.g.
   `http://my-pc:8686` (Tailscale admin page → Machines).
5. `docker compose up -d --build`, then `docker compose logs mydebrid`: it prints a link like
   `http://my-pc:8686/Xy…` — paste it in AudioYam → Settings → Cloud & Usenet → My debrid.

The link holds your secret key (anyone with it can use your My debrid): keep it to yourself. A new
key: delete `mydebrid-data/token` and restart.

## Already running qBittorrent (and Tailscale)?

Use `docker-compose.own-qbit.yml` instead: only the small server is added. My debrid puts what it
downloads in its own category (`mydebrid`) and only ever lists, serves or removes those — your other
torrents are left alone.

1. Your qBittorrent container's settings: note its Web UI port and which Mac folder it has as its
   downloads folder (and the path inside the container, usually `/downloads`).
2. In `docker-compose.own-qbit.yml` set `QBIT_URL` (port), `DOWNLOADS` (path inside the qBittorrent
   container), the volume line (same Mac folder → same path) and `PUBLIC_URL` (Tailscale name).
3. `.env` next to it: `QBIT_PASS=your-qBittorrent-password`.
4. `docker compose -f docker-compose.own-qbit.yml up -d --build`, then
   `docker compose -f docker-compose.own-qbit.yml logs mydebrid` for the link.

## A Mac without Docker

1. Install the qBittorrent Mac app (qbittorrent.org). Preferences → Web UI: on, port 8081, user
   `admin`, your password; Connection: listening port 6882. Keep it open.
2. Node 22 (`node -v`); optional 7-Zip for zip / rar / 7z: `brew install sevenzip`.
3. In this folder: `.env` with `QBIT_PASS=your-password`, then `zsh start-mac.sh` (leave the window
   open). It prints the link, with the Mac's Tailscale address.

## What AudioYam does with it

- **Your My debrid** row on Home: finished downloads that have audio or ebooks.
- Play from a source result → "Downloading on My debrid (x%)" → plays when ready (same "play when
  ready" list as the other services).
- Files stream straight from your computer, with seeking.

## API (for the curious)

All under `/<token>/`: `GET api/me`, `GET api/list`, `GET|DELETE api/item/<hash>`,
`POST api/add {magnet}`, `GET files/<hash>/<path>` (Range supported).
