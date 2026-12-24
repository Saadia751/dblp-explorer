"""Build the coauthorship and summary tables the dashboard reads.

Run after parse_dblp.py. Creates author_collaboration, top_authors,
author_collaboration_dashboard, author_collaboration_dashboard_named and
dashboard_summary, replacing earlier versions of them.
"""
import os
from pathlib import Path
import time

import duckdb

DB_PATH = Path(os.environ.get("DBLP_DB_PATH", Path(__file__).resolve().parent.parent / "database" / "dblp.duckdb"))

STEPS = (
    ("author_collaboration", """
        SELECT a.author_id AS author1_id, b.author_id AS author2_id,
               COUNT(DISTINCT a.publication_id) AS weight
        FROM publication_authors a
        JOIN publication_authors b ON a.publication_id = b.publication_id AND a.author_id < b.author_id
        GROUP BY a.author_id, b.author_id
    """),
    ("top_authors", """
        SELECT author_id FROM author_stats ORDER BY publication_count DESC, author_id LIMIT 1000
    """),
    # Pairs of the 1,000 most published authors with at least three joint papers.
    ("author_collaboration_dashboard", """
        SELECT c.author1_id, c.author2_id, c.weight
        FROM author_collaboration c
        WHERE c.weight >= 3
          AND c.author1_id IN (SELECT author_id FROM top_authors)
          AND c.author2_id IN (SELECT author_id FROM top_authors)
    """),
    ("author_collaboration_dashboard_named", """
        SELECT a1.name AS author1, a2.name AS author2, c.weight
        FROM author_collaboration_dashboard c
        JOIN authors a1 ON c.author1_id = a1.author_id
        JOIN authors a2 ON c.author2_id = a2.author_id
    """),
    ("dashboard_summary", """
        SELECT (SELECT COUNT(*) FROM publications) AS total_publications,
               (SELECT COUNT(*) FROM authors) AS total_authors,
               (SELECT COUNT(*) FROM venues) AS total_venues,
               (SELECT MIN(year) FROM publications) AS first_year,
               (SELECT MAX(year) FROM publications) AS last_year
    """),
)


def build_collaboration_tables() -> None:
    with duckdb.connect(str(DB_PATH)) as con:
        for table, select in STEPS:
            started = time.perf_counter()
            con.execute(f"CREATE OR REPLACE TABLE {table} AS {select}")
            rows = con.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
            print(f"{table}: {rows:,} rows in {time.perf_counter() - started:.1f}s", flush=True)


if __name__ == "__main__":
    build_collaboration_tables()
