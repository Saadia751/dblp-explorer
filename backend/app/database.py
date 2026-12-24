import duckdb
import os
from pathlib import Path


DB_PATH = (
    Path(__file__)
    .resolve()
    .parent
    .parent
    .parent
    / "database"
    / "dblp.duckdb"
)


def get_connection():
    """Open the database read-only, with DuckDB's access to other files switched off."""
    db = duckdb.connect(
        os.environ.get('DBLP_DB_PATH', str(DB_PATH)),
        read_only=True
    )
    try:
        # Set after connecting, not through config=, because DuckDB refuses a second
        # connection to an open database when the two configurations differ.
        db.execute("SET enable_external_access=false")
        db.execute("SET python_enable_replacements=false")
    except Exception:
        db.close()
        raise
    return db
