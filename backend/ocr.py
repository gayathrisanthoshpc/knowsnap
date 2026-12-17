import os
from pathlib import Path

import pytesseract
from PIL import Image, ImageEnhance, ImageFilter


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
    Extract text from an image using Tesseract OCR with preprocessing.
    Raises RuntimeError when the OCR engine is not available.
    """
    _configure_tesseract()
    try:
        img = Image.open(image_path)
        img = img.convert("L")
        img = ImageEnhance.Contrast(img).enhance(2.0)
        img = img.filter(ImageFilter.MedianFilter(size=3))
        text = pytesseract.image_to_string(img)
        return text.strip()
    except pytesseract.TesseractNotFoundError as exc:
        raise RuntimeError(
            "Tesseract OCR is not installed. Install Tesseract and set TESSERACT_CMD."
        ) from exc
    except Exception as exc:
        raise RuntimeError(f"OCR failed: {exc}") from exc
