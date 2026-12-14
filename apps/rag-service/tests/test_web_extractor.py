import socket
import pytest
from app.services.web_extractor import (
    extract_html_content,
    html_to_markdown,
    resolve_and_validate_url,
    validate_safe_url,
)


def test_html_to_markdown_strips_noise_and_keeps_structure():
    html = """
    <html>
      <head><title>Knowly Docs</title><style>body{}</style></head>
      <body>
        <nav>Menu</nav>
        <main>
          <h1>Overview</h1>
          <p>Knowly supports hybrid retrieval.</p>
          <table><tr><th>Store</th><th>Role</th></tr><tr><td>Chroma</td><td>Vectors</td></tr></table>
          <pre><code>pnpm dev</code></pre>
        </main>
        <footer>Copyright</footer>
      </body>
    </html>
    """
    title, md = html_to_markdown(html)
    assert title == "Knowly Docs"
    assert "# Overview" in md
    assert "Knowly supports hybrid retrieval." in md
    assert "| Chroma | Vectors |" in md
    assert "pnpm dev" in md
    assert "Menu" not in md
    assert "Copyright" not in md


def test_extract_html_content_uses_trafilatura_and_strips_boilerplate():
    article_html = """
    <html>
      <head><title>Vector Architecture</title></head>
      <body>
        <header><nav>Home Pricing Login Sign Up Subscribe Newsletter</nav></header>
        <article>
          <h1>Vector Architecture at Knowly</h1>
          <p>Knowly pairs ChromaDB dense HNSW indices with PostgreSQL pgvector hybrid full-text search so enterprise teams retrieve grounded answers with low latency.</p>
          <p>Every citation badge is deterministically checked against retrieved source chunks before being stored in conversation history.</p>
        </article>
        <footer>Copyright 2026 Terms Privacy Cookies</footer>
      </body>
    </html>
    """
    title, md = extract_html_content(article_html, source_url="https://example.com/blog/vector")
    assert title is not None and "Vector Architecture" in title
    assert "ChromaDB" in md
    assert "deterministically checked" in md
    assert "Subscribe Newsletter" not in md


def test_extract_html_content_falls_back_on_sparse_snippet():
    sparse_html = "<html><head><title>Short Note</title></head><body><p>Brief doc.</p></body></html>"
    title, md = extract_html_content(sparse_html)
    assert title == "Short Note"
    assert "Brief doc." in md


def test_validate_safe_url_blocks_metadata_private_cidrs_and_internal_hosts():
    blocked_urls = [
        "http://169.254.169.254/latest/meta-data/",
        "http://metadata.google.internal/",
        "http://instance-data/",
        "http://localhost:8080/admin",
        "http://service.internal/metrics",
        "http://nas.local/",
        "http://127.0.0.1:4000/",
        "http://10.0.0.4/",
        "http://172.16.12.1/",
        "http://192.168.1.1/",
        "http://100.64.0.10/",
        "http://0.0.0.0/",
        "http://[::1]/",
        "http://[fc00::1]/",
        "http://[fe80::1]/",
        "http://[::ffff:127.0.0.1]/",
        "file:///etc/passwd",
    ]
    for url in blocked_urls:
        with pytest.raises(ValueError):
            validate_safe_url(url)

    assert validate_safe_url("https://example.com/docs").startswith("https://")
    assert validate_safe_url("https://93.184.216.34/guide").startswith("https://")


def test_resolve_and_validate_url_blocks_dns_rebinding_to_private_ip():
    def fake_private_dns(_host: str, _port: object):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 0))]

    def fake_metadata_dns(_host: str, _port: object):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("169.254.169.254", 0))]

    def fake_public_dns(_host: str, _port: object):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 0))]

    with pytest.raises(ValueError):
        resolve_and_validate_url("https://rebind.attacker.example/hook", resolver=fake_private_dns)

    with pytest.raises(ValueError):
        resolve_and_validate_url("https://rebind-meta.example/", resolver=fake_metadata_dns)

    assert (
        resolve_and_validate_url("https://docs.example.com/", resolver=fake_public_dns)
        == "https://docs.example.com/"
    )
