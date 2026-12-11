import ipaddress
import re
from typing import List, Optional, Tuple
from urllib.parse import urlparse
import httpx
from bs4 import BeautifulSoup, Tag


def validate_safe_url(raw_url: str) -> str:
    parsed = urlparse(raw_url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError(f"Unsupported or invalid URL: {raw_url}")

    hostname = (parsed.hostname or "").lower()
    if hostname in ("169.254.169.254", "metadata.google.internal", "metadata.goog"):
        raise ValueError("Cloud metadata endpoints are blocked")

    try:
        ip = ipaddress.ip_address(hostname)
        if ip.is_link_local:
            raise ValueError("Link-local IP addresses are blocked")
    except ValueError as exc:
        if "blocked" in str(exc):
            raise
    return parsed.geturl()


def html_to_markdown(html: str) -> Tuple[Optional[str], str]:
    """Converts HTML into clean Markdown while stripping navigation, scripts, and styles."""
    soup = BeautifulSoup(html, "html.parser")
    title_tag = soup.find("title")
    title = title_tag.get_text(" ", strip=True) if title_tag else None

    for noise in soup(["script", "style", "noscript", "svg", "nav", "footer", "aside"]):
        noise.decompose()

    root: Tag = soup.find("main") or soup.find("article") or soup.body or soup
    lines: List[str] = []

    for el in root.find_all(["h1", "h2", "h3", "h4", "p", "pre", "li", "blockquote", "table"]):
        # Skip nested elements already handled by parent pre/table
        if el.name != "table" and el.find_parent(["pre", "table"]):
            continue

        if el.name in ("h1", "h2", "h3", "h4"):
            level = int(el.name[1])
            text = el.get_text(" ", strip=True)
            if text:
                lines.append(f"{'#' * level} {text}")
        elif el.name == "pre":
            code = el.get_text("\n", strip=False).strip()
            if code:
                lines.append(f"```\n{code}\n```")
        elif el.name == "table":
            rows = el.find_all("tr")
            md_rows: List[str] = []
            for idx, row in enumerate(rows):
                cells = [c.get_text(" ", strip=True).replace("|", "\\|") for c in row.find_all(["th", "td"])]
                if not cells:
                    continue
                md_rows.append("| " + " | ".join(cells) + " |")
                if idx == 0:
                    md_rows.append("| " + " | ".join("---" for _ in cells) + " |")
            if md_rows:
                lines.append("\n".join(md_rows))
        elif el.name == "li":
            text = el.get_text(" ", strip=True)
            if text:
                lines.append(f"- {text}")
        elif el.name == "blockquote":
            text = el.get_text(" ", strip=True)
            if text:
                lines.append(f"> {text}")
        elif el.name == "p":
            text = el.get_text(" ", strip=True)
            if text:
                lines.append(text)

    markdown = re.sub(r"\n{3,}", "\n\n", "\n\n".join(lines)).strip()
    if not markdown:
        markdown = re.sub(r"\s+", " ", root.get_text(" ", strip=True)).strip()
    return title, markdown


async def fetch_url_as_markdown(url: str, timeout_s: float = 15.0) -> Tuple[Optional[str], str]:
    safe_url = validate_safe_url(url)
    async with httpx.AsyncClient(follow_redirects=True, timeout=timeout_s) as client:
        res = await client.get(
            safe_url,
            headers={"User-Agent": "KnowlyBot/1.0 (+https://knowly.local)"},
        )
        res.raise_for_status()
        content_type = res.headers.get("content-type", "").lower()
        body = res.text[:2_000_000]
        if "text/plain" in content_type or "text/markdown" in content_type:
            return None, body.strip()
        return html_to_markdown(body)


async def extract_sitemap_urls(sitemap_url: str, max_urls: int = 15) -> List[str]:
    safe_url = validate_safe_url(sitemap_url)
    async with httpx.AsyncClient(follow_redirects=True, timeout=15.0) as client:
        res = await client.get(safe_url)
        res.raise_for_status()
        soup = BeautifulSoup(res.text[:2_000_000], "html.parser")
        locs = [loc.get_text(strip=True) for loc in soup.find_all("loc")]
        return [u for u in locs if u.startswith(("http://", "https://"))][:max_urls]

