# Jotter

A small notes app. `npm start`, then open http://localhost:8080.

- `src/store.js` keeps the notes in one JSON file. It saves any extra field you put on a note, so new features can store what they need.
- `src/server.js` serves the page and the notes.
- `web/index.html` is the whole page.

Notes carry no date, so they cannot be put in order of time.
