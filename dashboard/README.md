# DBLP Research Intelligence

The dashboard is built with React, TypeScript, Vite, Recharts and D3, with plain CSS. Its font, IBM Plex (SIL Open Font License), is installed with the other packages and served from the dashboard itself.

## Run locally

From the project root:

```powershell
.\venv\Scripts\python.exe -m uvicorn backend.app.main:app --reload --host 127.0.0.1 --port 8000
```

In another terminal:

```powershell
cd dashboard
npm run dev -- --host 127.0.0.1
```

Open http://127.0.0.1:5173. API documentation: http://127.0.0.1:8000/docs.

`VITE_API_URL` overrides the frontend API origin. `DBLP_DB_PATH` overrides the backend database file, which is always opened read-only. Its default remains `database/dblp.duckdb`.

## Pages

- `/`: search, papers per year by record type, team size, decades, and the largest venues and researchers.
- `/board`: papers, people, venues and topics saved for the current browser session.
- `/papers`, `/papers/:id`: publication search and details.
- `/authors`, `/authors/:id`: researcher list and profiles.
- `/venues`, `/venues/:id`: the largest venues, their growth, their papers year by year, and profiles.
- `/network?author=:id`: the coauthors of one researcher, filtered by papers together, number of people and years.
- `/topics`, `/topics/:id`: topics matched from title keywords.
- `/data-quality`: how complete the data is and how each number is calculated.
- `/assistant`: questions in plain language.

Ctrl K (⌘ K on a Mac) opens a search over papers, researchers, venues, topics and pages. In a list of suggestions the arrow keys move, Enter opens and Escape closes. In the network, Tab moves between people and Enter selects one. The charts of papers per year can be shown as a table, and so can the network.

The light or dark theme follows the device until one is chosen in the menu.

## Design

Color has one meaning, the type of a record: journal, conference, thesis or book. Everything else is grey. Years that DBLP has not finished collecting are drawn with a dashed outline or left out. Colors, both themes and fonts are in `src/styles/tokens.css`, all other styles in `src/styles/app.css`.

## Checks

From the project root:

```powershell
.\venv\Scripts\python.exe -m compileall -q backend/app backend/tests
.\venv\Scripts\python.exe -m unittest discover -s backend/tests -v
.\venv\Scripts\python.exe -m backend.tests.smoke_live
```

The unit suite creates a tiny temporary database under `backend/tests`, then removes it. It never writes to the production database. The optional smoke suite uses the configured production database read-only and prints cold/warm timings and response sizes.

From `dashboard`:

```powershell
npm run typecheck
npm run build
npm run preview -- --host 127.0.0.1
```

For deployment, configure the web server to fall back to `index.html` for frontend paths, so direct profile URLs work. API routes must remain routed to FastAPI. CORS allows local Vite development and preview origins; configure explicit origins for other deployments. The local analytics service is not an authenticated public API.
