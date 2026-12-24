"""Describe a researcher's career from the dates, topics and coauthors of their DBLP papers."""
from collections import Counter
from typing import Any, Iterable
from .duckdb import query


NO_TOPIC = 'No matched topic'


def _main_topic(rows: Iterable[dict]) -> str:
    """Topic with the most papers, ties broken by name."""
    papers = Counter()
    for row in rows:
        papers[row['topic_name']] += row['count']
    return min(papers, key=lambda name: (-papers[name], name)) if papers else NO_TOPIC


def compute_career_intelligence(author_id: int) -> dict[str, Any] | None:
    """Return career stage, activity spikes and topic changes, or None without dated papers."""
    # 1. Author yearly publications and co-authors
    years_data = query("""
    WITH author_pubs AS (
        SELECT p.publication_id, p.year
        FROM publication_authors pa
        JOIN publications p USING(publication_id)
        WHERE pa.author_id = ? AND p.year IS NOT NULL AND p.year >= 1950 AND p.year <= 2026
    ),
    coauthors AS (
        SELECT ap.publication_id, ap.year, COUNT(pa2.author_id) - 1 as coauthor_count
        FROM author_pubs ap
        JOIN publication_authors pa2 ON ap.publication_id = pa2.publication_id
        GROUP BY ap.publication_id, ap.year
    )
    SELECT 
        year,
        COUNT(*) as papers,
        ROUND(AVG(coauthor_count), 1) as avg_coauthors,
        SUM(coauthor_count) as total_coauthorships
    FROM coauthors
    GROUP BY year
    ORDER BY year
    """, (author_id,))

    if not years_data:
        return None

    first_year = years_data[0]['year']
    latest_year = years_data[-1]['year']
    career_span = latest_year - first_year + 1
    total_papers = sum(y['papers'] for y in years_data)
    peak_entry = max(years_data, key=lambda x: x['papers'])
    peak_year = peak_entry['year']
    peak_papers = peak_entry['papers']

    # Coauthors counted in the year of their first joint paper
    new_coauthors_by_year = {r['first_year']: r['n'] for r in query("""
    SELECT first_year, COUNT(*) AS n
    FROM (
        SELECT pa2.author_id, MIN(p.year) AS first_year
        FROM publication_authors pa
        JOIN publications p USING(publication_id)
        JOIN publication_authors pa2 USING(publication_id)
        WHERE pa.author_id = ? AND pa2.author_id <> pa.author_id AND p.year IS NOT NULL
        GROUP BY pa2.author_id
    )
    GROUP BY first_year
    """, (author_id,))}

    # 2. Topic distribution over time
    topic_history = query("""
    SELECT 
        p.year,
        t.topic_name,
        t.category,
        COUNT(*) as count
    FROM publication_authors pa
    JOIN publications p USING(publication_id)
    JOIN publication_topics pt USING(publication_id)
    JOIN topics t USING(topic_id)
    WHERE pa.author_id = ? AND p.year IS NOT NULL
    GROUP BY p.year, t.topic_name, t.category
    ORDER BY p.year, count DESC, topic_name
    """, (author_id,))

    # Primary topics overall
    overall_topics = query("""
    SELECT t.topic_name, t.category, atp.publication_count
    FROM author_topics atp
    JOIN topics t USING(topic_id)
    WHERE atp.author_id = ?
    ORDER BY atp.publication_count DESC
    LIMIT 3
    """, (author_id,))
    top_topic_names = [t['topic_name'] for t in overall_topics] or [NO_TOPIC]
    primary_domain = top_topic_names[0]

    # 3. Detect Career Stage
    if career_span <= 7:
        stage = "Early-Career"
        stage_desc = f"First paper in {first_year}; {career_span} years between first and latest paper."
    elif career_span <= 15:
        stage = "Growth Phase"
        stage_desc = f"{career_span} years between first and latest paper."
    elif any(y['year'] >= 2018 and y['papers'] >= 15 for y in years_data):
        stage = "Breakthrough Phase"
        stage_desc = f"{career_span} years between first and latest paper, with at least 15 papers in one year since 2018."
    else:
        stage = "Mature Phase"
        stage_desc = f"{career_span} years between first and latest paper ({first_year}–{latest_year})."

    # 4. Breakthrough Moments Detection
    breakthrough_moments = []
    # Scan for rolling acceleration spikes
    for i in range(1, len(years_data)):
        prev = years_data[i - 1]
        curr = years_data[i]
        year = curr['year']
        growth = ((curr['papers'] - prev['papers']) / max(prev['papers'], 1)) * 100.0

        if growth >= 80.0 and curr['papers'] >= 4:
            new_coauthors = new_coauthors_by_year.get(year, 0)
            topics_in_year = [th['topic_name'] for th in topic_history if th['year'] == year]
            focus_topic = topics_in_year[0] if topics_in_year else primary_domain

            signals = [
                f"{curr['papers']} papers, up from {prev['papers']} in {prev['year']}",
                f"{new_coauthors} first-time coauthors",
                f"Most frequent topic: {focus_topic}"
            ]
            breakthrough_moments.append({
                "year": year,
                "growth_pct": round(growth, 1),
                "papers_in_year": curr['papers'],
                "new_coauthors": new_coauthors,
                "focus_topic": focus_topic,
                "signals": signals,
                "description": f"{curr['papers']} papers in {year}, up from {prev['papers']} in {prev['year']}, with {new_coauthors} first-time coauthors."
            })

    # Sort breakthrough moments by growth and take top 2
    breakthrough_moments.sort(key=lambda x: x['growth_pct'] * x['papers_in_year'], reverse=True)
    top_breakthroughs = breakthrough_moments[:2]

    # 5. Topic Transitions / Career Eras
    eras = []
    if career_span >= 10:
        mid_split = first_year + (career_span // 2)

        early_focus = _main_topic(th for th in topic_history if th['year'] < mid_split)
        late_focus = _main_topic(th for th in topic_history if th['year'] >= mid_split)

        eras.append({
            "era_name": "First half of career",
            "start_year": first_year,
            "end_year": mid_split - 1,
            "primary_focus": early_focus,
            "description": f"Most frequent topic: {early_focus}."
        })
        eras.append({
            "era_name": "Second half of career",
            "start_year": mid_split,
            "end_year": latest_year,
            "primary_focus": late_focus,
            "description": f"Most frequent topic: {late_focus}."
        })
    else:
        eras.append({
            "era_name": "Whole career",
            "start_year": first_year,
            "end_year": latest_year,
            "primary_focus": primary_domain,
            "description": f"Most frequent topic: {primary_domain}."
        })

    # 6. Summary sentence
    author_row = query("SELECT name FROM authors WHERE author_id = ?", (author_id,))
    author_name = author_row[0]['name'] if author_row else "This researcher"

    focuses = [era['primary_focus'] for era in eras]
    if len(set(focuses)) == 2 and NO_TOPIC not in focuses:
        topic_text = f" The most frequent topic changed from {eras[0]['primary_focus']} to {eras[1]['primary_focus']} in the second half of that period."
    elif overall_topics:
        topic_text = f" The most frequent topic is {primary_domain}."
    else:
        topic_text = ""

    narrative = (
        f"{author_name} has {total_papers:,} dated papers in DBLP from {first_year} to {latest_year}.{topic_text} "
        f"The busiest year was {peak_year}, with {peak_papers} papers."
    )

    return {
        "career_stage": stage,
        "career_stage_description": stage_desc,
        "career_span_years": career_span,
        "first_year": first_year,
        "latest_year": latest_year,
        "peak_year": peak_year,
        "peak_papers": peak_papers,
        "breakthrough_moments": top_breakthroughs,
        "topic_transitions": eras,
        "narrative": narrative
    }
