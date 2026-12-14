import ipaddress
import os
import re
import socket
from typing import Any, Callable, List, Optional, Tuple
from urllib.parse import urlparse

import httpx
from bs4 import BeautifulSoup, Tag
import trafilatura

_METADATA_HOSTNAMES = frozenset({
    "169.254.169.254",
    "metadata.google.internal",
    "metadata.goog",
    "instance-data",
})

_INTERNAL_HOSTNAMES = frozenset({
    "localhost",
    "localhost.localdomain",
    "ip6-localhost",
    "ip6-loopback",
})

_INTERNAL_SUFFIXES = (".localhost", ".local", ".internal", ".localdomain")
_CGNAT_NETWORK = ipaddress.ip_network("100.64.0.0/10")


def _allow_private_connectors() -> bool:
    return os.getenv("ALLOW_PRIVATE_NETWORK_CONNECTORS", "").lower() == "true"


def _normalize_ip(raw_ip: str) -> ipaddress.IPv4Address | ipaddress.IPv6Address:
    clean = raw_ip.strip().split("%", 1)[0]
    parsed = ipaddress.ip_address(clean)
    if isinstance(parsed, ipaddress.IPv6Address) and parsed.ipv4_mapped is not None:
        return parsed.ipv4_mapped
    return parsed


def _assert_safe_ip(raw_ip: str, allow_private: bool) -> None:
    ip = _normalize_ip(raw_ip)

    if ip.is_link_local:
        raise ValueError("Cloud metadata / link-local IP addresses are blocked")

    if allow_private:
        return

    is_cgnat = isinstance(ip, ipaddress.IPv4Address) and ip in _CGNAT_NETWORK
    if (
        is_cgnat
        or ip.is_private
        or ip.is_loopback
        or ip.is_reserved
        or ip.is_multicast
        or ip.is_unspecified
    ):
        raise ValueError(f"Private or reserved IP address ({ip}) is blocked by SSRF guard")


def validate_safe_url(raw_url: str) -> str:
    parsed = urlparse(raw_url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError(f"Unsupported or invalid URL: {raw_url}")

    hostname = (parsed.hostname or "").strip().lower()
    if not hostname:
        raise ValueError(f"Missing hostname in URL: {raw_url}")

    if hostname in _METADATA_HOSTNAMES or hostname.startswith("169.254."):
        raise ValueError("Cloud metadata endpoints are blocked")

    allow_private = _allow_private_connectors()

    if not allow_private and (
        hostname in _INTERNAL_HOSTNAMES or hostname.endswith(_INTERNAL_SUFFIXES)
    ):
        raise ValueError(f"Internal hostname ({hostname}) is blocked by SSRF guard")

    try:
        _assert_safe_ip(hostname, allow_private)
    except ValueError as exc:
        if "blocked" in str(exc):
            raise

    return parsed.geturl()


def resolve_and_validate_url(
    raw_url: str,
    resolver: Callable[..., Any] = socket.getaddrinfo,
) -> str:
    safe_url = validate_safe_url(raw_url)
    parsed = urlparse(safe_url)
    hostname = (parsed.hostname or "").strip().lower()
    allow_private = _allow_private_connectors()

    try:
        ipaddress.ip_address(hostname.split("%", 1)[0])
        return safe_url
    except ValueError:
        pass

    try:
        addr_info = resolver(hostname, None)
    except OSError as exc:
        raise ValueError(f"DNS resolution failed for {hostname}: {exc}") from exc

    if not addr_info:
        raise ValueError(f"DNS resolution returned no addresses for {hostname}")

    for entry in addr_info:
        sockaddr = entry[4]
        resolved_ip = sockaddr[0] if isinstance(sockaddr, (tuple, list)) and sockaddr else None
        if resolved_ip:
            _assert_safe_ip(str(resolved_ip), allow_private)

    return safe_url


async def _ssrf_request_hook(request: httpx.Request) -> None:
    resolve_and_validate_url(str(request.url))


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


def extract_html_content(html: str, source_url: Optional[str] = None) -> Tuple[Optional[str], str]:
    """
    Primary boilerplate-free web article extractor powered by trafilatura,
    with deterministic BeautifulSoup Markdown fallback for sparse or structured snippets.
    """
    fallback_title, fallback_md = html_to_markdown(html)
    try:
        extracted = trafilatura.extract(
            html,
            url=source_url,
            output_format="markdown",
            include_tables=True,
            include_links=True,
            include_comments=False,
        )
        metadata = trafilatura.extract_metadata(html, default_url=source_url)
        title = (metadata.title if metadata and metadata.title else None) or fallback_title
        if extracted and len(extracted.strip()) >= max(80, int(len(fallback_md) * 0.55)):
            return title, extracted.strip()
    except Exception:
        pass

    return fallback_title, fallback_md


async def fetch_url_as_markdown(url: str, timeout_s: float = 15.0) -> Tuple[Optional[str], str]:
    safe_url = resolve_and_validate_url(url)
    async with httpx.AsyncClient(
        follow_redirects=True,
        timeout=timeout_s,
        event_hooks={"request": [_ssrf_request_hook]},
    ) as client:
        res = await client.get(
            safe_url,
            headers={"User-Agent": "KnowlyBot/1.0 (+https://knowly.local)"},
        )
        res.raise_for_status()
        content_type = res.headers.get("content-type", "").lower()
        body = res.text[:2_000_000]
        if "text/plain" in content_type or "text/markdown" in content_type:
            return None, body.strip()
        return extract_html_content(body, source_url=safe_url)


async def extract_sitemap_urls(sitemap_url: str, max_urls: int = 15) -> List[str]:
    safe_url = resolve_and_validate_url(sitemap_url)
    async with httpx.AsyncClient(
        follow_redirects=True,
        timeout=15.0,
        event_hooks={"request": [_ssrf_request_hook]},
    ) as client:
        res = await client.get(safe_url)
        res.raise_for_status()
        soup = BeautifulSoup(res.text[:2_000_000], "html.parser")
        locs = [loc.get_text(strip=True) for loc in soup.find_all("loc")]
        safe_locs: List[str] = []
        for candidate in locs:
            try:
                safe_locs.append(validate_safe_url(candidate))
            except ValueError:
                continue
            if len(safe_locs) >= max_urls:
                break
        return safe_locs
