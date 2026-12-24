from typing import Literal
from fastapi import APIRouter, HTTPException, Path, Query
from ..schemas.models import (
    Author, AuthorProfile, GrowthPage, AuthorRankingItem, AuthorScatterPoint,
    AuthorMomentumPage, CareerIntelligence, SimilarResearcher,
    ResearcherCatalogPage
)
from ..services.duckdb import query
from ..services.analytics import activity, growth_page, require_author, search_term
from ..services.career_analytics import compute_career_intelligence
from ..services.similarity_analytics import find_similar_researchers

router = APIRouter(prefix='/api/authors', tags=['Researchers'])


@router.get('/top', response_model=list[Author])
def top(limit: int = Query(20, ge=1, le=100)):
    return query('SELECT author_id, name, publication_count AS papers FROM author_stats ORDER BY papers DESC, author_id LIMIT ?', (limit,))


@router.get('/search', response_model=list[Author])
def search(q: str = Query(min_length=2, max_length=120), limit: int = Query(20, ge=1, le=50)):
    return query("SELECT author_id, name, publication_count AS papers FROM author_stats WHERE name ILIKE ? ESCAPE '!' ORDER BY papers DESC, author_id LIMIT ?", (search_term(q), limit))


@router.get('/suggest', response_model=list[Author])
def suggest(q: str = Query(min_length=1, max_length=120), limit: int = Query(8, ge=1, le=20)):
    """Return a small prefix-matched author list for typeahead controls."""
    value = q.strip().replace('!', '!!').replace('%', '!%').replace('_', '!_')
    return query("""SELECT author_id, name, publication_count AS papers
        FROM author_stats
        WHERE name ILIKE ? ESCAPE '!'
        ORDER BY CASE WHEN lower(name) = lower(?) THEN 0 ELSE 1 END, papers DESC, author_id
        LIMIT ?""", (f'{value}%', q.strip(), limit))


@router.get('/catalog', response_model=ResearcherCatalogPage)
def catalog(
    q: str | None = Query(None, max_length=120),
    career_stage: Literal['All', 'Early-Career', 'Mid-Career', 'Senior'] = 'All',
    min_publications: int = Query(1, ge=1, le=10000),
    sort_by: Literal['name', 'papers'] = 'papers',
    order: Literal['asc', 'desc'] = 'desc',
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0, le=10000000)
):
    """Browse and search researchers by name, career stage and publication count."""
    clauses = ['a.publication_count >= ?']
    params: list[object] = [min_publications]

    if q and q.strip():
        clauses.append("a.name ILIKE ? ESCAPE '!'")
        params.append(search_term(q.strip()))
    if career_stage != 'All':
        clauses.append('m.career_stage = ?')
        params.append(career_stage)

    where = ' AND '.join(clauses)
    direction = 'ASC' if order == 'asc' else 'DESC'
    sort_column = {'name': 'a.name', 'papers': 'a.publication_count'}[sort_by]

    total = query(f'''
        SELECT COUNT(*) AS total
        FROM author_stats a
        LEFT JOIN author_momentum m USING(author_id)
        WHERE {where}
    ''', tuple(params))[0]['total']

    rows = query(f'''
        SELECT
            a.author_id,
            a.name,
            a.publication_count AS papers,
            m.career_stage,
            m.career_span,
            m.primary_topic
        FROM author_stats a
        LEFT JOIN author_momentum m USING(author_id)
        WHERE {where}
        ORDER BY {sort_column} {direction} NULLS LAST, a.author_id
        LIMIT ? OFFSET ?
    ''', tuple(params) + (limit, offset))

    return dict(items=rows, total=total, limit=limit, offset=offset)


@router.get('/rising', response_model=GrowthPage)
def rising(limit: int = Query(20, ge=1, le=100), offset: int = Query(0, ge=0, le=10000000),
           sort: Literal['growth_rate', 'recent_publications', 'historical_publications', 'name'] = 'growth_rate',
           order: Literal['asc', 'desc'] = 'desc', minimum_recent: int = Query(10, ge=1, le=1000)):
    return growth_page('authors', limit, offset, sort, order, minimum_recent)


@router.get('/momentum', response_model=AuthorMomentumPage)
def momentum(
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    sort_by: Literal['momentum_score', 'recent_publications', 'damped_growth_rate'] = 'momentum_score',
    order: Literal['asc', 'desc'] = 'desc',
    career_stage: Literal['All', 'Early-Career', 'Mid-Career', 'Senior'] = 'All'
):
    clauses = []
    params = []
    if career_stage != 'All':
        clauses.append("career_stage = ?")
        params.append(career_stage)

    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    direction = "ASC" if order == 'asc' else "DESC"

    count_sql = f"SELECT COUNT(*) as total FROM author_momentum {where}"
    total = query(count_sql, tuple(params))[0]['total']

    sql = f"""
    SELECT 
        author_id,
        name,
        momentum_rank,
        CAST(FLOOR(momentum_score) AS BIGINT) as momentum_score,
        CAST(FLOOR(damped_growth_rate) AS BIGINT) as damped_growth_rate,
        CAST(FLOOR(raw_growth_rate) AS BIGINT) as raw_growth_rate,
        recent_publications,
        historical_publications,
        recent_collaborators,
        career_stage,
        career_span,
        primary_topic,
        explanation
    FROM author_momentum
    {where}
    ORDER BY {sort_by} {direction} NULLS LAST, author_id
    LIMIT ? OFFSET ?
    """
    rows = query(sql, tuple(params) + (limit, offset))
    return dict(items=rows, total=total, limit=limit, offset=offset)


@router.get('/collaborative', response_model=list[AuthorRankingItem])
def collaborative(limit: int = Query(50, ge=1, le=100)):
    return query('''WITH degrees AS (
        SELECT author1_id AS author_id, COUNT(*) AS n FROM author_collaboration GROUP BY author1_id
        UNION ALL SELECT author2_id AS author_id, COUNT(*) AS n FROM author_collaboration GROUP BY author2_id
    ), leaders AS (
        SELECT author_id, SUM(n) AS collaborators FROM degrees GROUP BY author_id ORDER BY collaborators DESC, author_id LIMIT ?
    )
    SELECT a.author_id, a.name, a.publication_count AS papers, l.collaborators
    FROM leaders l
    JOIN author_stats a USING(author_id)
    ORDER BY l.collaborators DESC, a.author_id''', (limit,))


@router.get('/longest-active', response_model=list[AuthorRankingItem])
def longest_active(limit: int = Query(50, ge=1, le=100)):
    return query('''WITH career AS (
        SELECT pa.author_id, MIN(p.year) as first_year, MAX(p.year) as last_year
        FROM publication_authors pa
        JOIN publications p USING(publication_id)
        WHERE p.year IS NOT NULL AND p.year >= 1900 AND p.year <= 2026
        GROUP BY pa.author_id
        HAVING COUNT(*) >= 20
    )
    SELECT a.author_id, a.name, a.publication_count as papers,
           c.first_year, c.last_year, (c.last_year - c.first_year + 1) as career_span
    FROM career c
    JOIN author_stats a USING(author_id)
    ORDER BY career_span DESC, a.publication_count DESC, a.author_id
    LIMIT ?''', (limit,))


@router.get('/productivity-scatter', response_model=list[AuthorScatterPoint])
def productivity_scatter():
    return query('''WITH top_100 AS (
        SELECT author_id, name, publication_count as papers
        FROM author_stats
        ORDER BY papers DESC, author_id
        LIMIT 100
    ),
    degrees AS (
        SELECT c.author1_id AS author_id, COUNT(*) AS n
        FROM author_collaboration c
        WHERE c.author1_id IN (SELECT author_id FROM top_100)
        GROUP BY c.author1_id
        UNION ALL
        SELECT c.author2_id AS author_id, COUNT(*) AS n
        FROM author_collaboration c
        WHERE c.author2_id IN (SELECT author_id FROM top_100)
        GROUP BY c.author2_id
    ),
    collab_counts AS (
        SELECT author_id, SUM(n) as collaborators
        FROM degrees
        GROUP BY author_id
    )
    SELECT t.author_id, t.name, t.papers, COALESCE(c.collaborators, 0) as collaborators
    FROM top_100 t
    LEFT JOIN collab_counts c USING (author_id)
    ORDER BY t.papers DESC, t.author_id''')


@router.get('/{author_id}', response_model=AuthorProfile)
def detail(author_id: int = Path(ge=1)):
    author = require_author(author_id)
    years = activity(query('''SELECT p.year, COUNT(*) AS count FROM publication_authors pa
        JOIN publications p USING(publication_id) WHERE pa.author_id = ? AND p.year IS NOT NULL
        GROUP BY p.year ORDER BY p.year''', (author_id,)))
    venues = query('''SELECT v.venue_id, v.name, COUNT(*) AS papers FROM publication_authors pa
        JOIN publications p USING(publication_id) JOIN venues v USING(venue_id)
        WHERE pa.author_id = ? GROUP BY v.venue_id, v.name ORDER BY papers DESC, v.venue_id LIMIT 10''', (author_id,))
    collaborators = query('''WITH edges AS (
        SELECT author2_id AS author_id, weight FROM author_collaboration WHERE author1_id = ?
        UNION ALL SELECT author1_id AS author_id, weight FROM author_collaboration WHERE author2_id = ?
    ), chosen AS (SELECT * FROM edges ORDER BY weight DESC, author_id LIMIT 20)
    SELECT a.author_id, a.name, a.publication_count AS papers, c.weight AS shared_papers,
        ROUND(c.weight * 100.0 / NULLIF(?, 0), 1) AS coauthorship_share
    FROM chosen c JOIN author_stats a USING(author_id) ORDER BY shared_papers DESC, a.author_id''', (author_id, author_id, author['papers']))
    totals = query('''SELECT COUNT(*) AS collaborator_count, COALESCE(SUM(weight), 0) AS collaboration_strength
        FROM author_collaboration WHERE author1_id = ? OR author2_id = ?''', (author_id, author_id))[0]

    # Productivity vs collaboration analysis
    productivity_rows = query('''WITH author_pubs AS (
        SELECT p.publication_id, p.year
        FROM publication_authors pa
        JOIN publications p USING(publication_id)
        WHERE pa.author_id = ? AND p.year IS NOT NULL
    ),
    pub_coauthors AS (
        SELECT ap.publication_id, ap.year, COUNT(pa2.author_id) - 1 as coauthors
        FROM author_pubs ap
        JOIN publication_authors pa2 ON ap.publication_id = pa2.publication_id
        GROUP BY ap.publication_id, ap.year
    )
    SELECT 
        year,
        COUNT(*) as papers,
        ROUND(AVG(coauthors), 2) as avg_coauthors,
        SUM(CASE WHEN coauthors = 0 THEN 1 ELSE 0 END) as solo_papers,
        SUM(CASE WHEN coauthors > 0 THEN 1 ELSE 0 END) as collaborative_papers
    FROM pub_coauthors
    GROUP BY year
    ORDER BY year''', (author_id,))

    prod_map = {r['year']: r for r in productivity_rows}
    all_years = range(years[0]['year'], years[-1]['year'] + 1) if years else []
    productivity_breakdown = [
        prod_map.get(y, dict(year=y, papers=0, avg_coauthors=0.0, solo_papers=0, collaborative_papers=0))
        for y in all_years
    ]
    total_solo = sum(r['solo_papers'] for r in productivity_rows)
    total_collab = sum(r['collaborative_papers'] for r in productivity_rows)
    dated_total = total_solo + total_collab
    collab_ratio = round(total_collab * 100.0 / dated_total, 1) if dated_total else 0.0
    avg_coauthors_overall = round(sum(r['avg_coauthors'] * r['papers'] for r in productivity_rows) / dated_total, 2) if dated_total else 0.0

    topic_rows = query("""
    SELECT t.topic_id, t.topic_name, atp.publication_count, CAST(FLOOR(atp.share_percentage) AS BIGINT) as share_percentage
    FROM author_topics atp
    JOIN topics t USING(topic_id)
    WHERE atp.author_id = ?
    ORDER BY atp.publication_count DESC
    LIMIT 5
    """, (author_id,))

    career_intelligence_data = compute_career_intelligence(author_id)

    return dict(id=author_id, **author, total_publications=author['papers'],
                first_publication_year=years[0]['year'] if years else None,
                last_publication_year=years[-1]['year'] if years else None,
                active_years=sum(y['count'] > 0 for y in years), career_duration=len(years),
                top_venues=venues, yearly_activity=years, collaborators=collaborators,
                total_solo_papers=total_solo, total_collaborative_papers=total_collab,
                collaboration_ratio=collab_ratio, average_coauthors_per_paper=avg_coauthors_overall,
                productivity_breakdown=productivity_breakdown, **totals,
                primary_topics=topic_rows,
                career_intelligence=career_intelligence_data)


@router.get('/{author_id}/career', response_model=CareerIntelligence)
def author_career(author_id: int = Path(ge=1)):
    """Retrieve researcher career intelligence, stages, breakthrough moments, and narrative."""
    require_author(author_id)
    career = compute_career_intelligence(author_id)
    if career is None:
        raise HTTPException(404, 'This researcher has no dated publications')
    return career


@router.get('/{author_id}/similar', response_model=list[SimilarResearcher])
def author_similar(author_id: int = Path(ge=1), limit: int = Query(6, ge=1, le=20)):
    """Discover researchers with similar scientific profiles, topic overlap, and collaborative networks."""
    require_author(author_id)
    return find_similar_researchers(author_id, limit=limit)
