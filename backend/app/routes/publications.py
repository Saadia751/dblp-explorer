from typing import Literal
from fastapi import APIRouter, HTTPException, Path, Query
from ..schemas.models import (
    PublicationItem, PublicationDetail, PublicationSearchResponse, PublicationAuthor
)
from ..services.duckdb import query
from ..services.analytics import search_term

router = APIRouter(prefix='/api/publications', tags=['Publications'])


@router.get('/search', response_model=PublicationSearchResponse)
def search_publications(
    q: str | None = Query(None, max_length=120),
    author_id: int | None = Query(None, ge=1),
    topic_id: int | None = Query(None, ge=1),
    venue_id: int | None = Query(None, ge=1),
    start_year: int | None = Query(None, ge=1900, le=2030),
    end_year: int | None = Query(None, ge=1900, le=2030),
    sort_by: Literal['year', 'recent', 'title'] = Query('year'),
    sort_order: Literal['asc', 'desc'] = Query('desc'),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0)
):
    # Sanitize parameter values when invoked directly as Python function
    q = None if not isinstance(q, str) else q
    sort_by = 'year' if sort_by not in ('year', 'recent', 'title') else sort_by
    sort_order = 'desc' if sort_order not in ('asc', 'desc') else sort_order
    topic_id = None if not isinstance(topic_id, int) else topic_id
    author_id = None if not isinstance(author_id, int) else author_id
    venue_id = None if not isinstance(venue_id, int) else venue_id
    start_year = None if not isinstance(start_year, int) else start_year
    end_year = None if not isinstance(end_year, int) else end_year
    limit = 20 if not isinstance(limit, int) else limit
    offset = 0 if not isinstance(offset, int) else offset

    clauses = []
    params = []

    if q and len(q.strip()) >= 2:
        clauses.append("p.title ILIKE ? ESCAPE '!'")
        params.append(search_term(q.strip()))

    if start_year is not None:
        clauses.append("p.year >= ?")
        params.append(start_year)
    if end_year is not None:
        clauses.append("p.year <= ?")
        params.append(end_year)
    if venue_id is not None:
        clauses.append("p.venue_id = ?")
        params.append(venue_id)
    if topic_id is not None:
        clauses.append("p.publication_id IN (SELECT publication_id FROM publication_topics WHERE topic_id = ?)")
        params.append(topic_id)
    if author_id is not None:
        clauses.append("p.publication_id IN (SELECT publication_id FROM publication_authors WHERE author_id = ?)")
        params.append(author_id)

    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    # Determine ordering
    order_column = {'year': 'p.year', 'recent': 'p.year', 'title': 'p.title'}[sort_by]
    order_clause = f"ORDER BY {order_column} {'ASC' if sort_order == 'asc' else 'DESC'} NULLS LAST, p.publication_id"

    # Get total matching papers
    count_sql = f"SELECT COUNT(*) as total FROM publications p {where}"
    total = query(count_sql, tuple(params))[0]['total']

    # Retrieve page of papers
    papers_sql = f"""
    SELECT 
        p.publication_id,
        p.title,
        p.year,
        p.type,
        p.venue_id,
        v.name as venue_name,
        p.db_key
    FROM publications p
    LEFT JOIN venues v USING(venue_id)
    {where}
    {order_clause}
    LIMIT ? OFFSET ?
    """
    page_params = tuple(params) + (limit, offset)
    papers = query(papers_sql, page_params)

    if not papers:
        return dict(items=[], total=total, limit=limit, offset=offset)

    # Attach authors and topics to the retrieved papers
    pub_ids = tuple(p['publication_id'] for p in papers)
    marks = ','.join('?' for _ in pub_ids)

    author_rows = query(f"""
    SELECT pa.publication_id, a.author_id, a.name
    FROM publication_authors pa
    JOIN authors a USING(author_id)
    WHERE pa.publication_id IN ({marks})
    ORDER BY pa.publication_id, a.name
    """, pub_ids)

    topic_rows = query(f"""
    SELECT pt.publication_id, t.topic_id, t.topic_name, t.category
    FROM publication_topics pt
    JOIN topics t USING(topic_id)
    WHERE pt.publication_id IN ({marks})
    ORDER BY pt.publication_id, pt.confidence_score DESC
    """, pub_ids)

    authors_by_pub = {}
    for r in author_rows:
        authors_by_pub.setdefault(r['publication_id'], []).append(
            PublicationAuthor(author_id=r['author_id'], name=r['name'])
        )

    topics_by_pub = {}
    for r in topic_rows:
        topics_by_pub.setdefault(r['publication_id'], []).append({
            'topic_id': r['topic_id'],
            'topic_name': r['topic_name'],
            'category': r['category']
        })

    items = []
    for p in papers:
        pid = p['publication_id']
        items.append(PublicationItem(
            publication_id=pid,
            title=p['title'],
            year=p['year'],
            type=p['type'],
            venue_id=p['venue_id'],
            venue_name=p['venue_name'],
            authors=authors_by_pub.get(pid, []),
            topics=topics_by_pub.get(pid, []),
            dblp_url=f"https://dblp.org/rec/{p['db_key']}" if p.get('db_key') else None
        ))

    return dict(items=items, total=total, limit=limit, offset=offset)


@router.get('/{publication_id}', response_model=PublicationDetail)
def publication_detail(publication_id: int = Path(ge=1)):
    rows = query("""
    SELECT 
        p.publication_id,
        p.title,
        p.year,
        p.type,
        p.venue_id,
        v.name as venue_name,
        p.db_key
    FROM publications p
    LEFT JOIN venues v USING(venue_id)
    WHERE p.publication_id = ?
    """, (publication_id,))

    if not rows:
        raise HTTPException(404, 'Publication record not found')

    pub = rows[0]

    # Authors
    authors = query("""
    SELECT a.author_id, a.name
    FROM publication_authors pa
    JOIN authors a USING(author_id)
    WHERE pa.publication_id = ?
    ORDER BY a.author_id
    """, (publication_id,))
    author_items = [PublicationAuthor(**a) for a in authors]

    # Topics
    topics = query("""
    SELECT t.topic_id, t.topic_name, t.category
    FROM publication_topics pt
    JOIN topics t USING(topic_id)
    WHERE pt.publication_id = ?
    ORDER BY pt.confidence_score DESC
    """, (publication_id,))

    # Related papers (share venue or topic or co-authors)
    related_rows = query("""
    WITH shared_topics AS (
        SELECT topic_id FROM publication_topics WHERE publication_id = ?
    ),
    candidate_pubs AS (
        SELECT pt.publication_id, COUNT(*) as score
        FROM shared_topics st
        JOIN publication_topics pt USING(topic_id)
        WHERE pt.publication_id <> ?
        GROUP BY pt.publication_id
        ORDER BY score DESC, pt.publication_id
        LIMIT 5
    )
    SELECT 
        p.publication_id,
        p.title,
        p.year,
        p.type,
        p.venue_id,
        v.name as venue_name,
        p.db_key
    FROM candidate_pubs cp
    JOIN publications p USING(publication_id)
    LEFT JOIN venues v USING(venue_id)
    ORDER BY cp.score DESC, p.year DESC NULLS LAST, p.publication_id
    """, (publication_id, publication_id))

    if not related_rows and pub.get('venue_id'):
        related_rows = query("""
        SELECT 
            p.publication_id,
            p.title,
            p.year,
            p.type,
            p.venue_id,
            v.name as venue_name,
            p.db_key
        FROM publications p
        LEFT JOIN venues v USING(venue_id)
        WHERE p.venue_id = ? AND p.publication_id <> ?
        ORDER BY p.year DESC NULLS LAST, p.publication_id
        LIMIT 5
        """, (pub['venue_id'], publication_id))

    related_items = []
    for rp in related_rows:
        related_items.append(PublicationItem(
            publication_id=rp['publication_id'],
            title=rp['title'],
            year=rp['year'],
            type=rp['type'],
            venue_id=rp['venue_id'],
            venue_name=rp['venue_name'],
            dblp_url=f"https://dblp.org/rec/{rp['db_key']}" if rp.get('db_key') else None
        ))

    return PublicationDetail(
        publication_id=pub['publication_id'],
        title=pub['title'],
        year=pub['year'],
        type=pub['type'],
        venue_id=pub['venue_id'],
        venue_name=pub['venue_name'],
        authors=author_items,
        topics=topics,
        dblp_url=f"https://dblp.org/rec/{pub['db_key']}" if pub.get('db_key') else None,
        related_papers=related_items
    )
