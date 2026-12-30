# Daily intelligence

A personal reading app for the iPhone Home Screen. Claude adds a new edition each day.

- `index.html`, `platform.js`, `sw.js`: the app
- `data/index.json`: the list of editions, oldest first
- `data/YYYY-MM-DD.json`: one edition, as `{"day": {...}, "cards": [...], "books": [...]}`

Saves, highlights and any Gemini key stay on the reader's own device and are never stored here.
