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
2. Copy this `mydebrid` folder to the computer. In it, start qBittorrent once:
   `docker compose up -d qbittorrent` → open `http://localhost:8080`, sign in with the temporary
   password from `docker compose logs qbittorrent`, then Tools → Options → Web UI → set your own
   password.
3. Make a file `.env` next to `docker-compose.yml` with one line: `QBIT_PASS=your-password`.
4. In `docker-compose.yml`, set `PUBLIC_URL` to the computer's Tailscale name, e.g.
   `http://my-pc:8686` (Tailscale admin page → Machines).
5. `docker compose up -d --build`, then `docker compose logs mydebrid`: it prints a link like
   `http://my-pc:8686/Xy…` — paste it in AudioYam → Settings → Cloud & Usenet → My debrid.

The link holds your secret key (anyone with it can use your My debrid): keep it to yourself. A new
key: delete `mydebrid-data/token` and restart.

## What AudioYam does with it

- **Your My debrid** row on Home: finished downloads that have audio or ebooks.
- Play from a source result → "Downloading on My debrid (x%)" → plays when ready (same "play when
  ready" list as the other services).
- Files stream straight from your computer, with seeking.

## API (for the curious)

All under `/<token>/`: `GET api/me`, `GET api/list`, `GET|DELETE api/item/<hash>`,
`POST api/add {magnet}`, `GET files/<hash>/<path>` (Range supported).
