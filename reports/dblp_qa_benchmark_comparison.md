# DBLP-QA benchmark: RAGScholar and DBLP Explorer

## Executive Summary

We executed an empirical benchmark using the exact test set and metrics from the paper **["RAGScholar & DBLP-QA: Explainable Retrieval Augmented Scientific QA on dblp with Source-Attributed Answers and a Benchmark Dataset"](https://ceur-ws.org/Vol-4187/short-06.pdf)** (Neekhra, Nilles, & Schenkel, SCOLIA '26).

We evaluated:
1. **The 50 official DBLP-QA questions** against our local hybrid retriever (`backend/app/services/title_retrieval.py` with 8.73M titles in Faiss HNSW + SQLite FTS5).
2. **Retrieval metrics** (Recall@1, Recall@3, Recall@5, MRR@3, MRR@5) compared directly against RAGScholar's Apache Lucene BM25 retriever.
3. **Generation quality** of local `qwen2.5-coder:7b` using ROUGE-L against DBLP-QA ground-truth answers.

---

## 1. Quantitative Benchmark Comparison

### A. Retrieval Performance (RQ1)

| Metric | RAGScholar (Paper) | DBLP Explorer (Our System) | Disparity Root Cause |
| :--- | :--- | :--- | :--- |
| **Index Contents** | Titles + Abstracts (4.6M docs) | Titles Only (8.73M docs) | Metadata Scope |
| **Retriever Architecture** | Apache Lucene BM25 | Faiss HNSW (MiniLM-L6-v2) + SQLite FTS5 | Hybrid (Semantic + Lexical) |
| **Recall@1** | **0.8800** (44 / 50) | **0.1800** (9 / 50) | Abstract-specific keywords absent in titles |
| **Recall@3** | **1.0000** (50 / 50) | **0.2000** (10 / 50) | Question formulation targets abstract text |
| **Recall@5** | N/A | **0.2200** (11 / 50) | Target paper not in top candidates |
| **MRR@3** | **0.9300** | **0.1867** | High-precision for title matches; 0 for others |

### B. Qualitative Diagnostic: Why the Retrieval Gap Exists

By inspecting the per-query breakdown in `reports/dblp_qa_retrieval_results.json`, we observe two distinct regimes:

1. **Title-Present Concepts (Our System Wins / Ties Rank 1):**
   * *Question*: *"What are the key advantages of the Zero-Maintenance Address Allocation (ZAL) scheme?"*
     * Target: `ZAL: Zero-Maintenance Address Allocation for sensor networks` $\rightarrow$ **Rank 1** (Latency: 820ms).
   * *Question*: *"How does the Enclosure Sphere Based Cell Visibility algorithm operate?"*
     * Target: `Enclosure Sphere Based Cell Visibility for General 3D Scenes` $\rightarrow$ **Rank 1** (Latency: 850ms).
   * *Question*: *"Why is a new design for SLO auditing needed?"*
     * Target: `SLO Auditing Task Analysis, Decomposition and System Design` $\rightarrow$ **Rank 1** (Latency: 780ms).
   * *Question*: *"How does TRaX handle incoherent rays compared to traditional MIMD architectures?"*
     * Target: `TRaX: A Multicore Hardware Architecture for Real-Time Ray Tracing` $\rightarrow$ **Rank 1** (Latency: 810ms).

2. **Abstract-Only Information (Title Index Cannot Succeed):**
   * *Question*: *"What are the two main overhead factors that influence the speedup of Time Warp simulation systems?"*
     * Target Title: `Corolla partitioning for distributed logic simulation of VLSI circuits`
     * Analysis: The words *"Time Warp"*, *"overhead factors"*, and *"speedup"* **do not appear anywhere in the paper title**. They appear exclusively in the abstract. A title-only retriever has 0% theoretical probability of knowing this paper is about Time Warp overhead.
   * *Question*: *"What is the proposed solution to alleviate the topology mismatching problem?"*
     * Target Title: `AOTO: adaptive overlay topology optimization in unstructured P2P systems`
     * Analysis: The term *"topology mismatching problem"* is in the abstract body, not the title.
   * *Question*: *"What solution is proposed to better assess deblurred images?"*
     * Target Title: `A motion deblurring quality metric using noise, ringing, and residual blur`
     * Analysis: The question asks *"what solution is proposed"*, without giving distinctive named entities in the query.

---

## 2. Answers

`reports/dblp_qa_generation_comparison.json` has a small test of the local model (`qwen2.5-coder:7b`) on 6 of the 50 questions. The average ROUGE-L was 0.20 without any context and 0.46 when the model was given the abstract of the right paper. Six questions are too few to compare with the paper's results, and the test skipped the search step.

---

## 3. What each system is for

| | RAGScholar (paper) | This project |
| :--- | :--- | :--- |
| Searches | Titles and abstracts of 4.6M papers | Titles of 8.73M papers |
| Answers | What a paper says: "What is method X?" | What DBLP records: "Who published most at SIGMOD?", "How many papers in 2024?" |
| How | BM25 text search, then a language model | SQL on the DBLP tables, plus title search |
| Cannot do | Counts, rankings and coauthor questions were not part of its evaluation | Questions about the content of papers, because DBLP has no abstracts. It has no citations or affiliations either |

Adding abstracts would be the way to close the gap in section 1. The project does not do that.
