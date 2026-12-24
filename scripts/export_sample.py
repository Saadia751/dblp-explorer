"""Write data/sample/dblp-sample.xml.gz from a full database.

The sample is every paper of a few database and systems venues, whole, so that
coauthors and yearly counts within them are real, plus some theses and books.
"""
import gzip
import os
from pathlib import Path
from xml.sax.saxutils import escape, quoteattr

import duckdb

ROOT = Path(__file__).resolve().parent.parent
DB_PATH = Path(os.environ.get("DBLP_DB_PATH", ROOT / "database" / "dblp.duckdb"))
SAMPLE = ROOT / "data" / "sample" / "dblp-sample.xml.gz"

VENUES = ("VLDB", "Proc. VLDB Endow.", "CIDR", "SOSP")
OTHERS = {"phdthesis": 200, "book": 100, "incollection": 100}


def export_sample() -> None:
    with duckdb.connect(str(DB_PATH), read_only=True) as con:
        chosen = [row[0] for row in con.execute(
            "SELECT publication_id FROM publications JOIN venues v USING (venue_id) WHERE v.name IN (SELECT unnest(?))",
            [list(VENUES)]).fetchall()]
        for kind, count in OTHERS.items():
            # Ordering by a hash spreads the choice over all years and gives the same records every time.
            chosen += [row[0] for row in con.execute(
                "SELECT publication_id FROM publications WHERE type = ? AND year IS NOT NULL ORDER BY md5(db_key) LIMIT ?",
                [kind, count]).fetchall()]
        rows = con.execute("""
            SELECT p.type, p.db_key, p.title, p.year, v.name,
                   list(a.name ORDER BY pa.rowid) FILTER (WHERE a.name IS NOT NULL)
            FROM publications p
            LEFT JOIN venues v USING (venue_id)
            LEFT JOIN publication_authors pa USING (publication_id)
            LEFT JOIN authors a USING (author_id)
            WHERE p.publication_id IN (SELECT unnest(?))
            GROUP BY ALL ORDER BY p.db_key
        """, [chosen]).fetchall()

    lines = ['<?xml version="1.0" encoding="UTF-8"?>', "<dblp>"]
    for kind, key, title, year, venue, authors in rows:
        names = "".join(f"<author>{escape(name)}</author>" for name in authors or [])
        place = "journal" if kind == "article" else "booktitle"
        lines.append(f"<{kind} key={quoteattr(key)}>{names}<title>{escape(title or '')}</title>"
                     + (f"<year>{year}</year>" if year else "")
                     + (f"<{place}>{escape(venue)}</{place}>" if venue else "") + f"</{kind}>")
    lines.append("</dblp>\n")
    SAMPLE.parent.mkdir(parents=True, exist_ok=True)
    # A fixed time in the header keeps the file identical when the records are.
    SAMPLE.write_bytes(gzip.compress("\n".join(lines).encode("utf-8"), 9, mtime=0))
    print(f"{len(rows):,} records, {SAMPLE.stat().st_size / 1e6:.1f} MB: {SAMPLE}")


if __name__ == "__main__":
    export_sample()
