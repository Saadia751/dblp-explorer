# DBLP Explorer

[![Tests](https://github.com/aliomar139/dblp-explorer/actions/workflows/tests.yml/badge.svg)](https://github.com/aliomar139/dblp-explorer/actions/workflows/tests.yml)

Explore 8.7 million computer science papers from [DBLP](https://dblp.org) on your own computer: trends, venues, researchers and who writes with whom.

![Searching for a researcher, opening their profile and then their coauthor network](docs/images/demo.gif)

## Try it with the sample

You need Python 3.11 or newer, and Node.js 20.19+ or 22.12+.

```bash
git clone https://github.com/aliomar139/dblp-explorer.git
cd dblp-explorer
python -m venv venv
source venv/bin/activate        # Windows PowerShell: .\venv\Scripts\Activate.ps1
pip install -r requirements.txt
python scripts/build_sample.py
uvicorn backend.app.main:app --port 8000
```

In a second terminal:

```bash
cd dblp-explorer/dashboard
npm install
npm run dev
```

Open http://localhost:5173.

The sample has 9,474 real DBLP records: every paper from VLDB, PVLDB, CIDR and SOSP, plus some theses and books. Every page works with it, but its counts are much lower than the real ones. The demo above uses the full database.

## What you can do

- See papers per year by type, team sizes, and how decades compare.
- Search papers, researchers, venues and topics from one box.
- Open a researcher to see their papers per year, closest coauthors and main venues.
- Follow the coauthor network from person to person, and filter it by year or by papers written together.
- Compare how venues and topics grow.
- Save papers and people to a board, and export tables as CSV and the network as SVG.
- Ask questions in plain language, such as "How many papers did Michael Stonebraker publish?" The answer shows the query and the records behind it.

| Researcher | Coauthor network |
| --- | --- |
| ![A researcher's papers per year, newest papers and closest coauthors](docs/images/researcher.png) | ![The coauthors of one researcher, drawn as a network](docs/images/network.png) |

There is a dark theme too.

## Use all of DBLP

The full database takes 3.2 GB, and `dblp.xml` needs several GB more while you build it.

1. If you built the sample, delete `database/dblp.duckdb`.
2. Download `dblp.xml.gz` from [dblp.org/xml](https://dblp.org/xml/) and unpack it to `data/dblp.xml`.
3. Run:

```bash
python scripts/parse_dblp.py
python scripts/build_collaboration_tables.py
python scripts/build_intelligence_tables.py
```

## The assistant

Without any setup the assistant answers a fixed set of questions: counts, rankings, trends and coauthors.

For questions in your own words, copy `.env.example` to `.env` and add a [Groq](https://console.groq.com) API key. The model writes a SQL query, the backend checks that it only reads six DBLP tables, and the answer is written from the result. Your question and the matching records are sent to Groq. Its free plan allowed 100 requests a day when this was written, which is about 50 questions. After that the assistant goes back to the fixed set.

Exporting a list of papers from the assistant also looks up their abstracts at OpenAlex and Semantic Scholar by title.

To keep questions on your computer, use [Ollama](https://ollama.com) instead: `ollama pull qwen2.5-coder:7b`.

## How it works

```mermaid
flowchart LR
    xml[dblp.xml] --> build[Python scripts] --> db[(DuckDB file)]
    db --> api[FastAPI]
    api --> ui[React dashboard]
    api <--> model[Groq or Ollama, optional]
```

The API opens the database read-only. [The architecture notes](docs/architecture/PLATFORM_OVERVIEW.md) describe the tables, the API and the assistant.

## Limits

- DBLP has no citation counts, affiliations or abstracts. The project does not show or estimate them, and the assistant says so when asked.
- Topics are matched from words in paper titles. Most papers match none, and some matches are wrong.
- DBLP tells people with the same name apart by a number, but not always. One entry can mix several people.
- DBLP adds papers for years after they appear, so the newest years are incomplete. The charts mark them or leave them out.
- "Papers about ..." questions search by meaning and keywords only with the author's own database file, because the search index is tied to it. With the sample or a database you build, they find titles that contain every word of the topic.
- A model can write a wrong query. Check the query shown under the answer.
- Tested on Windows and, through GitHub Actions, on Ubuntu. Not tested on macOS.

On [DBLP-QA](https://ceur-ws.org/Vol-4187/short-06.pdf), 50 questions about what papers say, the title search put the right paper first for 9. The authors' own system, which also searches abstracts, did so for 44. [The report](reports/dblp_qa_benchmark_comparison.md) explains why.

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) explains where things are and how to run the tests. Report security problems as described in [SECURITY.md](SECURITY.md).

## License and data

The code is under the [MIT license](LICENSE). DBLP publishes its data under [CC0 1.0](https://dblp.org/xml/README.txt). This project is not affiliated with DBLP.

The DBLP-QA questions come from:

> A. Neekhra, M. Nilles, R. Schenkel. *RAGScholar & DBLP-QA: Explainable Retrieval Augmented Scientific QA on dblp with Source-Attributed Answers and a Benchmark Dataset.* SCOLIA 2026, CEUR Workshop Proceedings, vol. 4187, pp. 62-70. [ceur-ws.org/Vol-4187/short-06.pdf](https://ceur-ws.org/Vol-4187/short-06.pdf) (CC BY 4.0)
