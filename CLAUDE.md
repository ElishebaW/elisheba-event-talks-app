# CLAUDE.md

## Commands
* **Install dependencies:** `pip install -r requirements.txt` (or using local venv: `venv/bin/pip install -r requirements.txt`)
* **Run application:** `python3 app.py` (or using local venv: `venv/bin/python3 app.py`)
* **Test backend API:** `curl -s http://127.0.0.1:5001/api/notes`

## Architecture & Project Structure
An elegant, modern dashboard to view and share Google Cloud BigQuery release notes.
* `app.py`: Python Flask backend. Fetches the Atom feed from GCP, parses entries, splits them by update type using Regex, caches feed items in-memory for 1 hour, and serves them via a REST API endpoint `/api/notes`.
* `templates/index.html`: Fully semantic HTML5 layout with accessibility tags (ARIA roles) and modal dialog structure.
* `static/css/style.css`: Curated CSS variables, system-preferences-based light/dark theme layout, custom scrollbar styling, card grids, skeletons, spinners, and animations.
* `static/js/app.js`: Handles API requests, live UI render, category chips filtering, regex search, character-limit warnings, clipboard copy, and Twitter Intent integration.

## Guidelines & Browser Support
* **Theme Styling:** Avoid hardcoded colors. Always use CSS custom properties (`var(...)`) mapped to the light/dark scheme.
* **Fallback Strategy:** `<dialog closedby="any">` is used for modern engines. An automated script fallback in `app.js` handles clicking outside the modal content box to dismiss the modal for engines that do not support it natively.
* **HTML Stripping:** Client-side HTML-to-text converter retains basic formatting (such as list bullets and backticks) and strips links to save space in the 280-character Twitter format.
