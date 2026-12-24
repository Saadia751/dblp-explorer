"""Checks against the full DBLP database: career, similarity, data quality and assistant limits."""
import unittest
from fastapi.testclient import TestClient
from backend.app.main import app

client = TestClient(app)


class TestStrategicIntelligence(unittest.TestCase):

    def test_author_career_intelligence(self):
        res = client.get('/api/authors/3090611/career')
        self.assertEqual(res.status_code, 200)
        career = res.json()
        self.assertNotIn('career_stage', career)
        self.assertIn('career_span_years', career)
        self.assertIn('narrative', career)
        self.assertIsInstance(career['narrative'], str)
        self.assertGreater(len(career['narrative']), 30)
        self.assertIn('activity_increases', career)
        self.assertIn('topic_transitions', career)

    def test_author_similarity(self):
        res = client.get('/api/authors/1544190/similar?limit=4')
        self.assertEqual(res.status_code, 200)
        peers = res.json()
        self.assertIsInstance(peers, list)
        if peers:
            first = peers[0]
            self.assertIn('name', first)
            self.assertIn('similarity_score', first)
            self.assertGreaterEqual(first['similarity_score'], 0)
            self.assertLessEqual(first['similarity_score'], 100)
            self.assertIn('reasons', first)
            self.assertIsInstance(first['reasons'], list)

    def test_assistant_landscape_brief(self):
        res = client.post('/api/assistant/query', json={'query': 'Analyze AI research landscape 2026'})
        self.assertEqual(res.status_code, 200)
        resp = res.json()
        self.assertEqual(resp['status'], 'outside_scope')
        self.assertEqual(resp['sources'], [])
        self.assertNotIn('research_brief', resp)

    def test_assistant_institution_dominance(self):
        res = client.post('/api/assistant/query', json={'query': 'Which institutions dominate quantum computing?'})
        self.assertEqual(res.status_code, 200)
        resp = res.json()
        self.assertEqual(resp['status'], 'unavailable')
        self.assertEqual(resp['sources'], [])
        self.assertNotIn('chart', resp)

    def test_assistant_refuses_forecasts_and_histories(self):
        for question in ('Should a university invest in quantum computing research?',
                         'Explain how large language models evolved'):
            with self.subTest(question=question):
                data = client.post('/api/assistant/query', json={'query': question}).json()
                self.assertIn(data['status'], {'outside_scope', 'unavailable'})
                self.assertEqual(data['sources'], [])

    def test_data_quality_health(self):
        res = client.get('/api/data-quality/health')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertGreater(data['total_publications'], 8000000)
        self.assertGreater(data['total_authors'], 4000000)
        self.assertIn('DuckDB', data['storage_engine'])

    def test_data_quality_transparency(self):
        res = client.get('/api/data-quality/transparency')
        self.assertEqual(res.status_code, 200)
        docs = res.json()
        self.assertGreater(len(docs), 0)
        self.assertIn('formula', docs[0])
        self.assertIn('limitations', docs[0])

    def test_data_quality_overview(self):
        res = client.get('/api/data-quality')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn('health', data)
        self.assertIn('audits', data)
        self.assertIn('formulas', data)
        self.assertGreater(len(data['audits']), 0)


if __name__ == '__main__':
    unittest.main()
