from typing import List, Dict, Any, Optional
import logging

logger = logging.getLogger(__name__)


class CrossEncoderRerankerService:
    """
    Neural cross-encoder reranker powered by FlashRank (ONNX TinyBERT).
    Lazy-loads on first request and gracefully falls back to input scores on error.
    """

    def __init__(self, model_name: str = "ms-marco-TinyBERT-L-2-v2"):
        self.model_name = model_name
        self._ranker = None
        self._init_attempted = False

    def _get_ranker(self):
        if self._init_attempted:
            return self._ranker
        self._init_attempted = True
        try:
            from flashrank import Ranker
            self._ranker = Ranker(model_name=self.model_name)
            logger.info(f"Initialized FlashRank cross-encoder model: {self.model_name}")
        except Exception as exc:
            logger.warning(f"FlashRank unavailable ({exc}). Using pass-through reranker fallback.")
            self._ranker = None
        return self._ranker

    def rerank(
        self,
        query: str,
        documents: List[Dict[str, Any]],
        top_n: Optional[int] = None,
    ) -> List[Dict[str, Any]]:
        if not documents:
            return []

        ranker = self._get_ranker()
        if ranker is None:
            sorted_docs = sorted(documents, key=lambda d: d.get("score", 0.0), reverse=True)
            return sorted_docs[:top_n] if top_n is not None else sorted_docs

        try:
            from flashrank import RerankRequest

            passages = [
                {
                    "id": doc["id"],
                    "text": doc["content"],
                    "meta": {"orig_score": doc.get("score", 0.0)},
                }
                for doc in documents
            ]
            results = ranker.rerank(RerankRequest(query=query, passages=passages))
            reranked = [
                {
                    "id": item["id"],
                    "score": round(float(max(0.0, min(1.0, item["score"]))), 4),
                }
                for item in results
            ]
            return reranked[:top_n] if top_n is not None else reranked
        except Exception as exc:
            logger.warning(f"Cross-encoder rerank failed ({exc}). Returning original ranking.")
            sorted_docs = sorted(documents, key=lambda d: d.get("score", 0.0), reverse=True)
            return sorted_docs[:top_n] if top_n is not None else sorted_docs


reranker_service = CrossEncoderRerankerService()

