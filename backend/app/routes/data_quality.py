"""Data quality: record counts, measured completeness, and how each score is calculated."""
from fastapi import APIRouter
from ..schemas.models import (
    DataQualityResponse, DatabaseHealth, MetadataCompletenessAudit, MetricFormulaDoc
)
from ..services.duckdb import query

router = APIRouter(prefix='/api/data-quality', tags=['Data Quality & Trust'])


FORMULAS = [
    MetricFormulaDoc(
        metric_id="momentum_score",
        name="Research Momentum Score",
        formula=r"\text{Momentum} = 100 \cdot \frac{P_{\text{recent}} - P_{\text{hist}}}{P_{\text{hist}} + 8} \times \ln(P_{\text{recent}} + 1) \times S \times \left(1 + \min(0.4,\ 0.02 \cdot C_{\text{recent}})\right)",
        inputs=[
            "P_recent: publications from 2016 to 2025",
            "P_hist: publications before 2016",
            "C_recent: distinct coauthors from 2016 to 2025",
            "S: 1.35 for a career span up to 7 years, 1.15 up to 15 years, otherwise 1.0"
        ],
        interpretation="Ranks researchers whose recent output exceeds their earlier output. It measures volume of publications, not quality.",
        baseline="Calculated for researchers with at least 8 publications from 2016 to 2025.",
        limitations="The weights are project choices. Researchers who share a name can be counted as one person, which inflates the score.",
        confidence_level="Heuristic"
    ),
    MetricFormulaDoc(
        metric_id="similarity_index",
        name="Researcher Similarity Score",
        formula=r"\text{Sim}(A, B) = 0.40 \cdot \cos(\vec{T}_A, \vec{T}_B) + 0.25 \cdot \frac{|V_A \cap V_B|}{|V_A|} + 0.20 \cdot N(A, B) + 0.15 \cdot \max\left(0,\ 1 - \frac{|S_A - S_B|}{25}\right)",
        inputs=[
            "T: publications per topic, using this project's title-based topics",
            "V_A: the 15 venues where researcher A publishes most",
            "N: 1 for direct coauthors, otherwise shared coauthors divided by the smaller coauthor count",
            "S: years between first and last publication"
        ],
        interpretation="A score from 0 to 100. Higher means more similar topics, venues, coauthors and career length.",
        baseline="Compared against the 40 most active researchers in the same topics.",
        limitations="Topics come from keywords in titles. The weights are project choices and have not been validated against human judgment.",
        confidence_level="Heuristic"
    ),
    MetricFormulaDoc(
        metric_id="centrality_bridge",
        name="Network Centrality & Bridge Detection",
        formula=r"C_B(v) = \sum_{s \neq v \neq t} \frac{\sigma_{st}(v)}{\sigma_{st}}",
        inputs=[
            "Geodesic shortest paths between all author nodes in the induced collaboration subgraph"
        ],
        interpretation="Nodes with high betweenness centrality act as structural bridges connecting otherwise isolated scientific communities.",
        baseline="Normalized by $(N-1)(N-2)/2$ for the active ego-network.",
        limitations="Calculated on subgraphs of up to 500 nodes for responsive client performance.",
        confidence_level="Exact for the displayed graph"
    )
]


@router.get('/health', response_model=DatabaseHealth)
def database_health():
    """Retrieve database vital signs and record counts."""
    summary = query("SELECT total_publications, total_authors, total_venues, first_year, last_year FROM dashboard_summary")[0]
    collabs = query("SELECT COUNT(*) as n FROM author_collaboration")[0]['n']

    return DatabaseHealth(
        total_publications=summary['total_publications'],
        total_authors=summary['total_authors'],
        total_venues=summary['total_venues'],
        total_collaborations=collabs,
        active_years_span=f"{summary['first_year']}–{summary['last_year']}",
        storage_engine="DuckDB (read-only)",
        dataset_source="DBLP computer science bibliography"
    )


@router.get('/transparency', response_model=list[MetricFormulaDoc])
def metric_transparency():
    """Return mathematical formula glossary and limitations for all metrics."""
    return FORMULAS


def _completeness_audits() -> list[MetadataCompletenessAudit]:
    """Measure completeness from the database itself; nothing here is an estimate."""
    row = query("""
    SELECT
        COUNT(*) AS total,
        COUNT(*) FILTER (WHERE title IS NOT NULL AND length(trim(title)) > 0) AS titled,
        COUNT(year) AS dated,
        COUNT(venue_id) AS with_venue,
        (SELECT COUNT(DISTINCT publication_id) FROM publication_authors) AS with_author,
        (SELECT COUNT(DISTINCT publication_id) FROM publication_topics) AS with_topic
    FROM publications
    """)[0]
    total = row['total']
    checks = (
        ("Publications", "Has a title", 'titled'),
        ("Publications", "Has a publication year", 'dated'),
        ("Publications", "Linked to a venue", 'with_venue'),
        ("Authorship", "Linked to at least one author", 'with_author'),
        ("Topics", "Matched to a title-based topic", 'with_topic'),
    )
    return [
        MetadataCompletenessAudit(
            dimension=dimension, metric=metric,
            completeness_percentage=round(row[key] * 100.0 / total, 2) if total else 0.0,
            detail=f"{row[key]:,} of {total:,}"
        )
        for dimension, metric, key in checks
    ]


@router.get('', response_model=DataQualityResponse)
def data_quality_overview():
    """Return record counts, measured completeness, and score definitions."""
    return DataQualityResponse(health=database_health(), audits=_completeness_audits(), formulas=FORMULAS)
