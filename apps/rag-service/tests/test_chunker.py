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

