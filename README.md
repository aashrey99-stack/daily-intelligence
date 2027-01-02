# Daneu

A personal reading app for the iPhone Home Screen. Claude adds a new edition each day.

- `index.html`, `platform.js`, `sw.js`: the app
- `data/index.json`: the list of editions, oldest first
- `data/YYYY-MM-DD.json`: one edition, as `{"day": {...}, "cards": [...], "books": [...]}`

Saves, highlights and any Gemini key stay on the reader's own device and are never stored here.

## Secretary

`secretary/` holds a second app, a private personal CRM, served at `/daily-intelligence/secretary/`. People, chats and any AI key stay in the phone's own storage and are never stored here. Do not commit backups, exports or contact files to this repository.
