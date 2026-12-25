# Contributing

Setup is in the [README](README.md#try-it-with-the-sample). The sample database is enough for most changes. For a question or an idea, open an issue.

## Where things are

| To change | Go to |
| --- | --- |
| An API endpoint | `backend/app/routes/`, one file per area. Response shapes are in `backend/app/schemas/models.py` |
| A query or calculation | `backend/app/services/` |
| The assistant: planning, SQL checks, answers | `backend/app/services/agentic_rag.py` |
| The assistant when no model is available | `backend/app/routes/assistant.py` and `backend/app/services/assistant_tools.py` |
| Title search | `backend/app/services/title_retrieval.py` |
| Excel and CSV exports | `backend/app/services/paper_export.py` |
| A page | `dashboard/src/pages/`, with its address in `dashboard/src/App.tsx` |
| Calls from the dashboard to the API | `dashboard/src/api.ts` |
| Styles | `dashboard/src/styles/app.css`; colors and fonts in `dashboard/src/styles/tokens.css` |
| How the database is built | `scripts/`. `export_sample.py` writes the sample from a full database |
| Speed and quality measurements | `scripts/benchmarks/`, with results in `reports/` |
| The one-time title repair | `scripts/title_repair/`, explained in `docs/assistant/` |

## What a change affects

- **A response in `models.py`:** update the matching type in `dashboard/src/api.ts`. Nothing checks that the two agree.
- **A table in `scripts/parse_dblp.py` or `scripts/build_*.py`:** the routes that read it, the fixtures in `backend/tests/`, and the tables the assistant may read (`ASSISTANT_TABLES` and `DB_SCHEMA_PROMPT` in `agentic_rag.py`).
- **The sample in `data/sample/`:** the numbers checked in `.github/workflows/tests.yml`.
- **The database file:** the title search index is tied to its checksum. A changed file needs a new index.
- **A script's folder:** scripts find the project root from their own location, so update `parents[...]` when moving one.
- **Color:** in the dashboard a color always means a record type (`dashboard/src/lib/recordTypes.ts`). Everything else is grey. A new color needs a value for the light and the dark theme in `tokens.css`.

## Rules for data

Show only what is in DBLP or calculated from it. DBLP has no citation counts and no affiliations, so the project has none either.

## Testing

From the project root, without the full database:

```bash
python -m unittest backend.tests.test_api backend.tests.test_assistant_safety backend.tests.test_build_scripts backend.tests.test_candidate_extension backend.tests.test_title_repair
```

With the full database in `database/dblp.duckdb`:

```bash
python -m unittest backend.tests.test_trusted_boundary backend.tests.test_strategic_intelligence
```

Set `GROQ_API_KEY` to an empty value first if you do not want tests to use your model quota.

GitHub runs these tests, the dashboard tests and build and the README steps on every pull request. It cannot run the two that need the full database.

Dashboard, from `dashboard/`:

```bash
npm test
npm run build
```

The build also checks the types. For visual changes, open the pages you changed, at desktop and phone width.
