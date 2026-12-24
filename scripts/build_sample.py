"""Build database/dblp.duckdb from the small sample in data/sample, in under a minute.

It runs the same three scripts as the full build. Delete the database file
before building the full one.
"""
import gzip
import os
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SAMPLE = ROOT / "data" / "sample" / "dblp-sample.xml.gz"
DB_PATH = Path(os.environ.get("DBLP_DB_PATH", ROOT / "database" / "dblp.duckdb")).resolve()
STEPS = ("parse_dblp.py", "build_collaboration_tables.py", "build_intelligence_tables.py")


def build_sample() -> None:
    if DB_PATH.exists():
        sys.exit(f"{DB_PATH} already exists. Move or delete it first.")
    with tempfile.TemporaryDirectory() as folder:
        xml = Path(folder) / "dblp-sample.xml"
        xml.write_bytes(gzip.decompress(SAMPLE.read_bytes()))
        env = {**os.environ, "DBLP_XML_PATH": str(xml), "DBLP_DB_PATH": str(DB_PATH), "PYTHONIOENCODING": "utf-8"}
        for step in STEPS:
            subprocess.run([sys.executable, str(ROOT / "scripts" / step)], env=env, check=True)
    print(f"\nSample database ready: {DB_PATH}")


if __name__ == "__main__":
    build_sample()
