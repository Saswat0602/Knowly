import io
from typing import List, Tuple
from pypdf import PdfReader
from docx import Document as DocxDocument

class DocumentExtractor:
    @staticmethod
    def extract_pdf(file_bytes: bytes) -> List[Tuple[int, str]]:
        """Extract text from PDF with 1-indexed page numbers."""
        reader = PdfReader(io.BytesIO(file_bytes))
        pages_text: List[Tuple[int, str]] = []
        for idx, page in enumerate(reader.pages):
            text = page.extract_text() or ""
            pages_text.append((idx + 1, text.strip()))
        return pages_text

    @staticmethod
    def extract_docx(file_bytes: bytes) -> List[Tuple[int, str]]:
        """Extract text from DOCX."""
        doc = DocxDocument(io.BytesIO(file_bytes))
        full_text = []
        for para in doc.paragraphs:
            if para.text.strip():
                full_text.append(para.text.strip())
        return [(1, "\n".join(full_text))]

    @staticmethod
    def extract_text(file_bytes: bytes) -> List[Tuple[int, str]]:
        """Extract raw plain text or Markdown."""
        text = file_bytes.decode("utf-8", errors="replace")
        return [(1, text.strip())]

    @classmethod
    def extract(cls, file_bytes: bytes, file_format: str) -> List[Tuple[int, str]]:
        fmt = file_format.upper()
        if fmt == "PDF":
            return cls.extract_pdf(file_bytes)
        elif fmt == "DOCX":
            return cls.extract_docx(file_bytes)
        elif fmt in ["TXT", "MARKDOWN", "MD"]:
            return cls.extract_text(file_bytes)
        else:
            # Fallback to UTF-8 text decode
            return cls.extract_text(file_bytes)

