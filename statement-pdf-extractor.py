import base64
import json
import re
import sys

try:
    import fitz
except ImportError:
    print(
        "A leitura de PDF exige PyMuPDF. Execute: python -m pip install -r requirements.txt",
        file=sys.stderr,
    )
    raise SystemExit(2)


TABLE_HEADERS = ("Data", "Lançamento", "Dcto.", "Crédito (R$)", "Débito (R$)", "Saldo (R$)")
DATE = re.compile(r"\d{2}/\d{2}/\d{4}")
DOCUMENT = re.compile(r"\d[\d.]*")
AMOUNT = re.compile(r"-?\d+(?:\.\d{3})*,\d{2}")


def page_lines(page):
    flags = fitz.TEXTFLAGS_DICT & ~fitz.TEXT_PRESERVE_IMAGES
    return [
        ("".join(span["text"] for span in line["spans"]).strip(), line["bbox"])
        for block in page.get_text("dict", flags=flags)["blocks"]
        for line in block.get("lines", [])
    ]


def find_statement_columns(lines):
    for value, box in lines:
        if value == "Crédito (R$)":
            headers = {
                label: bounds for label, bounds in lines
                if label in TABLE_HEADERS and abs(bounds[1] - box[1]) < 2
            }
            if len(headers) == len(TABLE_HEADERS):
                return headers
    return None


def bradesco_credits(pages):
    columns = find_statement_columns(pages[0]) if pages else None
    if columns is None:
        return None

    credits = []
    date = None
    description = []
    for page_index, lines in enumerate(pages):
        document_y = None
        for value, (left, top, right, _) in lines:
            if page_index == 0 and top <= columns["Data"][1] + 2:
                continue
            if abs(left - columns["Data"][0]) < 8 and DATE.fullmatch(value):
                date = value
                description = []
                document_y = None
            elif abs(left - columns["Lançamento"][0]) < 8:
                if value and value != "Lançamento":
                    description.append(value)
            elif abs(left - columns["Dcto."][0]) < 12 and DOCUMENT.fullmatch(value):
                document_y = top
            elif AMOUNT.fullmatch(value):
                # Os valores são alinhados à direita na respectiva coluna.
                if abs(right - columns["Crédito (R$)"][2]) < 7:
                    if document_y is not None and abs(top - document_y) < 2:
                        if not date or not description or value.startswith("-"):
                            raise ValueError("Crédito do Bradesco sem data ou descrição verificável.")
                        credits.append({
                            "paymentDate": date,
                            "paymentAmount": value,
                            "evidence": " ".join(description),
                        })
                elif abs(right - columns["Saldo (R$)"][2]) < 7:
                    description = []
                    document_y = None
    return credits


def main():
    encoded = sys.stdin.read().strip()
    if not encoded:
        raise ValueError("O PDF enviado está vazio.")
    document = fitz.open(stream=base64.b64decode(encoded), filetype="pdf")
    try:
        if "--statement-columns" in sys.argv[1:]:
            pages = [page_lines(page) for page in document]
            text = "\n".join(page.get_text("text") for page in document)
            json.dump({"text": text, "bradescoCredits": bradesco_credits(pages)}, sys.stdout, ensure_ascii=False)
        else:
            sys.stdout.write("\n".join(page.get_text("text") for page in document))
    finally:
        document.close()


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"Não foi possível extrair o texto do PDF: {error}", file=sys.stderr)
        raise SystemExit(1)
