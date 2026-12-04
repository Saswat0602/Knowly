from app.services.chunker import TextChunker


def test_chunker_empty_input():
    chunker = TextChunker(chunk_size=100, chunk_overlap=20)
    assert chunker.split("", "doc-1", "kb-1") == []


def test_chunker_respects_size_and_overlap():
    text = " ".join(f"word{i}" for i in range(120))
    chunker = TextChunker(chunk_size=80, chunk_overlap=20)
    chunks = chunker.split(text, "doc-1", "kb-1", page_number=2)

    assert len(chunks) >= 2
    for idx, chunk in enumerate(chunks):
        assert len(chunk.content) <= 80
        assert chunk.metadata.chunk_index == idx
        assert chunk.metadata.page_number == 2
        assert chunk.metadata.document_id == "doc-1"
        assert chunk.metadata.knowledge_base_id == "kb-1"
        assert chunk.metadata.token_count >= 1


def test_chunker_preserves_headings_tables_code_and_parent_context():
    md = """# Architecture

Intro paragraph explaining the Knowly architecture in detail.

## Vector Store

| Store | Purpose | Dimensions |
| --- | --- | --- |
| ChromaDB | Vector Search | 384 |
| PostgreSQL | Hybrid FTS | 384 |

```python
def search():
    return "hybrid"
```

Additional deep dive paragraph about cross-encoder reranking and latency budgets that pushes this parent window across multiple child chunks cleanly.
"""
    chunker = TextChunker(chunk_size=180, chunk_overlap=20, parent_size=600)
    chunks = chunker.split(
        md,
        "doc-2",
        "kb-2",
        page_number=1,
        document_title="Knowly Spec",
    )

    assert len(chunks) >= 2
    vector_chunks = [c for c in chunks if "Vector Store" in c.metadata.heading_path]
    assert len(vector_chunks) >= 1
    assert vector_chunks[0].metadata.heading_path == ["Architecture", "Vector Store"]
    assert vector_chunks[0].embedding_text is not None
    assert "[Document: Knowly Spec | Section: Architecture > Vector Store]" in vector_chunks[0].embedding_text

    # Ensure Markdown table was not split mid-row
    table_chunk = next((c for c in vector_chunks if "| ChromaDB |" in c.content), None)
    assert table_chunk is not None
    assert "| PostgreSQL |" in table_chunk.content

    # Ensure code block stayed intact
    code_chunk = next((c for c in vector_chunks if "def search():" in c.content), None)
    assert code_chunk is not None
    assert 'return "hybrid"' in code_chunk.content

    # Ensure parent window captures surrounding context
    assert any(c.metadata.parent_content is not None for c in vector_chunks)
