"""Build a tiny database from made-up DBLP XML with the real scripts, then read it through the API."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import duckdb
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.services.duckdb import clear_cache

ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = ('parse_dblp.py', 'build_collaboration_tables.py', 'build_intelligence_tables.py')


def article(number, title, authors, year):
    names = ''.join(f'<author>{name}</author>' for name in authors)
    return (f'<article key="journals/x/{number}"><title>{title}</title>{names}'
            f'<year>{year}</year><journal>Journal of Examples</journal></article>')


XML = '\n'.join((
    '<?xml version="1.0" encoding="ISO-8859-1"?>',
    '<!DOCTYPE dblp SYSTEM "dblp.dtd">',
    '<dblp>',
    article(1, 'An H<sub>2</sub>O model for <i>cloud computing</i>.', ['Jos&eacute; Sample', 'Ada Example'], 2010),
    article(2, 'Schr&ouml;dinger bridges in reinforcement learning.', ['Ada Example'], 2020),
    *(article(n, f'Reinforcement learning study {n}.', ['Jos&eacute; Sample', 'Ada Example'], 2021) for n in range(3, 13)),
    '</dblp>',
))


class BuildFromXml(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = TemporaryDirectory()
        root = Path(cls.temp.name)
        for folder in ('data', 'scripts'):
            (root / folder).mkdir()
        (root / 'data' / 'dblp.xml').write_text(XML, encoding='latin-1')
        shutil.copy(ROOT / 'data' / 'dblp.dtd', root / 'data')
        env = {key: value for key, value in os.environ.items() if key != 'DBLP_DB_PATH'}
        for script in SCRIPTS:
            shutil.copy(ROOT / 'scripts' / script, root / 'scripts')
            subprocess.run([sys.executable, str(root / 'scripts' / script)], check=True,
                           capture_output=True, cwd=root, env={**env, 'PYTHONUTF8': '1'})
        cls.database = root / 'database' / 'dblp.duckdb'

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def rows(self, sql):
        with duckdb.connect(str(self.database), read_only=True) as db:
            return db.execute(sql).fetchall()

    def test_markup_and_accents_survive_in_titles_and_names(self):
        titles = [row[0] for row in self.rows('SELECT title FROM publications ORDER BY publication_id LIMIT 2')]
        self.assertEqual(titles, ['An H2O model for cloud computing.', 'Schrödinger bridges in reinforcement learning.'])
        self.assertEqual(self.rows('SELECT name FROM authors ORDER BY name'), [('Ada Example',), ('José Sample',)])

    def test_sample_build_keeps_the_published_author_order(self):
        with TemporaryDirectory() as folder:
            database = Path(folder) / 'sample.duckdb'
            subprocess.run([sys.executable, str(ROOT / 'scripts' / 'build_sample.py')], check=True, capture_output=True,
                           env={**os.environ, 'DBLP_DB_PATH': str(database)})
            with duckdb.connect(str(database), read_only=True) as db:
                stored = dict(db.execute("""SELECT publication_id, string_agg(a.name, '|||' ORDER BY pa.rowid)
                    FROM publication_authors pa JOIN authors a USING (author_id) GROUP BY 1""").fetchall())
                published = dict(db.execute("SELECT id, authors FROM raw_publications WHERE authors <> ''").fetchall())
        self.assertGreater(len(published), 9000)
        self.assertEqual(stored, published)

    def test_derived_tables(self):
        self.assertEqual(self.rows('SELECT weight FROM author_collaboration'), [(11,)])
        self.assertEqual(self.rows('SELECT weight FROM author_collaboration_dashboard_named'), [(11,)])
        self.assertEqual(self.rows('SELECT * FROM dashboard_summary'), [(12, 2, 1, 2010, 2021)])

    def test_no_generated_tables(self):
        tables = {row[0] for row in self.rows('SELECT table_name FROM duckdb_tables()')}
        self.assertFalse(tables & {'publication_citations', 'author_impact_stats', 'institutions', 'author_institutions'})

    def test_every_page_loads_from_a_fresh_build(self):
        clear_cache()
        with patch.dict(os.environ, {'DBLP_DB_PATH': str(self.database)}), TestClient(app) as client:
            for url in ('/api/overview', '/api/publications/timeline', '/api/publications/types',
                        '/api/publications/search', '/api/publications/2', '/api/authors/catalog',
                        '/api/authors/1', '/api/authors/1/similar', '/api/authors/momentum',
                        '/api/venues/top', '/api/venues/1', '/api/topics', '/api/topics/5',
                        '/api/network/stats', '/api/collaboration?author_id=1', '/api/insights',
                        '/api/trends/decades', '/api/data-quality', '/api/search?q=learning'):
                with self.subTest(url=url):
                    response = client.get(url)
                    self.assertEqual(response.status_code, 200, response.text)
        clear_cache()


if __name__ == '__main__':
    unittest.main()
