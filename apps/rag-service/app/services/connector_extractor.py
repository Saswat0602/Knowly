from __future__ import annotations

import csv
import io
from typing import Any, Dict, List, Optional
import httpx
from app.services.extractor import DocumentExtractor

NOTION_API_BASE = "https://api.notion.com/v1"
NOTION_VERSION = "2022-06-28"
GDRIVE_API_BASE = "https://www.googleapis.com/drive/v3"


def _rich_text_to_str(rich_text: List[Dict[str, Any]]) -> str:
    return "".join(str(seg.get("plain_text") or "") for seg in rich_text).strip()


def _extract_notion_page_title(page_obj: Dict[str, Any], fallback_id: str) -> str:
    props = page_obj.get("properties")
    if isinstance(props, dict):
        for prop in props.values():
            if isinstance(prop, dict) and prop.get("type") == "title":
                title_text = _rich_text_to_str(prop.get("title") or [])
                if title_text:
                    return title_text
    return f"Notion Page {fallback_id[:8]}"


def notion_blocks_to_markdown(blocks: List[Dict[str, Any]]) -> str:
    """Converts Notion API block objects into clean Markdown preserving headings, lists, and code."""
    lines: List[str] = []
    for block in blocks:
        btype = block.get("type")
        if not isinstance(btype, str):
            continue
        payload = block.get(btype)
        if not isinstance(payload, dict):
            if btype == "divider":
                lines.append("---")
            continue

        text = _rich_text_to_str(payload.get("rich_text") or [])
        if btype == "heading_1" and text:
            lines.append(f"# {text}")
        elif btype == "heading_2" and text:
            lines.append(f"## {text}")
        elif btype == "heading_3" and text:
            lines.append(f"### {text}")
        elif btype == "bulleted_list_item" and text:
            lines.append(f"- {text}")
        elif btype == "numbered_list_item" and text:
            lines.append(f"1. {text}")
        elif btype == "to_do" and text:
            box = "x" if payload.get("checked") else " "
            lines.append(f"- [{box}] {text}")
        elif btype == "quote" and text:
            lines.append(f"> {text}")
        elif btype == "callout" and text:
            lines.append(f"> {text}")
        elif btype == "code":
            lang = str(payload.get("language") or "")
            if text:
                lines.append(f"```{lang}\n{text}\n```")
        elif btype == "paragraph" and text:
            lines.append(text)
    return "\n\n".join(lines).strip()


def _csv_to_markdown_table(raw_csv: str) -> str:
    rows = [r for r in csv.reader(io.StringIO(raw_csv)) if any(cell.strip() for cell in r)]
    if not rows:
        return ""
    header = rows[0]
    md = [
        "| " + " | ".join(c.replace("|", "\\|").strip() for c in header) + " |",
        "| " + " | ".join("---" for _ in header) + " |",
    ]
    for row in rows[1:]:
        padded = row + [""] * max(0, len(header) - len(row))
        md.append("| " + " | ".join(c.replace("|", "\\|").strip() for c in padded[: len(header)]) + " |")
    return "\n".join(md)


async def extract_notion_pages(
    api_token: str,
    database_id: Optional[str] = None,
    page_ids: Optional[List[str]] = None,
    max_pages: int = 15,
    client: Optional[httpx.AsyncClient] = None,
) -> List[Dict[str, str]]:
    headers = {
        "Authorization": f"Bearer {api_token.strip()}",
        "Notion-Version": NOTION_VERSION,
        "Content-Type": "application/json",
    }

    owns_client = client is None
    http = client or httpx.AsyncClient(timeout=20.0)
    try:
        discovered: List[Dict[str, Any]] = []
        if database_id and database_id.strip():
            db_res = await http.post(
                f"{NOTION_API_BASE}/databases/{database_id.strip()}/query",
                headers=headers,
                json={"page_size": max_pages},
            )
            db_res.raise_for_status()
            discovered.extend(db_res.json().get("results") or [])

        explicit_ids = [p.strip() for p in (page_ids or []) if p and p.strip()]
        seen_ids = {str(p.get("id")) for p in discovered if p.get("id")}
        for pid in explicit_ids:
            if pid not in seen_ids and len(discovered) < max_pages:
                p_res = await http.get(f"{NOTION_API_BASE}/pages/{pid}", headers=headers)
                if p_res.is_success:
                    discovered.append(p_res.json())
                    seen_ids.add(pid)

        pages: List[Dict[str, str]] = []
        for page_obj in discovered[:max_pages]:
            pid = str(page_obj.get("id") or "").strip()
            if not pid:
                continue
            title = _extract_notion_page_title(page_obj, pid)
            blocks_res = await http.get(
                f"{NOTION_API_BASE}/blocks/{pid}/children?page_size=100",
                headers=headers,
            )
            if not blocks_res.is_success:
                continue
            markdown = notion_blocks_to_markdown(blocks_res.json().get("results") or [])
            if not markdown:
                continue
            source_url = str(page_obj.get("url") or f"https://www.notion.so/{pid.replace('-', '')}")
            pages.append({"url": source_url, "title": title, "markdown": markdown})
        return pages
    finally:
        if owns_client:
            await http.aclose()


async def extract_gdrive_files(
    access_token: str,
    folder_id: str,
    max_files: int = 15,
    client: Optional[httpx.AsyncClient] = None,
) -> List[Dict[str, str]]:
    headers = {"Authorization": f"Bearer {access_token.strip()}"}
    clean_folder = folder_id.strip().replace("'", "")
    query = f"'{clean_folder}' in parents and trashed = false"

    owns_client = client is None
    http = client or httpx.AsyncClient(timeout=25.0)
    try:
        list_res = await http.get(
            f"{GDRIVE_API_BASE}/files",
            headers=headers,
            params={
                "q": query,
                "pageSize": max_files,
                "fields": "files(id,name,mimeType,webViewLink)",
            },
        )
        list_res.raise_for_status()
        files = (list_res.json().get("files") or [])[:max_files]

        pages: List[Dict[str, str]] = []
        for item in files:
            fid = str(item.get("id") or "").strip()
            name = str(item.get("name") or fid)
            mime = str(item.get("mimeType") or "")
            source_url = str(item.get("webViewLink") or f"https://drive.google.com/file/d/{fid}/view")
            if not fid or mime == "application/vnd.google-apps.folder":
                continue

            markdown = ""
            if mime == "application/vnd.google-apps.document":
                exp_res = await http.get(
                    f"{GDRIVE_API_BASE}/files/{fid}/export",
                    headers=headers,
                    params={"mimeType": "text/markdown"},
                )
                if not exp_res.is_success:
                    exp_res = await http.get(
                        f"{GDRIVE_API_BASE}/files/{fid}/export",
                        headers=headers,
                        params={"mimeType": "text/plain"},
                    )
                if exp_res.is_success:
                    markdown = exp_res.text.strip()
            elif mime == "application/vnd.google-apps.spreadsheet":
                exp_res = await http.get(
                    f"{GDRIVE_API_BASE}/files/{fid}/export",
                    headers=headers,
                    params={"mimeType": "text/csv"},
                )
                if exp_res.is_success:
                    markdown = _csv_to_markdown_table(exp_res.text)
            else:
                dl_res = await http.get(
                    f"{GDRIVE_API_BASE}/files/{fid}",
                    headers=headers,
                    params={"alt": "media"},
                )
                if dl_res.is_success:
                    lower_name = name.lower()
                    if mime == "application/pdf" or lower_name.endswith(".pdf"):
                        extracted = DocumentExtractor.extract(dl_res.content, "PDF")
                        markdown = "\n\n".join(txt for _p, txt in extracted if txt).strip()
                    elif "wordprocessingml" in mime or lower_name.endswith(".docx"):
                        extracted = DocumentExtractor.extract(dl_res.content, "DOCX")
                        markdown = "\n\n".join(txt for _p, txt in extracted if txt).strip()
                    else:
                        markdown = dl_res.text.strip()

            if markdown:
                pages.append({"url": source_url, "title": name, "markdown": markdown})

        return pages
    finally:
        if owns_client:
            await http.aclose()

