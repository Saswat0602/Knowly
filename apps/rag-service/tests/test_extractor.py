from app.services.extractor import DocumentExtractor


def test_extract_plain_text_and_markdown():
    sample = "# Knowly Architecture\n\nHybrid search fuses ChromaDB and pgvector."
    pages = DocumentExtractor.extract(sample.encode("utf-8"), "MD")

    assert len(pages) == 1
    page_num, text = pages[0]
    assert page_num == 1
    assert "Knowly Architecture" in text
    assert "pgvector" in text


def test_extract_empty_text_returns_empty_string_page():
    pages = DocumentExtractor.extract(b"   \n  ", "TXT")
    assert pages == [(1, "")]


def test_extract_mdx_strips_frontmatter():
    mdx = "---\ntitle: Test Doc\norder: 1\n---\n\n# Heading\n\nBody text."
    pages = DocumentExtractor.extract(mdx.encode("utf-8"), "MDX")
    assert len(pages) == 1
    assert "title: Test Doc" not in pages[0][1]
    assert "# Heading" in pages[0][1]
    assert "Body text." in pages[0][1]
