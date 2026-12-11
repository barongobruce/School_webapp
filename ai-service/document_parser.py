"""Safe, bounded text extraction for transient AI Tutor document attachments."""

import base64
import binascii
import io
import os
import zipfile
from pathlib import PurePosixPath

from docx import Document
from pypdf import PdfReader

MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024
MAX_EXTRACTED_CHARS = 40_000
MAX_PDF_PAGES = 80
MAX_DOCX_UNCOMPRESSED_BYTES = 30 * 1024 * 1024
MAX_DOCX_ENTRIES = 2_000

SUPPORTED_TYPES = {
    ".pdf": "application/pdf",
    ".txt": "text/plain",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}


def _safe_filename(filename: str) -> str:
    normalized = str(filename or "document").replace("\\", "/")
    name = PurePosixPath(normalized).name
    return "".join(char for char in name if char >= " " and char not in "<>:\"|?*")[:150] or "document"


def _truncate(text: str) -> str:
    cleaned = text.replace("\x00", "").strip()
    return cleaned[:MAX_EXTRACTED_CHARS]


def _extract_docx(data: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            items = archive.infolist()
            if len(items) > MAX_DOCX_ENTRIES:
                raise ValueError("This DOCX contains too many internal parts.")
            total_size = 0
            names = set()
            for item in items:
                total_size += item.file_size
                if total_size > MAX_DOCX_UNCOMPRESSED_BYTES:
                    raise ValueError("This DOCX expands beyond the processing limit.")
                if item.file_size and (item.compress_size == 0 or item.file_size / item.compress_size > 100):
                    raise ValueError("This DOCX uses an unsafe compression ratio.")
                names.add(item.filename)
            if "[Content_Types].xml" not in names or "word/document.xml" not in names:
                raise ValueError("The DOCX structure is invalid.")
            if any(name.lower().endswith("vbaproject.bin") for name in names):
                raise ValueError("Macro-enabled documents are not supported.")
    except (zipfile.BadZipFile, OSError) as error:
        raise ValueError("The DOCX file is damaged or invalid.") from error

    document = Document(io.BytesIO(data))
    sections = [paragraph.text for paragraph in document.paragraphs if paragraph.text]
    for table in document.tables:
        for row in table.rows:
            cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
            if cells:
                sections.append(" | ".join(cells))
    return _truncate("\n".join(sections))


def _extract_pdf(data: bytes) -> str:
    reader = PdfReader(io.BytesIO(data), strict=True)
    if reader.is_encrypted:
        raise ValueError("Password-protected PDFs are not supported.")
    if len(reader.pages) > MAX_PDF_PAGES:
        raise ValueError(f"PDFs are limited to {MAX_PDF_PAGES} pages.")
    sections = []
    count = 0
    for page in reader.pages:
        text = page.extract_text() or ""
        if text:
            remaining = MAX_EXTRACTED_CHARS - count
            sections.append(text[:remaining])
            count += min(len(text), remaining)
        if count >= MAX_EXTRACTED_CHARS:
            break
    return _truncate("\n".join(sections))


def extract_attachment(filename: str, media_type: str, encoded_content: str) -> tuple[str, str]:
    """Return (safe display name, extracted text); never writes the document to disk."""
    name = _safe_filename(filename)
    extension = os.path.splitext(name)[1].lower()
    expected_type = SUPPORTED_TYPES.get(extension)
    if not expected_type or media_type != expected_type:
        raise ValueError("Attachment filename and file type do not match a supported format.")
    try:
        data = base64.b64decode(encoded_content, validate=True)
    except (binascii.Error, ValueError) as error:
        raise ValueError("The attachment encoding is invalid.") from error
    if not data or len(data) > MAX_ATTACHMENT_BYTES:
        raise ValueError("Attachments must be between 1 byte and 10 MB.")

    if extension == ".txt":
        try:
            text = data.decode("utf-8-sig", errors="strict")
        except UnicodeDecodeError as error:
            raise ValueError("TXT attachments must use UTF-8 text encoding.") from error
        if "\x00" in text:
            raise ValueError("This TXT file contains unsupported binary data.")
        extracted = _truncate(text)
    elif extension == ".pdf":
        if b"%PDF-" not in data[:1024]:
            raise ValueError("The PDF file signature is invalid.")
        extracted = _extract_pdf(data)
    else:
        if data[:4] != b"PK\x03\x04":
            raise ValueError("The DOCX file signature is invalid.")
        extracted = _extract_docx(data)

    if not extracted:
        raise ValueError("No readable text was found. Scanned or image-only PDFs are not supported.")
    return name, extracted
