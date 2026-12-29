# AudioYam top lists

The app reads `toplists.json` from this branch once a week (Discover → Lists). A list here replaces the
app's own list with the same `id`; a new `id` adds a list. Each book is one line: `Title|Author|Year`
(prize lists: the award year, newest first). Edit this file to add new prize winners or new lists —
no app update needed. Fields: `id`, `from`, `title`, `note`, `kind` (fiction · nonfiction · prize),
`ranked` (true if the order is a ranking), `nonfiction`, `genre` (scifi), `hue` (card colour), `items`.
