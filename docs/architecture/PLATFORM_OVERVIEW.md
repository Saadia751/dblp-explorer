# Architecture

How the parts fit together. [CONTRIBUTING.md](../../CONTRIBUTING.md) says which file to open for a given change, and [dashboard/README.md](../../dashboard/README.md) covers the pages and design.

```mermaid
flowchart TB
    xml[dblp.xml] --> parse[parse_dblp.py]
    parse --> collab[build_collaboration_tables.py] --> topics[build_intelligence_tables.py]
    topics --> db[(database/dblp.duckdb)]
    db -->|read-only| api[FastAPI, backend/app]
    api --> dash[React dashboard]
    api --> asst[Assistant]
    asst <-->|optional| llm[Groq or Ollama]
```

## Building the database

Three scripts run in order. `scripts/build_sample.py` runs the same three on the small file in `data/sample/`.

| Script | Tables |
| --- | --- |
| `parse_dblp.py` | `raw_publications`, `publications`, `authors`, `venues`, `publication_authors`, and yearly, author and venue counts |
| `build_collaboration_tables.py` | `author_collaboration` (each pair of coauthors with their number of papers), top authors, dataset totals |
| `build_intelligence_tables.py` | `topics`, `topic_keywords`, `publication_topics`, topics per author, venue and year, and `author_momentum` |

Two things are easy to miss:

- The row order of `publication_authors` is the published author order. The API sorts by it.
- Topics come from keywords in titles, listed in `build_intelligence_tables.py`. DBLP has no topics of its own.

The full database has 8,738,331 papers, 4,301,538 researchers, 21,224 venues and 32,498,462 pairs of coauthors.

## API

Every query goes through `backend/app/services/duckdb.py`, which opens the file read-only, keeps recent results in memory and stops queries that run too long. `DBLP_DB_PATH` selects another database file.

| Path | What it returns |
| --- | --- |
| `/api/overview` | Totals, and the last year DBLP has mostly finished collecting |
| `/api/publications/…` | Papers per year and type, paper search, one paper |
| `/api/authors/…` | Researcher lists, search, one researcher, similar researchers |
| `/api/venues/…` | Venue lists, growth, papers per year, one venue |
| `/api/topics/…` | Topics, papers per year, one topic |
| `/api/trends/…` | Decades, team sizes, authors per paper |
| `/api/collaboration`, `/api/network/stats`, `/api/bridge` | One researcher's network, totals for all pairs, the path between two people |
| `/api/data-quality` | How complete the records are, and how each score is calculated |
| `/api/assistant/…` | Questions, streamed answers, Excel and CSV exports |

While the API runs, http://127.0.0.1:8000/docs lists every endpoint with its parameters.

The last complete year is worked out from the data: a recent year counts as complete once it has at least 85% as many papers as the year before.

## Assistant

`backend/app/routes/assistant.py` receives the question.

1. Questions about citations, affiliations or influence are answered at once: DBLP does not have that data. No model sees them.
2. If a model is available, `agentic_rag.py` asks it for a plan: one SQL query, or a title search.
3. The SQL is parsed before it runs. Only a single `SELECT` on six tables is allowed, without access to files, settings or system tables, and with limits on time and rows.
4. The model writes the answer from the rows. The page shows the query and the records with it.
5. Without a model, or once its request limit is reached, fixed patterns answer counts, rankings, trends and coauthor questions. A question they do not cover gets a message saying so.

Title search (`title_retrieval.py`) combines keyword search with sentence embeddings. Its index belongs to one exact database file, checked by checksum, so other databases, including the sample, use a simpler search: titles that contain every word of the topic, newest first.

Excel and CSV exports of a paper list look up abstracts at OpenAlex and Semantic Scholar by title. Nothing else contacts those services.

## Not suitable for the open internet

The API has no accounts and no rate limits. It is meant to run on your own computer. A public deployment would need both, and a limit on how much of the Groq quota visitors can use.
