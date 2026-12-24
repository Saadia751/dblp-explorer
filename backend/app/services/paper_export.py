"""Excel and CSV files for a list of papers, with authors and abstracts filled in."""
import csv
import io
import re
from contextlib import closing

from ..database import get_connection
from .abstract_service import get_or_fetch_abstracts_batch
from .agentic_rag import _extract_all_papers_topic, _fetch_all_topic_papers

HEADERS = ["DBLP ID", "Title", "Authors", "Year", "Venue", "Type", "DBLP Key", "Abstract", "DBLP Link"]


def _row(paper: dict) -> list:
    """One paper's values, in the order of HEADERS."""
    db_key = paper.get("db_key", "")
    fields = ("publication_id", "title", "authors", "year", "venue_name", "type", "db_key", "abstract")
    return [*(paper.get(name, "") for name in fields), f"https://dblp.org/rec/{db_key}" if db_key else ""]


def _excel_file(papers: list[dict], label: str) -> io.BytesIO:
    import openpyxl
    from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
    from openpyxl.utils import get_column_letter

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "DBLP Papers"
    ws.views.sheetView[0].showGridLines = True

    # Title Banner Row
    ws.merge_cells("A1:I1")
    title_cell = ws["A1"]
    title_cell.value = f"DBLP Research Intelligence — {label}"
    title_cell.font = Font(name="Segoe UI", size=14, bold=True, color="1E3A8A")
    title_cell.alignment = Alignment(horizontal="left", vertical="center")
    ws.row_dimensions[1].height = 30

    # Header Row
    ws.append([])  # row 2 spacer
    ws.row_dimensions[2].height = 10

    ws.append(HEADERS)  # row 3 headers
    ws.row_dimensions[3].height = 26

    header_font = Font(name="Segoe UI", size=11, bold=True, color="FFFFFF")
    header_fill = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid")
    header_align = Alignment(horizontal="center", vertical="center", wrap_text=True)
    thin_border = Border(
        left=Side(style='thin', color='CBD5E1'),
        right=Side(style='thin', color='CBD5E1'),
        top=Side(style='thin', color='CBD5E1'),
        bottom=Side(style='thin', color='CBD5E1')
    )

    for col_idx in range(1, len(HEADERS) + 1):
        cell = ws.cell(row=3, column=col_idx)
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = header_align
        cell.border = thin_border

    # Data Rows
    row_font = Font(name="Segoe UI", size=10)
    alt_fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")
    white_fill = PatternFill(start_color="FFFFFF", end_color="FFFFFF", fill_type="solid")

    for i, p in enumerate(papers, start=4):
        ws.append(_row(p))
        ws.row_dimensions[i].height = 42 if p.get("abstract") else 22
        current_fill = alt_fill if i % 2 == 0 else white_fill

        for col_idx in range(1, len(HEADERS) + 1):
            cell = ws.cell(row=i, column=col_idx)
            cell.font = row_font
            cell.fill = current_fill
            cell.border = thin_border
            if col_idx in (1, 4, 6):
                cell.alignment = Alignment(horizontal="center", vertical="top")
            elif col_idx in (2, 8):
                cell.alignment = Alignment(horizontal="left", vertical="top", wrap_text=True)
            elif col_idx == 9 and p.get("db_key"):
                cell.alignment = Alignment(horizontal="left", vertical="top")
                cell.font = Font(name="Segoe UI", size=10, color="2563EB", underline="single")
            else:
                cell.alignment = Alignment(horizontal="left", vertical="top")

    # Column Widths
    col_widths = {
        1: 12,
        2: 45,
        3: 32,
        4: 10,
        5: 25,
        6: 14,
        7: 24,
        8: 70,
        9: 35,
    }
    for col_idx, width in col_widths.items():
        col_letter = get_column_letter(col_idx)
        ws.column_dimensions[col_letter].width = width

    bio = io.BytesIO()
    wb.save(bio)
    bio.seek(0)
    return bio


def _csv_file(papers: list[dict]) -> io.BytesIO:
    output = io.StringIO()
    writer = csv.writer(output, quoting=csv.QUOTE_MINIMAL)
    writer.writerow(HEADERS)
    writer.writerows(_row(p) for p in papers)
    return io.BytesIO(output.getvalue().encode("utf-8-sig"))


def build_export(query: str | None, publication_ids: list[int] | None, limit: int,
                 export_format: str) -> tuple[io.BytesIO, str, str]:
    """Return the file, its media type and its name, for selected papers or for a topic."""
    papers: list[dict] = []
    label = "DBLP Publications"

    if publication_ids:
        label = f"{len(publication_ids)} Selected Publications"
        with closing(get_connection()) as conn:
            pids = publication_ids[:limit]
            placeholders = ",".join("?" for _ in pids)
            rows = conn.execute(f"""
                SELECT p.publication_id, p.db_key, p.title, p.year, p.type, COALESCE(v.name, '') as venue_name
                FROM publications p
                LEFT JOIN venues v ON p.venue_id = v.venue_id
                WHERE p.publication_id IN ({placeholders})
                ORDER BY p.year DESC NULLS LAST, p.publication_id DESC
            """, pids).fetchall()
            papers = [
                {
                    "publication_id": r[0],
                    "db_key": r[1],
                    "title": r[2],
                    "year": r[3],
                    "type": r[4],
                    "venue_name": r[5],
                }
                for r in rows
            ]
    elif query:
        clean_topic = _extract_all_papers_topic(query)
        label = f"Topic: {clean_topic}"
        papers = _fetch_all_topic_papers(clean_topic, limit=limit)

    # 1. Fetch authors
    if papers:
        pids = [p["publication_id"] for p in papers]
        with closing(get_connection()) as conn:
            placeholders = ",".join("?" for _ in pids)
            rows = conn.execute(f"""
                SELECT pa.publication_id, string_agg(a.name, ', ' ORDER BY pa.rowid) as authors
                FROM publication_authors pa
                JOIN authors a ON pa.author_id = a.author_id
                WHERE pa.publication_id IN ({placeholders})
                GROUP BY pa.publication_id
            """, pids).fetchall()
            auth_map = dict(rows)
            for p in papers:
                p["authors"] = auth_map.get(p["publication_id"], "")

        # 2. Fetch scientific abstracts
        abs_map = get_or_fetch_abstracts_batch(papers, max_workers=6)
        for p in papers:
            p["abstract"] = abs_map.get(p["db_key"], "")

    safe_filename = re.sub(r'[^a-zA-Z0-9_\-]+', '_', label.strip())[:40].strip('_') or "papers"
    if export_format.strip().lower() == "csv":
        return _csv_file(papers), "text/csv; charset=utf-8", f"dblp_{safe_filename}.csv"
    media_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    return _excel_file(papers, label), media_type, f"dblp_{safe_filename}.xlsx"
