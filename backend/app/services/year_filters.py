"""Parse explicit publication-year constraints for retrieval and SQL filters."""
from __future__ import annotations

import re

_YEAR = r'(?:19|20)\d{2}'
_PATTERNS = (
    ('between', re.compile(rf'\bbetween\s+({_YEAR})(?:\s+(?:and|to|through)\s+|\s*[-–—]\s*)({_YEAR})\b', re.I)),
    ('range', re.compile(rf'\bfrom\s+({_YEAR})(?:\s+(?:to|through|until|and)\s+|\s*[-–—]\s*)({_YEAR})\b', re.I)),
    ('before', re.compile(rf'\b(?:before|prior\s+to|earlier\s+than)\s+({_YEAR})\b', re.I)),
    ('after', re.compile(rf'\b(?:after|later\s+than)\s+({_YEAR})\b', re.I)),
    ('since', re.compile(rf'\b(?:since|starting\s+in|from)\s+({_YEAR})\b', re.I)),
    ('in', re.compile(rf'\b(?:in|during)\s+({_YEAR})\b', re.I)),
)


def parse_year_filter(text: str) -> tuple[dict[str, int | str] | None, re.Match[str] | None]:
    """Return inclusive year bounds plus the matched phrase, if one is explicit."""
    for kind, pattern in _PATTERNS:
        match = pattern.search(text)
        if not match:
            continue
        if kind in {'between', 'range'}:
            year_from, year_to = int(match.group(1)), int(match.group(2))
        elif kind == 'before':
            year_from, year_to = None, int(match.group(1)) - 1
        elif kind == 'after':
            year_from, year_to = int(match.group(1)) + 1, None
        elif kind == 'in':
            year_from = year_to = int(match.group(1))
        else:
            year_from, year_to = int(match.group(1)), None
        return {
            'year_from': year_from,
            'year_to': year_to,
            'description': match.group(0),
        }, match
    return None, None


def strip_year_filter(text: str) -> str:
    """Remove an explicit year constraint so it does not become a search term."""
    _, match = parse_year_filter(text)
    if not match:
        return text.strip()
    cleaned = text[:match.start()] + ' ' + text[match.end():]
    cleaned = re.sub(r'\b(?:published|publication\s+year|publication|year|during)\b', ' ', cleaned, flags=re.I)
    cleaned = re.sub(r'\s+', ' ', cleaned)
    cleaned = re.sub(r'\s+([,.;?!])', r'\1', cleaned)
    return cleaned.strip(' ,.;?!')


def year_where_clause(year_filter: dict[str, int | str] | None, column: str = 'year') -> tuple[str, list[int]]:
    """Build a bound-parameter SQL predicate for an internal year column."""
    if not year_filter:
        return '', []
    clauses: list[str] = []
    params: list[int] = []
    year_from = year_filter.get('year_from')
    year_to = year_filter.get('year_to')
    if year_from is not None:
        clauses.append(f'{column} >= ?')
        params.append(int(year_from))
    if year_to is not None:
        clauses.append(f'{column} <= ?')
        params.append(int(year_to))
    return (' AND ' + ' AND '.join(clauses), params) if clauses else ('', [])
