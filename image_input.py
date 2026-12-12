from pathlib import Path
import os
import shutil
from dotenv import load_dotenv
from PIL import Image
import pytesseract

load_dotenv(Path(__file__).with_name(".env"))
_tesseract_cmd = os.getenv("TESSERACT_CMD") or shutil.which("tesseract")
if not _tesseract_cmd and os.name == "nt":
    install_dir = Path(os.environ.get("ProgramFiles", r"C:\Program Files"))
    executable = install_dir / "Tesseract-OCR" / "tesseract.exe"
    if executable.is_file():
        _tesseract_cmd = str(executable)
if _tesseract_cmd:
    pytesseract.pytesseract.tesseract_cmd = _tesseract_cmd

SUPPORTED_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"}


def extract_image_text(file_path=None, *, timeout=0):
    if file_path is None:
        file_path = input("Enter image path: ").strip().strip('"')
    path = Path(file_path)
    if not path.is_file() or path.suffix.lower() not in SUPPORTED_EXTENSIONS:
        print("Please provide an existing supported image file.")
        return None
    try:
        with Image.open(path) as image:
            # Try English first; Hindi requires the corresponding traineddata to be installed.
            try:
                text = pytesseract.image_to_string(image, lang="eng+hin", timeout=timeout).strip()
            except pytesseract.TesseractError:
                text = pytesseract.image_to_string(image, lang="eng", timeout=timeout).strip()
        if not text:
            print("No readable text found in image.")
            return None
        return text
    except pytesseract.TesseractNotFoundError:
        print("Install Tesseract OCR or set TESSERACT_CMD in .env to the full path of its executable.")
        return None
    except Exception as error:
        print(f"Image extraction failed ({type(error).__name__}).")
        return None


if __name__ == "__main__":
    text = extract_image_text()
    if text:
        print("\n--- Extracted Image Text ---\n" + text)
