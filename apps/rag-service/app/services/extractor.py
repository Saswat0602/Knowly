import io
import os
import re
import glob
import shutil
import subprocess
import tempfile
import logging
from typing import List, Tuple
from pypdf import PdfReader
from docx import Document as DocxDocument

logger = logging.getLogger(__name__)
_ocr_engine = None
_ocr_init_attempted = False


def _get_ocr_engine():
    global _ocr_engine, _ocr_init_attempted
    if _ocr_init_attempted:
        return _ocr_engine
    _ocr_init_attempted = True
    try:
        from rapidocr_onnxruntime import RapidOCR
        _ocr_engine = RapidOCR()
    except Exception as exc:
        logger.warning(f"RapidOCR unavailable ({exc}); scanned PDF OCR disabled.")
        _ocr_engine = None
    return _ocr_engine


def _ocr_pdf_page(file_bytes: bytes, page_num: int) -> str:
    """Render a scanned PDF page via pdftoppm and extract text with RapidOCR."""
    if not shutil.which("pdftoppm"):
        return ""

    engine = _get_ocr_engine()
    if engine is None:
        return ""

    with tempfile.TemporaryDirectory() as tmpdir:
        pdf_path = os.path.join(tmpdir, "input.pdf")
        out_prefix = os.path.join(tmpdir, "page")
        with open(pdf_path, "wb") as f:
            f.write(file_bytes)

        subprocess.run(
            ["pdftoppm", "-png", "-f", str(page_num), "-l", str(page_num), "-r", "150", pdf_path, out_prefix],
            check=False,
            capture_output=True,
            timeout=20,
        )

        images = sorted(glob.glob(f"{out_prefix}*.png"))
        if not images:
            return ""

        result, _ = engine(images[0])
        if not result:
            return ""

        lines = [entry[1] for entry in result if len(entry) >= 2 and entry[1]]
        return "\n".join(lines).strip()


class DocumentExtractor:
    @staticmethod
    def extract_pdf(file_bytes: bytes) -> List[Tuple[int, str]]:
        """Extract text from PDF with 1-indexed page numbers and automatic OCR fallback for scanned pages."""
        reader = PdfReader(io.BytesIO(file_bytes))
        pages_text: List[Tuple[int, str]] = []
        for idx, page in enumerate(reader.pages):
            page_num = idx + 1
            text = (page.extract_text() or "").strip()
            if len(text) < 20:
                ocr_text = _ocr_pdf_page(file_bytes, page_num)
                if len(ocr_text) > len(text):
                    logger.info(f"[OCR] Extracted {len(ocr_text)} chars from scanned PDF page {page_num}")
                    text = ocr_text
            pages_text.append((page_num, text))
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
        """Extract raw plain text, Markdown, or MDX (stripping YAML frontmatter if present)."""
        text = file_bytes.decode("utf-8", errors="replace").strip()
        if text.startswith("---"):
            text = re.sub(r"^---\s*\n[\s\S]*?\n---\s*(?:\n|$)", "", text, count=1).strip()
        return [(1, text)]

    @classmethod
    def extract(cls, file_bytes: bytes, file_format: str) -> List[Tuple[int, str]]:
        fmt = file_format.upper()
        if fmt == "PDF":
            return cls.extract_pdf(file_bytes)
        elif fmt == "DOCX":
            return cls.extract_docx(file_bytes)
        elif fmt in ["TXT", "MARKDOWN", "MD", "MDX"]:
            return cls.extract_text(file_bytes)
        else:
            # Fallback to UTF-8 text decode
            return cls.extract_text(file_bytes)

