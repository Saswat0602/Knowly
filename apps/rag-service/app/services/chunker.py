import re
from dataclasses import dataclass
from typing import List, Optional
from app.schemas.rag import ChunkItem, ChunkMetadata

_HEADING_RE = re.compile(r"^(#{1,6})\s+(.+?)\s*$")


@dataclass
class _StructuralBlock:
    text: str
    heading_path: List[str]
    atomic: bool = False


class TextChunker:
    """Heading-aware structural chunker with parent-child windows and contextual embeddings."""

    def __init__(
        self,
        chunk_size: int = 800,
        chunk_overlap: int = 80,
        parent_size: Optional[int] = None,
    ):
        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap
        self.parent_size = parent_size if parent_size is not None else max(chunk_size * 2, 1600)

    def _parse_blocks(self, text: str) -> List[_StructuralBlock]:
        lines = text.splitlines()
        blocks: List[_StructuralBlock] = []
        heading_stack: List[tuple[int, str]] = []
        i = 0

        def current_headings() -> List[str]:
            return [title for _, title in heading_stack]

        while i < len(lines):
            line = lines[i]
            stripped = line.strip()

            if not stripped:
                i += 1
                continue

            # Fenced code block (atomic)
            if stripped.startswith("```"):
                fence_lines = [line]
                i += 1
                while i < len(lines):
                    fence_lines.append(lines[i])
                    if lines[i].strip().startswith("```"):
                        i += 1
                        break
                    i += 1
                blocks.append(
                    _StructuralBlock(
                        text="\n".join(fence_lines).strip(),
                        heading_path=current_headings(),
                        atomic=True,
                    )
                )
                continue

            # Markdown heading
            heading_match = _HEADING_RE.match(stripped)
            if heading_match:
                level = len(heading_match.group(1))
                title = heading_match.group(2).strip()
                while heading_stack and heading_stack[-1][0] >= level:
                    heading_stack.pop()
                heading_stack.append((level, title))
                blocks.append(
                    _StructuralBlock(
                        text=stripped,
                        heading_path=current_headings(),
                        atomic=False,
                    )
                )
                i += 1
                continue

            # Markdown pipe table (atomic)
            if stripped.startswith("|") and "|" in stripped[1:]:
                table_lines = [line]
                i += 1
                while i < len(lines) and lines[i].strip().startswith("|"):
                    table_lines.append(lines[i])
                    i += 1
                blocks.append(
                    _StructuralBlock(
                        text="\n".join(table_lines).strip(),
                        heading_path=current_headings(),
                        atomic=True,
                    )
                )
                continue

            # Standard paragraph until blank line or structural marker
            para_lines = [line]
            i += 1
            while i < len(lines):
                nxt = lines[i].strip()
                if not nxt or nxt.startswith("```") or _HEADING_RE.match(nxt) or (nxt.startswith("|") and "|" in nxt[1:]):
                    break
                para_lines.append(lines[i])
                i += 1
            blocks.append(
                _StructuralBlock(
                    text="\n".join(para_lines).strip(),
                    heading_path=current_headings(),
                    atomic=False,
                )
            )

        return [b for b in blocks if b.text]

    def _split_oversized_text(self, text: str) -> List[str]:
        if len(text) <= self.chunk_size:
            return [text]

        parts: List[str] = []
        start = 0
        text_length = len(text)
        effective_overlap = min(max(0, self.chunk_overlap), max(0, self.chunk_size - 1))

        while start < text_length:
            end = min(start + self.chunk_size, text_length)
            if end < text_length:
                break_point = text.rfind("\n", start, end)
                if break_point == -1 or break_point <= start:
                    break_point = text.rfind(" ", start, end)
                if break_point > start:
                    end = break_point

            piece = text[start:end].strip()
            if piece:
                parts.append(piece)

            if end >= text_length:
                break
            next_start = end - effective_overlap
            start = next_start if next_start > start else end

        return parts

    def _group_parent_windows(self, blocks: List[_StructuralBlock]) -> List[List[_StructuralBlock]]:
        windows: List[List[_StructuralBlock]] = []
        current_group: List[_StructuralBlock] = []
        current_len = 0

        for block in blocks:
            same_section = (
                not current_group
                or current_group[-1].heading_path == block.heading_path
            )
            block_len = len(block.text) + 2
            if current_group and (not same_section or current_len + block_len > self.parent_size):
                windows.append(current_group)
                current_group = [block]
                current_len = len(block.text)
            else:
                current_group.append(block)
                current_len += block_len

        if current_group:
            windows.append(current_group)
        return windows

    @staticmethod
    def _build_embedding_text(
        content: str,
        document_title: Optional[str],
        heading_path: List[str],
    ) -> str:
        context_parts: List[str] = []
        if document_title:
            context_parts.append(f"Document: {document_title}")
        if heading_path:
            context_parts.append(f"Section: {' > '.join(heading_path)}")
        if not context_parts:
            return content
        return f"[{' | '.join(context_parts)}]\n{content}"

    def split(
        self,
        text: str,
        document_id: str,
        knowledge_base_id: str,
        page_number: Optional[int] = None,
        start_chunk_idx: int = 0,
        document_title: Optional[str] = None,
    ) -> List[ChunkItem]:
        if not text or not text.strip():
            return []

        blocks = self._parse_blocks(text)
        if not blocks:
            return []

        parent_windows = self._group_parent_windows(blocks)
        chunks: List[ChunkItem] = []
        current_idx = start_chunk_idx
        max_atomic_size = int(self.chunk_size * 1.5)

        for window in parent_windows:
            parent_text = "\n\n".join(b.text for b in window).strip()
            heading_path = window[0].heading_path

            # Pack child blocks up to chunk_size while keeping atomic tables/code intact
            child_buffers: List[str] = []
            buf = ""
            for block in window:
                if block.atomic and len(block.text) <= max_atomic_size:
                    if buf and len(buf) + 2 + len(block.text) > self.chunk_size:
                        child_buffers.append(buf)
                        buf = block.text
                    else:
                        buf = f"{buf}\n\n{block.text}".strip() if buf else block.text
                    continue

                if len(block.text) > self.chunk_size:
                    if buf:
                        child_buffers.append(buf)
                        buf = ""
                    child_buffers.extend(self._split_oversized_text(block.text))
                    continue

                if buf and len(buf) + 2 + len(block.text) > self.chunk_size:
                    child_buffers.append(buf)
                    buf = block.text
                else:
                    buf = f"{buf}\n\n{block.text}".strip() if buf else block.text

            if buf:
                child_buffers.append(buf)

            for child_text in child_buffers:
                estimated_tokens = max(1, len(child_text) // 4)
                chunks.append(
                    ChunkItem(
                        content=child_text,
                        embedding_text=self._build_embedding_text(
                            child_text, document_title, heading_path
                        ),
                        metadata=ChunkMetadata(
                            chunk_index=current_idx,
                            page_number=page_number,
                            token_count=estimated_tokens,
                            document_id=document_id,
                            knowledge_base_id=knowledge_base_id,
                            heading_path=heading_path,
                            parent_content=parent_text if parent_text != child_text else None,
                        ),
                    )
                )
                current_idx += 1

        return chunks
