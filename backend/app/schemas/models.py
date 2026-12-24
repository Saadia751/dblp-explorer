from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator


class Author(BaseModel):
    author_id: int
    name: str
    papers: int
    venue_share: float | None = None


class Venue(BaseModel):
    venue_id: int
    name: str
    papers: int


class Activity(BaseModel):
    year: int
    count: int
    growth_rate: int | float | None = None


class Collaborator(Author):
    shared_papers: int
    coauthorship_share: float | None = None


class AuthorProductivityPoint(BaseModel):
    year: int
    papers: int
    avg_coauthors: float
    solo_papers: int
    collaborative_papers: int


class AuthorProfile(BaseModel):
    id: int
    author_id: int
    name: str
    total_publications: int
    papers: int
    first_publication_year: int | None
    last_publication_year: int | None
    active_years: int
    career_duration: int
    collaborator_count: int
    collaboration_strength: int
    top_venues: list[Venue]
    yearly_activity: list[Activity]
    collaborators: list[Collaborator]
    total_solo_papers: int = 0
    total_collaborative_papers: int = 0
    collaboration_ratio: float = 0.0
    average_coauthors_per_paper: float = 0.0
    productivity_breakdown: list[AuthorProductivityPoint] = []
    # New Intelligence fields
    primary_topics: list[dict] = []
    # Extended Strategic Intelligence
    career_intelligence: dict[str, Any] | None = None


class VenueProfile(BaseModel):
    id: int
    name: str
    total_publications: int
    first_publication_year: int | None
    last_publication_year: int | None
    active_years: int
    author_count: int
    yearly_growth: list[Activity]
    top_authors: list[Author]
    peak_year: int | None = None
    peak_publications: int | None = None
    top_topics: list[dict] = []


class GrowthRow(BaseModel):
    id: int
    name: str
    historical_publications: int
    recent_publications: int
    growth_rate: int | float | None = None


class GrowthPage(BaseModel):
    items: list[GrowthRow]
    total: int
    limit: int
    offset: int
    recent_start: int
    recent_end: int
    historical_end: int
    minimum_recent: int
    methodology: str


class Decade(BaseModel):
    decade: int
    publications: int
    authors: int
    venues: int
    average_authors_per_paper: float
    observed_through: int | None


class CollaborationEvolutionPoint(BaseModel):
    year: int
    publications: int
    unique_authors: int
    total_authorships: int
    average_authors_per_paper: float


class TeamDistribution(BaseModel):
    category: str
    count: int
    percentage: float


class GraphNode(BaseModel):
    id: str
    name: str
    publications: int
    collaborators: int
    community_id: int = 1
    community_label: str = "Core Cluster"
    degree_centrality: float = 0.0
    betweenness_centrality: float = 0.0
    pagerank: float = 0.0
    is_bridge: bool = False


class GraphEdge(BaseModel):
    source: str
    target: str
    weight: int


class Graph(BaseModel):
    center_id: str
    nodes: list[GraphNode]
    edges: list[GraphEdge]
    matching_collaborators: int
    truncated: bool
    start_year: int | None
    end_year: int | None
    communities: list[dict] = []
    bridge_nodes: list[str] = []


class Insight(BaseModel):
    title: str
    observation: str
    methodology: str
    href: str


class Insights(BaseModel):
    through_year: int
    items: list[Insight]


class PublicationGrowthPoint(BaseModel):
    year: int
    publication_count: int
    growth_percentage: float | None = None


class PublicationTypeTimelinePoint(BaseModel):
    year: int
    type: str | None
    count: int


class AuthorRankingItem(BaseModel):
    author_id: int
    name: str
    papers: int
    collaborators: int | None = None
    career_span: int | None = None
    first_year: int | None = None
    last_year: int | None = None


class AuthorScatterPoint(BaseModel):
    author_id: int
    name: str
    papers: int
    collaborators: int


class CollabWeightBucket(BaseModel):
    bucket: str
    count: int
    percentage: float | None = None


class StrongestPair(BaseModel):
    author1: str
    author2: str
    weight: int


class NetworkStats(BaseModel):
    total_researchers: int
    total_collaborations: int
    avg_collaborators_per_researcher: float
    strongest_pair: StrongestPair | None = None
    weight_distribution: list[CollabWeightBucket] = []


class VenueHeatmapPoint(BaseModel):
    venue: str
    year: int
    count: int


# ====================================================================
# NEW RESEARCH INTELLIGENCE SCHEMAS
# ====================================================================

# Topics
class TopicKeyword(BaseModel):
    keyword: str
    weight: float


class Topic(BaseModel):
    topic_id: int
    topic_name: str
    category: str
    description: str
    first_seen_year: int | None = None
    latest_activity_year: int | None = None
    publication_count: int = 0
    growth_rate: int | float | None = None


class TopicProfile(BaseModel):
    topic_id: int
    topic_name: str
    category: str
    description: str
    publication_count: int
    growth_rate: int | float | None = None
    first_seen_year: int | None
    latest_activity_year: int | None
    top_researchers: list[Author]
    top_venues: list[Venue]
    yearly_growth: list[Activity]
    related_topics: list[dict]


class TopicTimelineSeries(BaseModel):
    topic_id: int
    topic_name: str
    category: str
    yearly_data: list[dict]


# Author Momentum
class AuthorMomentumItem(BaseModel):
    author_id: int
    name: str
    momentum_rank: int
    momentum_score: int | float
    damped_growth_rate: int | float
    raw_growth_rate: int | float | None = None
    recent_publications: int
    historical_publications: int
    recent_collaborators: int
    career_stage: str
    career_span: int
    primary_topic: str | None = None
    explanation: str


class AuthorMomentumPage(BaseModel):
    items: list[AuthorMomentumItem]
    total: int
    limit: int
    offset: int


class ResearcherCatalogItem(BaseModel):
    author_id: int
    name: str
    papers: int
    career_stage: str | None = None
    career_span: int | None = None
    primary_topic: str | None = None


class ResearcherCatalogPage(BaseModel):
    items: list[ResearcherCatalogItem]
    total: int
    limit: int
    offset: int


# Publications & Search
class PublicationAuthor(BaseModel):
    author_id: int
    name: str


class PublicationItem(BaseModel):
    publication_id: int
    title: str
    year: int | None = None
    type: str | None = None
    venue_id: int | None = None
    venue_name: str | None = None
    authors: list[PublicationAuthor] = []
    topics: list[dict] = []
    dblp_url: str | None = None


class PublicationDetail(BaseModel):
    publication_id: int
    title: str
    year: int | None = None
    type: str | None = None
    venue_id: int | None = None
    venue_name: str | None = None
    authors: list[PublicationAuthor] = []
    topics: list[dict] = []
    dblp_url: str | None = None
    related_papers: list[PublicationItem] = []


class PublicationSearchResponse(BaseModel):
    items: list[PublicationItem]
    total: int
    limit: int
    offset: int


class SearchResults(BaseModel):
    authors: list[Author]
    venues: list[Venue]
    papers_available: bool = True
    papers: list[PublicationItem] = []


# AI Research Assistant
class AssistantQueryRequest(BaseModel):
    model_config = ConfigDict(extra='forbid', hide_input_in_errors=True)
    query: str = Field(min_length=3, max_length=1000)

    @field_validator('query')
    @classmethod
    def trim_question(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 3:
            raise ValueError('Query must contain at least 3 non-padding characters')
        return value


class AssistantMetric(BaseModel):
    label: str
    value: str
    detail: str | None = None


class AssistantDataPoint(BaseModel):
    name: str
    value: float
    secondary: float | None = None
    category: str | None = None


class AssistantChart(BaseModel):
    type: str
    title: str
    x_label: str | None = None
    y_label: str | None = None
    data: list[AssistantDataPoint] = []


class AssistantEntityLink(BaseModel):
    kind: str
    id: str
    title: str
    subtitle: str | None = None
    href: str


class AssistantSource(BaseModel):
    model_config = ConfigDict(extra='forbid')
    kind: Literal['author', 'venue', 'paper', 'topic']
    id: int
    title: str
    href: str
    detail: str | None = None
    abstract: str | None = None


class AssistantCalculation(BaseModel):
    model_config = ConfigDict(extra='forbid')
    description: str
    filters: dict[str, Any] = Field(default_factory=dict)
    database_version: str
    result: dict[str, Any] = Field(default_factory=dict)


class AssistantClaim(BaseModel):
    model_config = ConfigDict(extra='forbid')
    claim_id: str
    text: str
    source_refs: list[str] = Field(default_factory=list)
    calculation_refs: list[int] = Field(default_factory=list)


class AssistantQueryResponse(BaseModel):
    model_config = ConfigDict(extra='forbid')
    status: Literal['answered', 'ambiguous', 'not_found', 'insufficient_evidence', 'outside_scope', 'unavailable']
    answer: str
    request_id: str
    limitation_code: str | None = None
    sources: list[AssistantSource] = Field(default_factory=list)
    calculations: list[AssistantCalculation] = Field(default_factory=list)
    claims: list[AssistantClaim] = Field(default_factory=list)
    is_all_papers: bool = False
    export_query: str | None = None


class AssistantExportRequest(BaseModel):
    query: str | None = None
    publication_ids: list[int] | None = None
    # Each exported paper can cost one lookup at an outside service.
    limit: int = Field(150, ge=1, le=500)
    format: Literal['xlsx', 'csv'] = 'xlsx'


# ====================================================================
# STRATEGIC SCIENTIFIC INTELLIGENCE SCHEMAS
# ====================================================================

# Career Intelligence
class BreakthroughMoment(BaseModel):
    year: int
    growth_pct: float
    papers_in_year: int
    new_coauthors: int
    focus_topic: str
    signals: list[str]
    description: str


class TopicTransitionEra(BaseModel):
    era_name: str
    start_year: int
    end_year: int
    primary_focus: str
    description: str


class CareerIntelligence(BaseModel):
    career_stage: str
    career_stage_description: str
    career_span_years: int
    first_year: int
    latest_year: int
    peak_year: int
    peak_papers: int
    breakthrough_moments: list[BreakthroughMoment] = []
    topic_transitions: list[TopicTransitionEra] = []
    narrative: str


# Researcher Similarity
class SimilarResearcher(BaseModel):
    author_id: int
    name: str
    similarity_score: int
    papers: int
    primary_topic: str | None = None
    topic_overlap_pct: float
    venue_overlap_pct: float
    reasons: list[str] = []
    shared_topics: list[str] = []
    shared_venues: list[str] = []


# Data Quality & Trust
class DatabaseHealth(BaseModel):
    total_publications: int
    total_authors: int
    total_venues: int
    total_collaborations: int
    active_years_span: str
    storage_engine: str
    dataset_source: str


class MetadataCompletenessAudit(BaseModel):
    dimension: str
    metric: str
    completeness_percentage: float
    detail: str


class MetricFormulaDoc(BaseModel):
    metric_id: str
    name: str
    formula: str
    inputs: list[str]
    interpretation: str
    baseline: str
    limitations: str
    confidence_level: str


class DataQualityResponse(BaseModel):
    health: DatabaseHealth
    audits: list[MetadataCompletenessAudit]
    formulas: list[MetricFormulaDoc]
