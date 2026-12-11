import pytest
from app.services.web_extractor import html_to_markdown, validate_safe_url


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


def test_validate_safe_url_blocks_metadata_and_non_http():
    with pytest.raises(ValueError):
        validate_safe_url("http://169.254.169.254/latest/meta-data/")
    with pytest.raises(ValueError):
        validate_safe_url("file:///etc/passwd")
    assert validate_safe_url("https://example.com/docs").startswith("https://")

