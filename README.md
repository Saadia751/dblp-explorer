# DBLP Research Intelligence Platform

A high-performance research intelligence platform and local agentic discovery assistant for the DBLP computer science bibliography (over 8.7M publications).

## 🌟 Key Highlights

- **Hybrid Agentic RAG:** Dual-tier natural language research assistant powered by high-speed cloud inference (Groq `qwen/qwen3.8-27b`, ~400+ tokens/s) with seamless automatic fallback to local Ollama (`qwen2.5-coder:7b`) on CPU when offline.
- **Text-to-SQL & Self-Correction:** Schema-aware query planner generating safe read-only DuckDB SQL with automated self-correction loops.
- **Hybrid Retrieval:** Dense semantic retrieval (MiniLM embeddings + Faiss HNSW index) combined with lexical search across 8.73M publication titles.
- **Deep Analytics Engine:** High-performance DuckDB analytics spanning publications, authors, venues, topics, and coauthorship.
- **Interactive UI:** Modern React + TypeScript + Vite frontend with rich data visualizations (D3, Recharts), graph exploration, and verified calculation provenance.

## 🏗️ Architecture

```
DBLP_Project/
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI application entrypoint
│   │   ├── routes/             # REST API endpoints (assistant, authors, trends, etc.)
│   │   ├── services/           # Agentic RAG, DuckDB services, hybrid retrieval
│   │   └── schemas/            # Pydantic models & response contracts
│   └── tests/                  # API test suites and verification scripts
├── dashboard/                  # React + TypeScript + Vite frontend application
│   ├── src/
│   │   ├── pages/              # Platform dashboard views
│   │   ├── components/         # UI components & charts
│   │   └── api.ts              # Backend API client
├── data/                       # DBLP raw dataset definitions & benchmark samples
├── database/                   # DuckDB database configuration & manifests
├── docs/                       # Technical specs and architecture reviews
├── reports/                    # Benchmarks & validation reports
└── scripts/                    # Database and search index builders
    ├── benchmarks/             # Speed and quality measurements
    └── title_repair/           # One-time repair of cut-off titles, with its checks
```

## 🚀 Quick Start

The database is not in this repository. You build it from the public DBLP file, which needs several GB of free disk space.

### 1. Install the backend

Needs Python 3.11 or newer (tested with 3.12) and Node.js 20.19+ or 22.12+ (tested with 24).

```bash
python -m venv venv
source venv/bin/activate        # Windows PowerShell: .\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 2. Build the database

Download `dblp.xml.gz` from [dblp.org/xml](https://dblp.org/xml/) and unpack it to `data/dblp.xml`. Then run:

```bash
python scripts/parse_dblp.py
python scripts/build_collaboration_tables.py
python scripts/build_intelligence_tables.py
```

### 3. Start the API and the dashboard

```bash
uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

In a second terminal:

```bash
cd dashboard
npm install
npm run dev
```

Open http://localhost:5173.

### 4. Agentic Assistant Configuration
* **High-Speed Cloud Inference (Recommended):** Copy `.env.example` to `.env` and add your [Groq](https://console.groq.com) API key:
  ```bash
  GROQ_API_KEY=gsk_...
  GROQ_MODEL=qwen/qwen3.8-27b
  ```
* **Offline Local Fallback:** Ensure [Ollama](https://ollama.ai) is running locally if you want offline CPU execution:
  ```bash
  ollama run qwen2.5-coder:7b
  ```
  *(The system automatically routes to local Ollama if offline or if the cloud API is unreachable).*

The assistant's meaning-based title search currently works only with the author's original database file, because the index is tied to that file's checksum. With a database you build yourself, the dashboard and the assistant's counts, rankings and coauthor questions work, but title search does not.

## Data limits

- DBLP has no citation counts, affiliations, or abstracts in its records. The dashboard shows none, and the assistant refuses questions about citations and affiliations.
- Topics are matched from keywords in paper titles, so many papers have no topic.
- People who share a name can appear as one researcher.

## Tests

```bash
python -m unittest backend.tests.test_api backend.tests.test_assistant_safety backend.tests.test_build_scripts
```

These use small made-up databases. [CONTRIBUTING.md](CONTRIBUTING.md) lists the other tests and explains where things are.

## Reference

The title search is measured on DBLP-QA, a set of 50 questions from:

> A. Neekhra, M. Nilles, R. Schenkel. *RAGScholar & DBLP-QA: Explainable Retrieval Augmented Scientific QA on dblp with Source-Attributed Answers and a Benchmark Dataset.* SCOLIA 2026, CEUR Workshop Proceedings, vol. 4187, pp. 62–70. [ceur-ws.org/Vol-4187/short-06.pdf](https://ceur-ws.org/Vol-4187/short-06.pdf) (CC BY 4.0)

Results: [reports/RAG_PROGRESS_REPORT.md](reports/RAG_PROGRESS_REPORT.md).

## 🛡️ License
[MIT](LICENSE)
