from typing import List, Optional
from app.schemas.rag import ChunkItem, ChunkMetadata

class TextChunker:
    def __init__(self, chunk_size: int = 800, chunk_overlap: int = 80):
        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap

    def split(
        self,
        text: str,
        document_id: str,
        knowledge_base_id: str,
        page_number: Optional[int] = None,
        start_chunk_idx: int = 0
    ) -> List[ChunkItem]:
        if not text:
            return []

        chunks: List[ChunkItem] = []
        start = 0
        text_length = len(text)
        current_idx = start_chunk_idx
        effective_overlap = min(max(0, self.chunk_overlap), max(0, self.chunk_size - 1))

        while start < text_length:
            end = min(start + self.chunk_size, text_length)

            # Try to break on newline or space rather than mid-word
            if end < text_length:
                break_point = text.rfind("\n", start, end)
                if break_point == -1 or break_point <= start:
                    break_point = text.rfind(" ", start, end)
                if break_point > start:
                    end = break_point

            chunk_text = text[start:end].strip()
            if chunk_text:
                estimated_tokens = max(1, len(chunk_text) // 4)
                chunks.append(
                    ChunkItem(
                        content=chunk_text,
                        metadata=ChunkMetadata(
                            chunk_index=current_idx,
                            page_number=page_number,
                            token_count=estimated_tokens,
                            document_id=document_id,
                            knowledge_base_id=knowledge_base_id,
                        )
                    )
                )
                current_idx += 1

            if end >= text_length:
                break

            # Advance relative to the actual chunk boundary `end` so early break points never skip text
            next_start = end - effective_overlap
            start = next_start if next_start > start else end

        return chunks

