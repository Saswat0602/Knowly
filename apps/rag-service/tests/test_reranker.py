from app.services.reranker_service import CrossEncoderRerankerService


def test_reranker_empty_documents():
    service = CrossEncoderRerankerService()
    assert service.rerank("what is knowly", []) == []


def test_reranker_passthrough_fallback_respects_top_n():
    service = CrossEncoderRerankerService()
    service._init_attempted = True
    service._ranker = None

    docs = [
        {"id": "1", "content": "alpha", "score": 0.4},
        {"id": "2", "content": "beta", "score": 0.9},
        {"id": "3", "content": "gamma", "score": 0.7},
    ]

    ranked = service.rerank("beta", docs, top_n=2)
    assert len(ranked) == 2
    assert [d["id"] for d in ranked] == ["2", "3"]

