"""Find researchers with similar topics, venues, coauthors and career length.

Every factor comes from DBLP records or this project's title-based topics.
The weights are documented for users in routes/data_quality.py; keep both in step.
"""
from math import sqrt
from typing import Any
from .duckdb import query

WEIGHTS = {'topics': 0.40, 'venues': 0.25, 'network': 0.20, 'career': 0.15}


def _cosine(a: dict[int, int], b: dict[int, int]) -> float:
    dot = sum(value * b.get(key, 0) for key, value in a.items())
    norm = sqrt(sum(v * v for v in a.values())) * sqrt(sum(v * v for v in b.values()))
    return dot / norm if norm else 0.0


def find_similar_researchers(author_id: int, limit: int = 6) -> list[dict[str, Any]]:
    """Return the researchers most similar to author_id, best match first."""
    # 1. Get focal author's profile
    focal_info = query("""
    SELECT a.author_id, a.name, s.publication_count as papers
    FROM authors a
    JOIN author_stats s USING(author_id)
    WHERE a.author_id = ?
    """, (author_id,))
    if not focal_info:
        return []

    # Focal topics
    focal_topics_rows = query("""
    SELECT topic_id, topic_name, author_topics.publication_count
    FROM author_topics
    JOIN topics USING(topic_id)
    WHERE author_id = ?
    ORDER BY author_topics.publication_count DESC
    """, (author_id,))
    focal_topics_map = {r['topic_id']: r['publication_count'] for r in focal_topics_rows}
    focal_topic_ids = set(focal_topics_map.keys())

    # Focal venues
    focal_venues_rows = query("""
    SELECT v.venue_id, v.name, COUNT(*) as papers
    FROM publication_authors pa
    JOIN publications p USING(publication_id)
    JOIN venues v USING(venue_id)
    WHERE pa.author_id = ? AND p.venue_id IS NOT NULL
    GROUP BY v.venue_id, v.name
    ORDER BY papers DESC, v.venue_id
    LIMIT 15
    """, (author_id,))
    focal_venue_ids = {r['venue_id'] for r in focal_venues_rows}

    # Focal collaborators
    focal_collabs_rows = query("""
    SELECT author2_id as peer_id FROM author_collaboration WHERE author1_id = ?
    UNION
    SELECT author1_id as peer_id FROM author_collaboration WHERE author2_id = ?
    """, (author_id, author_id))
    focal_collab_ids = {r['peer_id'] for r in focal_collabs_rows}

    # Focal career span
    career_row = query("""
    SELECT MIN(p.year) as first_year, MAX(p.year) as last_year
    FROM publication_authors pa
    JOIN publications p USING(publication_id)
    WHERE pa.author_id = ? AND p.year IS NOT NULL
    """, (author_id,))
    focal_first, focal_last = career_row[0]['first_year'], career_row[0]['last_year']
    focal_span = focal_last - focal_first + 1 if focal_first is not None else None

    # 2. Find candidate peers who share topics
    if not focal_topic_ids:
        # No topic matched: compare with the most active researchers in the same venues.
        if not focal_venue_ids:
            return []
        venue_marks = ','.join('?' for _ in focal_venue_ids)
        candidates = query(f"""
        SELECT pa.author_id
        FROM publication_authors pa
        JOIN publications p USING(publication_id)
        WHERE p.venue_id IN ({venue_marks}) AND pa.author_id <> ?
        GROUP BY pa.author_id
        ORDER BY COUNT(*) DESC, pa.author_id
        LIMIT 40
        """, tuple(sorted(focal_venue_ids)) + (author_id,))
    else:
        topic_marks = ','.join('?' for _ in focal_topic_ids)
        candidates_sql = f"""
        SELECT atp.author_id, SUM(atp.publication_count) as shared_topic_pubs
        FROM author_topics atp
        WHERE atp.topic_id IN ({topic_marks}) AND atp.author_id <> ?
        GROUP BY atp.author_id
        ORDER BY shared_topic_pubs DESC, atp.author_id
        LIMIT 40
        """
        candidates = query(candidates_sql, tuple(sorted(focal_topic_ids)) + (author_id,))

    candidate_ids = [c['author_id'] for c in candidates]
    if not candidate_ids:
        return []

    # 3. Batch score candidates
    marks = ','.join('?' for _ in candidate_ids)
    peer_stats = query(f"""
    SELECT a.author_id, a.name, s.publication_count as papers
    FROM authors a
    JOIN author_stats s USING(author_id)
    WHERE a.author_id IN ({marks})
    """, tuple(candidate_ids))
    peer_stats_map = {r['author_id']: r for r in peer_stats}

    # Fetch peer topics
    peer_topics = query(f"""
    SELECT atp.author_id, atp.topic_id, t.topic_name, atp.publication_count
    FROM author_topics atp
    JOIN topics t USING(topic_id)
    WHERE atp.author_id IN ({marks})
    """, tuple(candidate_ids))
    peer_topics_map: dict[int, dict[int, tuple[str, int]]] = {}
    for pt in peer_topics:
        peer_topics_map.setdefault(pt['author_id'], {})[pt['topic_id']] = (pt['topic_name'], pt['publication_count'])

    # Fetch peer venues
    peer_venues = query(f"""
    SELECT pa.author_id, p.venue_id, v.name
    FROM publication_authors pa
    JOIN publications p USING(publication_id)
    JOIN venues v USING(venue_id)
    WHERE pa.author_id IN ({marks}) AND p.venue_id IS NOT NULL
    GROUP BY pa.author_id, p.venue_id, v.name
    """, tuple(candidate_ids))
    peer_venues_map: dict[int, dict[int, str]] = {}
    for pv in peer_venues:
        peer_venues_map.setdefault(pv['author_id'], {})[pv['venue_id']] = pv['name']

    # Fetch peer career spans
    peer_careers = query(f"""
    SELECT pa.author_id, MIN(p.year) as first_year, MAX(p.year) as last_year
    FROM publication_authors pa
    JOIN publications p USING(publication_id)
    WHERE pa.author_id IN ({marks}) AND p.year IS NOT NULL
    GROUP BY pa.author_id
    """, tuple(candidate_ids))
    peer_spans = {r['author_id']: r['last_year'] - r['first_year'] + 1 for r in peer_careers}

    # Fetch peer collaborators
    peer_collabs: dict[int, set[int]] = {}
    for edge in query(f"""
    SELECT author1_id AS author_id, author2_id AS peer_id FROM author_collaboration WHERE author1_id IN ({marks})
    UNION ALL
    SELECT author2_id AS author_id, author1_id AS peer_id FROM author_collaboration WHERE author2_id IN ({marks})
    """, tuple(candidate_ids) * 2):
        peer_collabs.setdefault(edge['author_id'], set()).add(edge['peer_id'])

    # 4. Score each candidate from 0 to 1 on every factor
    results = []
    for cand_id in candidate_ids:
        if cand_id not in peer_stats_map:
            continue
        peer = peer_stats_map[cand_id]
        p_topics = peer_topics_map.get(cand_id, {})
        p_venues = peer_venues_map.get(cand_id, {})
        p_collabs = peer_collabs.get(cand_id, set())
        p_span = peer_spans.get(cand_id)

        topic_score = _cosine(focal_topics_map, {tid: count for tid, (_, count) in p_topics.items()})
        shared_v_ids = focal_venue_ids.intersection(p_venues)
        venue_score = len(shared_v_ids) / len(focal_venue_ids) if focal_venue_ids else 0.0

        direct = cand_id in focal_collab_ids
        shared_coauthors = focal_collab_ids & p_collabs
        smaller = min(len(focal_collab_ids), len(p_collabs))
        network_score = 1.0 if direct else (len(shared_coauthors) / smaller if smaller else 0.0)

        span_diff = abs(focal_span - p_span) if focal_span is not None and p_span is not None else None
        career_score = max(0.0, 1.0 - span_diff / 25.0) if span_diff is not None else 0.0

        score = (WEIGHTS['topics'] * topic_score + WEIGHTS['venues'] * venue_score
                 + WEIGHTS['network'] * network_score + WEIGHTS['career'] * career_score)

        shared_t_ids = sorted(focal_topic_ids.intersection(p_topics), key=lambda tid: -p_topics[tid][1])
        shared_topic_names = [p_topics[tid][0] for tid in shared_t_ids]
        shared_venue_names = sorted(p_venues[vid] for vid in shared_v_ids)

        reasons = []
        if direct:
            reasons.append("Has coauthored papers with this researcher")
        elif shared_coauthors:
            reasons.append(f"Shared coauthors: {len(shared_coauthors)}")
        if shared_topic_names:
            reasons.append(f"Shared topics: {', '.join(shared_topic_names[:2])}")
        if shared_venue_names:
            reasons.append(f"Shared venues: {', '.join(shared_venue_names[:2])}")
        if span_diff is not None and span_diff <= 5:
            reasons.append(f"Similar career length ({p_span} and {focal_span} years)")

        top_topic = max(p_topics.values(), key=lambda item: item[1])[0] if p_topics else None
        results.append({
            "author_id": cand_id,
            "name": peer['name'],
            "similarity_score": round(score * 100),
            "papers": peer['papers'],
            "primary_topic": top_topic,
            "topic_overlap_pct": round(topic_score * 100, 1),
            "venue_overlap_pct": round(venue_score * 100, 1),
            "reasons": reasons[:3],
            "shared_topics": shared_topic_names[:3],
            "shared_venues": shared_venue_names[:3]
        })

    results.sort(key=lambda x: (-x['similarity_score'], x['author_id']))
    return results[:limit]
