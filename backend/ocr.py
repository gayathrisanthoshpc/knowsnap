import os
from pathlib import Path

import pytesseract
from PIL import Image, ImageEnhance


def _configure_tesseract():
    """Use TESSERACT_CMD or a common Windows install path when available."""
    cmd = os.getenv("TESSERACT_CMD")
    if cmd and Path(cmd).exists():
        pytesseract.pytesseract.tesseract_cmd = cmd
        return
    for candidate in (
        r"C:\Program Files\Tesseract-OCR\tesseract.exe",
        r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
    ):
        if Path(candidate).exists():
            pytesseract.pytesseract.tesseract_cmd = candidate
            return


def extract_text_from_image(image_path):
    """
    Extract text from an image using Tesseract OCR.
    Uses light preprocessing only: grayscale and a small contrast lift.
    Raises RuntimeError when the OCR engine is not available.
    """
    _configure_tesseract()
    try:
        with Image.open(image_path) as source:
            img = source.convert("L")
        img = ImageEnhance.Contrast(img).enhance(1.35)
        text = pytesseract.image_to_string(img)
        return text.strip()
    except pytesseract.TesseractNotFoundError as exc:
        raise RuntimeError(
            "Tesseract OCR is not installed. Install Tesseract and set TESSERACT_CMD."
        ) from exc
    except Exception as exc:
        raise RuntimeError(f"OCR failed: {exc}") from exc
