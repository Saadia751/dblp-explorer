"""Abstract Caching & Retrieval Service for Scientific Literature.

Maintains an immutable SQLite sidecar cache (`database/abstracts_cache.sqlite`)
and fetches missing abstracts on demand from OpenAlex (primary) and Semantic Scholar (fallback).
"""
from __future__ import annotations

import html
import json
import logging
from pathlib import Path
import re
import sqlite3
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

ROOT = Path(__file__).resolve().parents[3]
CACHE_DB_PATH = ROOT / 'database' / 'abstracts_cache.sqlite'

_log = logging.getLogger(__name__)

USER_AGENT = 'DBLP-Research-Intelligence/1.0 (mailto:research@dblp-intelligence.local)'

# How the paper was matched. Older rows ('openalex', 'semanticscholar') took the first search
# result, which was sometimes another paper, so they are kept in the file but not used.
CHECKED_SOURCES = ('openalex-title', 'semanticscholar-title', 'paper-id')
_paused_until: dict[str, float] = {}


def get_db_connection() -> sqlite3.Connection:
    CACHE_DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(CACHE_DB_PATH), timeout=10.0)
    conn.execute('PRAGMA journal_mode=WAL;')
    return conn


def init_abstract_db() -> None:
    """Initialize the schema for the SQLite abstract sidecar cache."""
    with get_db_connection() as conn:
        conn.execute('''
            CREATE TABLE IF NOT EXISTS paper_abstracts (
                publication_id INTEGER,
                db_key TEXT UNIQUE,
                title TEXT,
                doi TEXT,
                abstract TEXT,
                source TEXT,
                fetched_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        ''')
        conn.execute('CREATE INDEX IF NOT EXISTS idx_abstracts_db_key ON paper_abstracts(db_key);')
        conn.execute('CREATE INDEX IF NOT EXISTS idx_abstracts_pub_id ON paper_abstracts(publication_id);')


def get_cached_abstract(db_key: str | None = None, publication_id: int | None = None) -> str | None:
    """Retrieve an abstract from local SQLite cache if available."""
    init_abstract_db()
    checked = f"source IN ({','.join('?' for _ in CHECKED_SOURCES)})"
    with get_db_connection() as conn:
        if db_key:
            row = conn.execute(f'SELECT abstract FROM paper_abstracts WHERE db_key = ? AND {checked}', (db_key, *CHECKED_SOURCES)).fetchone()
            if row and row[0]:
                return row[0]
        if publication_id is not None:
            row = conn.execute(f'SELECT abstract FROM paper_abstracts WHERE publication_id = ? AND {checked}',
                               (publication_id, *CHECKED_SOURCES)).fetchone()
            if row and row[0]:
                return row[0]
    return None


def save_cached_abstract(
    db_key: str,
    title: str,
    abstract: str,
    publication_id: int | None = None,
    doi: str | None = None,
    source: str = 'openalex-title'
) -> None:
    """Persist an abstract into the SQLite sidecar cache."""
    if not abstract or not abstract.strip():
        return
    init_abstract_db()
    with get_db_connection() as conn:
        conn.execute('''
            INSERT INTO paper_abstracts (publication_id, db_key, title, doi, abstract, source, fetched_at)
            VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(db_key) DO UPDATE SET
                abstract = excluded.abstract,
                title = COALESCE(excluded.title, paper_abstracts.title),
                doi = COALESCE(excluded.doi, paper_abstracts.doi),
                source = excluded.source,
                fetched_at = CURRENT_TIMESTAMP
        ''', (publication_id, db_key, title, doi, abstract.strip(), source))


def _reconstruct_openalex_abstract(inverted_index: dict[str, list[int]] | None) -> str | None:
    """Rebuild plain-text abstract from OpenAlex's inverted word-position map."""
    if not inverted_index:
        return None
    words_with_pos: list[tuple[int, str]] = []
    for word, positions in inverted_index.items():
        for pos in positions:
            words_with_pos.append((pos, word))
    if not words_with_pos:
        return None
    words_with_pos.sort(key=lambda x: x[0])
    return ' '.join(word for _, word in words_with_pos).strip()


def _clean_title_for_search(title: str) -> str:
    cleaned = re.sub(r'[\.\:\;\,\?\!\'\"]', ' ', title)
    return ' '.join(cleaned.split())


def _title_key(title: str | None) -> str:
    """Letters and digits only, so punctuation, case, accents and markup do not matter."""
    plain = re.sub(r'<[^>]+>', '', html.unescape(title or ''))
    letters = ''.join(ch for ch in unicodedata.normalize('NFKD', plain) if not unicodedata.combining(ch))
    return re.sub(r'[\W_]+', '', letters.casefold())


def _same_paper(title: str, year: int | None, found_title: str | None, found_year: int | None) -> bool:
    """Search results are only similar papers. Require the same title and, when known, a close year."""
    if not _title_key(title) or _title_key(title) != _title_key(found_title):
        return False
    return not year or not found_year or abs(int(year) - int(found_year)) <= 2


def _get_json(url: str) -> dict[str, Any]:
    """GET JSON, and stop calling a service for as long as it says it is over quota."""
    host = urllib.parse.urlsplit(url).netloc
    if time.monotonic() < _paused_until.get(host, 0):
        raise RuntimeError(f'{host} is over its request limit')
    try:
        req = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
        with urllib.request.urlopen(req, timeout=6.0) as resp:
            return json.loads(resp.read().decode('utf-8'))
    except urllib.error.HTTPError as exc:
        if exc.code == 429:
            wait = exc.headers.get('Retry-After', '')
            _paused_until[host] = time.monotonic() + (int(wait) if wait.isdigit() else 60)
            _log.warning('%s refused more abstract requests; pausing', host)
        raise


def fetch_from_openalex(title: str, doi: str | None = None, year: int | None = None) -> str | None:
    """Fetch the abstract of this exact paper from OpenAlex, by DOI or by title."""
    try:
        if doi:
            clean_doi = doi.strip()
            if not clean_doi.startswith('http'):
                clean_doi = f'https://doi.org/{clean_doi}'
            data = _get_json(f'https://api.openalex.org/works/{clean_doi}')
            abstract = _reconstruct_openalex_abstract(data.get('abstract_inverted_index'))
            if abstract and len(abstract) > 30:
                return abstract

        encoded_title = urllib.parse.quote(_clean_title_for_search(title))
        data = _get_json(f'https://api.openalex.org/works?search={encoded_title}&per_page=3')
        for work in data.get('results', []):
            if not _same_paper(title, year, work.get('title'), work.get('publication_year')):
                continue
            abstract = _reconstruct_openalex_abstract(work.get('abstract_inverted_index'))
            if abstract and len(abstract) > 30:
                return abstract
    except Exception as exc:
        _log.debug('OpenAlex fetch failed for %r: %s', title[:40], exc)
    return None


def fetch_from_semantic_scholar(title: str, year: int | None = None) -> str | None:
    """Fallback: fetch the abstract of this exact paper from Semantic Scholar."""
    try:
        encoded_query = urllib.parse.quote(_clean_title_for_search(title))
        data = _get_json('https://api.semanticscholar.org/graph/v1/paper/search'
                         f'?query={encoded_query}&limit=2&fields=title,abstract,year')
        for paper in data.get('data', []):
            if not _same_paper(title, year, paper.get('title'), paper.get('year')):
                continue
            abstract = paper.get('abstract')
            if abstract and len(abstract.strip()) > 30:
                return abstract.strip()
    except Exception as exc:
        _log.debug('Semantic Scholar fetch failed for %r: %s', title[:40], exc)
    return None


def get_or_fetch_abstract(
    db_key: str,
    title: str,
    publication_id: int | None = None,
    doi: str | None = None,
    year: int | None = None
) -> str | None:
    """Retrieve an abstract from cache, or fetch it online and cache it immediately."""
    cached = get_cached_abstract(db_key=db_key, publication_id=publication_id)
    if cached:
        return cached

    # Try OpenAlex first
    abstract = fetch_from_openalex(title, doi, year)
    source = 'openalex-title'

    # Fallback to Semantic Scholar
    if not abstract:
        abstract = fetch_from_semantic_scholar(title, year)
        source = 'semanticscholar-title'

    if abstract:
        save_cached_abstract(
            db_key=db_key,
            title=title,
            abstract=abstract,
            publication_id=publication_id,
            doi=doi,
            source=source
        )
        return abstract

    return None


def get_or_fetch_abstracts_batch(papers: list[dict[str, Any]], max_workers: int = 5) -> dict[str, str]:
    """Retrieve or fetch abstracts for a batch of candidate papers.
    
    Each item in `papers` is expected to have 'db_key', 'title', and optionally 'publication_id', 'doi'.
    Returns a dict mapping db_key -> abstract string.
    """
    from concurrent.futures import ThreadPoolExecutor, as_completed

    results: dict[str, str] = {}
    missing: list[dict[str, Any]] = []

    for p in papers:
        db_key = p.get('db_key')
        pub_id = p.get('publication_id')
        if not db_key:
            continue
        cached = get_cached_abstract(db_key=db_key, publication_id=pub_id)
        if cached:
            results[db_key] = cached
        else:
            missing.append(p)

    if missing:
        def _fetch_one(item: dict[str, Any]) -> tuple[str, str | None]:
            k = item['db_key']
            abs_text = get_or_fetch_abstract(
                db_key=k,
                title=item.get('title', ''),
                publication_id=item.get('publication_id'),
                doi=item.get('doi'),
                year=item.get('year')
            )
            return k, abs_text

        with ThreadPoolExecutor(max_workers=max_workers) as executor:
            future_to_key = {executor.submit(_fetch_one, item): item['db_key'] for item in missing}
            for fut in as_completed(future_to_key):
                try:
                    k, abs_text = fut.result()
                    if abs_text:
                        results[k] = abs_text
                except Exception as exc:
                    _log.debug('Batch fetch error for paper: %s', exc)

    return results

