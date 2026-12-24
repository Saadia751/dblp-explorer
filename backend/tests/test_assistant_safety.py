"""The assistant runs model-written SQL, so these tests treat that SQL as hostile.

They need no database download, model or network.
"""
import csv
import io
import json
import os
import unittest
import urllib.error
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

import duckdb
import httpx2
import openai
import openpyxl
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.routes.assistant import _missing_data_answer
from backend.app.services import abstract_service, agentic_rag, assistant_tools, paper_export
from backend.app.services.agentic_rag import execute_safe_sql
from backend.app.services.year_filters import parse_year_filter, strip_year_filter

SECRET = 'dummy-file-content'


class AssistantSql(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = TemporaryDirectory()
        root = Path(cls.temp.name)
        cls.file = (root / 'private.csv').as_posix()
        Path(cls.file).write_text(f'content\n{SECRET}\n', encoding='utf-8')
        database = root / 'fixture.duckdb'
        with duckdb.connect(str(database)) as db:
            db.execute('CREATE TABLE publications(publication_id BIGINT, title VARCHAR, year INT)')
            db.execute("INSERT INTO publications VALUES (1, 'Load Balancing; a Call to Update', 2020), (2, 'Other', 2021)")
            db.execute('CREATE TABLE publication_citations(publication_id BIGINT, citations INT)')
            db.execute('INSERT INTO publication_citations VALUES (1, 999)')
            db.execute('CREATE VIEW cited AS SELECT * FROM publication_citations')
        cls.env = patch.dict(os.environ, {'DBLP_DB_PATH': str(database)})
        cls.env.start()

    @classmethod
    def tearDownClass(cls):
        cls.env.stop()
        cls.temp.cleanup()

    def assert_blocked(self, sql):
        with self.subTest(sql=sql):
            rows, error = execute_safe_sql(sql)
            self.assertEqual(rows, [])
            self.assertTrue(error)
            self.assertNotIn(SECRET, error)

    def test_writes_inside_with_are_rejected_before_running(self):
        for write in ('DELETE FROM publications RETURNING *', "COPY publications TO 'x.csv'",
                      'INSERT INTO publications(publication_id) VALUES (3) RETURNING *',
                      'UPDATE publications SET year = 1 RETURNING *'):
            with self.subTest(write=write):
                self.assertEqual(execute_safe_sql(f'WITH changed AS ({write}) SELECT 1'),
                                 ([], 'Only a single read-only SELECT statement is permitted.'))
        rows, error = execute_safe_sql('WITH RECURSIVE n AS (SELECT 1 AS i UNION ALL SELECT i + 1 FROM n WHERE i < 3) SELECT i FROM n')
        self.assertIsNone(error)
        self.assertEqual(len(rows), 3)

    def test_files_cannot_be_read(self):
        for sql in (
            f"SELECT content FROM read_text('{self.file}')",
            f"SELECT * FROM read_blob('{self.file}')",
            f"SELECT * FROM read_csv('{self.file}')",
            f"SELECT * FROM read_ndjson('{self.file}')",
            f"SELECT * FROM sniff_csv('{self.file}')",
            f"SELECT * FROM '{self.file}'",
            f"SELECT (SELECT max(content) FROM read_text('{self.file}')) FROM publications",
            "SELECT * FROM glob('*')",
        ):
            self.assert_blocked(sql)

    def test_only_dblp_tables_can_be_read(self):
        for sql in (
            'SELECT * FROM publication_citations',
            'SELECT * FROM main.publication_citations',
            'SELECT * FROM cited',
            'SELECT (SELECT max(citations) FROM publication_citations) FROM publications',
            'WITH x AS (SELECT * FROM publication_citations) SELECT * FROM x',
            "SELECT * FROM query('SELECT * FROM publication_citations')",
            'SELECT * FROM duckdb_settings()',
            'SELECT * FROM information_schema.tables',
            'SELECT * FROM "sqlite_master"',
            "SELECT * FROM query('SELECT name, value FROM duckdb_settings()')",
            "SELECT $$'$$ AS q, name, value FROM duckdb_settings() WHERE 'a'='a'",
            'SELECT * FROM pg_settings',
            'SELECT * FROM (WITH pg_settings AS (SELECT 1) SELECT 1), pg_settings',
            "SELECT current_setting('threads')",
            'SELECT * FROM (SHOW TABLES)',
        ):
            self.assert_blocked(sql)

    def test_only_one_select_can_run(self):
        for sql in (
            'DROP TABLE publications',
            'SELECT 1; SELECT 2',
            "COPY publications TO 'out.csv'",
            'SET enable_external_access=true',
            "ATTACH 'other.duckdb'",
            '',
        ):
            self.assert_blocked(sql)

    def test_normal_questions_still_work(self):
        for sql, expected in (
            ('SELECT COUNT(*) AS n FROM publications WHERE year = 2020;', [{'n': 1}]),
            ('WITH p AS (SELECT * FROM publications) SELECT title FROM p WHERE year = 2021', [{'title': 'Other'}]),
            ('SELECT year FROM publications ORDER BY year DESC LIMIT 1 -- newest', [{'year': 2021}]),
            # SQL keywords and semicolons inside a title are data, not commands.
            ("SELECT year FROM publications WHERE title ILIKE '%load balancing; a call%'", [{'year': 2020}]),
        ):
            with self.subTest(sql=sql):
                rows, error = execute_safe_sql(sql)
                self.assertIsNone(error)
                self.assertEqual(rows, expected)


class MissingData(unittest.TestCase):
    def test_questions_dblp_cannot_answer_are_refused(self):
        for question, status in {
            "What is Kassem Danach's most cited publication?": 'unavailable',
            'Which author has the highest h-index?': 'unavailable',
            'most cited papers about graphs': 'unavailable',
            'Which papers about deep learning have the most citations?': 'unavailable',
            'papers about robotics from Stanford University': 'unavailable',
            'Where does Geoffrey Hinton work?': 'unavailable',
            'What is the affiliation of Geoffrey Hinton?': 'unavailable',
            'Which institutions dominate quantum computing?': 'unavailable',
            'Who are the most influential researchers?': 'ambiguous',
        }.items():
            with self.subTest(question=question):
                self.assertEqual(_missing_data_answer(question).status, status)

    def test_similar_words_in_a_topic_or_title_are_not_refused(self):
        for question in (
            'Find papers about citation recommendation',
            'papers about universities and citations',
            'Who wrote "Most Cited Institutions in Computing"?',
            'How does dropout work?',
            'Find papers on university timetabling',
            'What methods work at scale?',
            'How many papers about citations are there?',
            'How many papers were published in 2020?',
            'Who are the top authors by publication count?',
        ):
            with self.subTest(question=question):
                self.assertIsNone(_missing_data_answer(question))

    def test_refusal_happens_before_any_model_call(self):
        question = {'query': 'Who is the most cited author?'}
        with patch('backend.app.routes.assistant.is_ollama_ready', return_value=True), \
             patch('backend.app.routes.assistant.ask_agentic_rag', side_effect=AssertionError), \
             patch('backend.app.routes.assistant.stream_agentic_rag', side_effect=AssertionError), \
             TestClient(app) as client:
            self.assertEqual(client.post('/api/assistant/query', json=question).json()['status'], 'unavailable')
            body = client.post('/api/assistant/query/stream', json=question).text
        events = [json.loads(line[6:]) for line in body.splitlines() if line.startswith('data: ')]
        self.assertEqual([event['type'] for event in events], ['init', 'token', 'done'])
        self.assertEqual(events[0]['status'], 'unavailable')
        self.assertIn('Citation data is not part', events[1]['token'])


class YearLimits(unittest.TestCase):
    def test_hyphenated_ranges_keep_both_years(self):
        for text in ('graph coloring from 2010-2015', 'graph coloring between 2010 – 2015', 'graph coloring from 2010 to 2015'):
            with self.subTest(text=text):
                parsed, _ = parse_year_filter(text)
                self.assertEqual((parsed['year_from'], parsed['year_to']), (2010, 2015))
                self.assertEqual(strip_year_filter(text), 'graph coloring')

    def test_export_keeps_the_years_and_a_topic_is_required(self):
        question = 'all papers on graph coloring from 2010-2015'
        years, _ = parse_year_filter(question)
        is_all, topic, export = agentic_rag._all_papers_plan(question, years)
        self.assertTrue(is_all)
        self.assertEqual(topic, 'graph coloring')
        self.assertEqual(parse_year_filter(agentic_rag._extract_all_papers_topic(export))[0]['year_to'], 2015)
        question = 'Show all papers published after 2020'
        self.assertFalse(agentic_rag._all_papers_plan(question, parse_year_filter(question)[0])[0])

    def test_keyword_index_answers_when_the_vector_index_is_missing(self):
        found = [{'publication_id': n, 'year': year} for n, year in enumerate((2019, 2021, None))]
        with patch.object(agentic_rag, 'search_titles', side_effect=agentic_rag.TitleIndexUnavailable), \
             patch.object(agentic_rag, '_fast_search_titles', return_value=found):
            rows = agentic_rag._title_candidates('graphs', {'year_from': 2020, 'year_to': None})
        self.assertEqual([row['publication_id'] for row in rows], [1])


class TitleWordSearch(unittest.TestCase):
    """Databases other than the indexed one, such as the sample, have no title index."""

    def test_topics_are_found_without_the_title_index(self):
        titles = [('Query Plan Optimization in Practice', 1999), ('Optimizing a query', 2001),
                  ('Optimization of queries', 2005), ('Subquery plan optimization', 2010),
                  ('Query optimization, revisited', 2020), (None, 2021)]
        with TemporaryDirectory() as folder:
            database = Path(folder) / 'words.duckdb'
            with duckdb.connect(str(database)) as db:
                db.execute('CREATE TABLE publications(publication_id BIGINT, title VARCHAR, year INT, db_key VARCHAR, type VARCHAR, venue_id BIGINT)')
                db.executemany("INSERT INTO publications VALUES (?, ?, ?, 'k', 'article', 1)",
                               [(n, title, year) for n, (title, year) in enumerate(titles)])
            missing = agentic_rag.TitleIndexUnavailable
            with patch.dict(os.environ, {'DBLP_DB_PATH': str(database)}), \
                 patch.object(assistant_tools, 'search_titles', side_effect=missing), \
                 patch.object(agentic_rag, 'search_titles', side_effect=missing), \
                 patch.object(agentic_rag, '_fast_search_titles', return_value=[]):
                built_in = assistant_tools.title_search('papers about query optimization')
                recent = assistant_tools.title_search('query optimization', 8, {'year_from': 2000, 'year_to': None})
                nothing = assistant_tools.title_search("x' OR 1=1 --")
                model = agentic_rag._title_candidates('query optimization')
                model_recent = agentic_rag._title_candidates('query optimization', {'year_from': 2000, 'year_to': None})
        ids = lambda rows: [row['publication_id'] for row in rows]
        self.assertEqual(ids(built_in.row['matches']), [4, 0])
        self.assertEqual(built_in.filters['query_mode'], 'title words')
        self.assertEqual(ids(recent.row['matches']), [4])
        self.assertEqual(nothing.row['matches'], [])
        self.assertEqual(ids(model), [4, 0])
        self.assertEqual(ids(model_recent), [4])


class TopicKeywords(unittest.TestCase):
    def test_keywords_are_literal_text(self):
        titles = ['Modern C++ Design', 'Plain C design', 'Learning at 100% recall', 'Learning at 1000 recall', None, ' ']
        with TemporaryDirectory() as folder:
            database = Path(folder) / 'topics.duckdb'
            with duckdb.connect(str(database)) as db:
                db.execute('CREATE TABLE topics(topic_id BIGINT, topic_name VARCHAR)')
                db.execute("INSERT INTO topics VALUES (1, 'Special')")
                db.execute('CREATE TABLE topic_keywords(topic_id BIGINT, keyword VARCHAR)')
                db.execute("INSERT INTO topic_keywords VALUES (1, 'C++'), (1, '100% r')")
                db.execute('CREATE TABLE publications(publication_id BIGINT, title VARCHAR, year INT, db_key VARCHAR, type VARCHAR, venue_id BIGINT)')
                db.executemany("INSERT INTO publications VALUES (?, ?, 2020, 'k', 'article', 1)", list(enumerate(titles)))
            with patch.dict(os.environ, {'DBLP_DB_PATH': str(database)}):
                found = assistant_tools.title_classification('special')[0].row
        self.assertEqual(found['publication_count'], 2)
        self.assertEqual([row['publication_id'] for row in found['sample_publications']], [0, 2])


class Abstracts(unittest.TestCase):
    """The lookup services return similar papers, so an unchecked first result can be another paper."""
    def setUp(self):
        self.temp = TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(self.temp.cleanup)
        for change in (patch.object(abstract_service, 'CACHE_DB_PATH', Path(self.temp.name) / 'cache.sqlite'),
                       patch.object(abstract_service, '_paused_until', {})):
            change.start()
            self.addCleanup(change.stop)

    def reply(self, *works):
        text = 'This abstract is long enough to be accepted by the service'
        words = {word: [n] for n, word in enumerate(text.split())}
        body = json.dumps({'results': [dict(title=title, publication_year=year, abstract_inverted_index=words)
                                       for title, year in works]}).encode()
        return patch.object(abstract_service.urllib.request, 'urlopen', side_effect=lambda *a, **k: BytesIO(body))

    def test_only_the_same_paper_is_accepted(self):
        for found, year, accepted in (('Trust Labels: a Study', 2024, True), ('Trust <i>Labels</i> - A study.', 2023, True),
                                      ('Trust Labels in Practice', 2024, False), ('Trust labels: a study', 2009, False)):
            with self.subTest(found=found, year=year), self.reply((found, year)):
                self.assertEqual(bool(abstract_service.fetch_from_openalex('Trust Labels: A Study.', year=2024)), accepted)

    def test_abstracts_saved_without_a_check_are_not_shown(self):
        abstract_service.save_cached_abstract('old', 'T', 'Text of another paper', source='openalex')
        self.assertIsNone(abstract_service.get_cached_abstract(db_key='old'))
        abstract_service.save_cached_abstract('old', 'T', 'Right text')
        self.assertEqual(abstract_service.get_cached_abstract(db_key='old'), 'Right text')

    def test_lookups_stop_when_a_service_is_over_quota(self):
        refused = urllib.error.HTTPError('u', 429, 'Too many', {'Retry-After': '900'}, None)
        papers = [dict(db_key=str(n), title=f'Paper number {n}', year=2020) for n in range(20)]
        with patch.object(abstract_service.urllib.request, 'urlopen', side_effect=refused) as calls:
            self.assertEqual(abstract_service.get_or_fetch_abstracts_batch(papers, max_workers=1), {})
        self.assertEqual(calls.call_count, 2)  # one per service

    def test_export_size_is_limited(self):
        client = TestClient(app)
        for path in ('export-catalog', 'export-csv', 'export-excel'):
            self.assertEqual(client.get(f'/api/assistant/{path}?query=graphs&limit=501').status_code, 422)
        self.assertEqual(client.post('/api/assistant/export-catalog', json={'publication_ids': [1], 'limit': 501}).status_code, 422)


class AnswerContext(unittest.TestCase):
    def test_answer_step_sees_the_query_behind_a_bare_count(self):
        sql = 'SELECT COUNT(*) FROM publications WHERE year = 2020'
        sent = []

        def fake_llm(messages, **kwargs):
            sent.append(messages[-1]['content'])
            text = json.dumps({'action': 'sql', 'sql': sql}) if len(sent) == 1 else 'ok'
            message = type('Message', (), {'content': text})
            return type('Reply', (), {'choices': [type('Choice', (), {'message': message})]})

        with patch.object(agentic_rag, 'is_agentic_rag_ready', return_value=True), \
             patch.object(agentic_rag, 'call_rag_llm', fake_llm), \
             patch.object(agentic_rag, 'execute_safe_sql', return_value=([{'count_star()': 7}], None)):
            agentic_rag.ask_agentic_rag('How many papers in 2020?')
        self.assertEqual(json.loads(sent[1])['executed_sql'], sql)

    def test_title_search_results_are_not_presented_as_a_count(self):
        payload = agentic_rag._evidence_payload('question', [{'title': 'A'}] * 10, [])
        self.assertIn('unknown', payload['search_note'])

    def test_answer_step_knows_a_list_was_cut(self):
        with TemporaryDirectory() as folder:
            database = Path(folder) / 'many.duckdb'
            with duckdb.connect(str(database)) as db:
                db.execute('CREATE TABLE publications AS SELECT range AS publication_id, 2021 AS year FROM range(100)')
            with patch.dict(os.environ, {'DBLP_DB_PATH': str(database)}):
                for sql, shown, total in (
                    ('SELECT publication_id FROM publications WHERE year > 2020 ORDER BY year DESC LIMIT 20', 8, 100),
                    ('WITH p AS (SELECT * FROM publications) SELECT publication_id FROM p LIMIT 5 -- note', 5, 100),
                    ('SELECT publication_id FROM publications', 8, 100),
                    ('SELECT publication_id FROM publications WHERE publication_id < 3 LIMIT 20', 3, 3),
                    # A ranking's total would count groups, not papers, so it is left out.
                    ('SELECT publication_id, COUNT(*) AS n FROM publications GROUP BY 1 ORDER BY n DESC LIMIT 5', 5, None),
                    ('SELECT COUNT(*) FROM publications', 1, None),
                ):
                    with self.subTest(sql=sql):
                        rows, error = execute_safe_sql(sql)
                        self.assertIsNone(error)
                        used = agentic_rag.AssistantCalculation(
                            description='', filters={'sql': sql}, database_version='', result={})
                        payload = agentic_rag._evidence_payload('question', rows, [used])
                        self.assertEqual(payload['rows_shown'], shown)
                        self.assertEqual(payload.get('total_matching_rows'), total)



class ModelLimit(unittest.TestCase):
    def setUp(self):
        agentic_rag._groq_paused_until = 0.0
        self.addCleanup(setattr, agentic_rag, '_groq_paused_until', 0.0)

    def test_a_reached_limit_uses_the_built_in_answers_and_is_not_asked_again(self):
        calls = []

        def limited(**kwargs):
            calls.append(kwargs)
            response = httpx2.Response(429, headers={'retry-after': '864'}, request=httpx2.Request('POST', 'http://model'))
            raise openai.RateLimitError('limit reached', response=response, body=None)

        model = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=limited)))
        question = {'query': 'Can you summarize everything interesting here'}
        with patch.object(agentic_rag, 'GROQ_API_KEY', 'test'), \
             patch.object(agentic_rag, '_get_groq_client', return_value=model), \
             patch.object(agentic_rag, 'is_local_ollama_ready', return_value=False), \
             patch.object(agentic_rag, '_concept_plan', return_value=None), TestClient(app) as client:
            events = [json.loads(line[6:]) for line in client.post('/api/assistant/query/stream', json=question).text.split('\n') if line]
            answer = client.post('/api/assistant/query', json=question).json()
        self.assertEqual(events[-1]['type'], 'error')
        self.assertNotIn('init', [event['type'] for event in events])
        self.assertEqual(answer['limitation_code'], 'no_supported_route')
        self.assertEqual(len(calls), 1)


class SharedSteps(unittest.TestCase):
    def test_ask_and_stream_find_the_same_evidence(self):
        paper = {'publication_id': 1, 'db_key': 'journals/x/1', 'title': 'Graphs', 'year': 2020}

        def fake_llm(messages, stream=False, **kwargs):
            part = SimpleNamespace(content='Answer.')
            reply = SimpleNamespace(choices=[SimpleNamespace(message=part, delta=part)])
            return [reply] if stream else reply

        with patch.object(agentic_rag, 'is_agentic_rag_ready', return_value=True), \
             patch.object(agentic_rag, 'call_rag_llm', fake_llm), \
             patch.object(agentic_rag, 'get_cached_abstract', return_value='About graphs.'), \
             patch.object(agentic_rag, '_title_candidates', side_effect=lambda *_: [dict(paper)]):
            answer = agentic_rag.ask_agentic_rag('What is a graph?')
            events = [json.loads(event[6:]) for event in agentic_rag.stream_agentic_rag('What is a graph?')]
        self.assertEqual([event['type'] for event in events], ['status', 'init', 'token', 'done'])
        self.assertEqual(events[1]['status'], answer.status)
        self.assertEqual(events[1]['sources'], [source.model_dump() for source in answer.sources])
        self.assertEqual(events[1]['calculations'], [item.model_dump() for item in answer.calculations])
        self.assertEqual(events[2]['token'], answer.answer)

    def test_excel_and_csv_exports_have_the_same_rows(self):
        papers = [{'publication_id': 1, 'db_key': 'journals/x/1', 'title': 'Größe, "quoted"', 'authors': 'A, B',
                   'year': 2020, 'type': 'article', 'venue_name': 'X', 'abstract': 'Text'},
                  {'publication_id': 2, 'title': 'No key', 'year': None}]
        rows = list(csv.reader(io.StringIO(paper_export._csv_file(papers).getvalue().decode('utf-8-sig'))))
        sheet = openpyxl.load_workbook(paper_export._excel_file(papers, 'Test')).active
        self.assertEqual(rows[0], paper_export.HEADERS)
        self.assertEqual(rows[1][-1], 'https://dblp.org/rec/journals/x/1')
        self.assertEqual(rows[2][-1], '')
        cells = [['' if value is None else str(value) for value in row]
                 for row in sheet.iter_rows(min_row=3, values_only=True)]
        self.assertEqual(cells, rows)

if __name__ == '__main__':
    unittest.main()
