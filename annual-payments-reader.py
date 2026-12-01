"""Read saved payment values from the user's annual workbook."""

from colorsys import hls_to_rgb, rgb_to_hls
from datetime import date, datetime, time
from decimal import Decimal
from io import BytesIO
import json
import re
import sys
import unicodedata
from xml.etree import ElementTree


MONTHS = (
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
)


def key(value):
    decomposed = unicodedata.normalize("NFD", str(value or ""))
    return " ".join("".join(c for c in decomposed if not unicodedata.combining(c)).lower().split())


def field_for(label):
    name = key(label)
    if name == "plano":
        return "plan", "text"
    if name.startswith("quitado"):
        return "bank", "text"
    if name == "empresa":
        return "company", "text"
    if name.startswith("observac"):
        return "notes", "text"
    if name.startswith("data"):
        if "tesouraria" in name:
            return "cashDate", "date"
        if "site" in name or "demonstr" in name:
            return "reportDate", "date"
        if "pagamento" in name:
            return "cashDate", "date"
    if name == "valor pago":
        return "historicPaid", "money"
    if name.startswith("tesouraria"):
        return "received", "money"
    if "valor" in name and ("demonstrativo" in name or "bruto" in name):
        return "gross", "money"
    if name.startswith("% dif"):
        return "difference", "percent"
    if name in ("total de impostos", "total impostos"):
        return "tax", "money"
    if name == "valor liquido final":
        return "net", "money"
    if name == "correcao":
        return "correction", "money"
    for tax in ("pis", "confins", "cofins", "csll", "irrf", "iss"):
        if re.match(rf"^{tax}\b", name):
            return ("cofins" if tax == "confins" else tax), "money"
    return None, "text"


def display_value(value):
    if isinstance(value, (date, datetime)):
        return value.strftime("%d/%m/%Y")
    if isinstance(value, time):
        return value.isoformat()
    if isinstance(value, str):
        return value.strip() or None
    return value


def amount(value):
    # Excel's SUM ignores text cells, including text that looks like a number.
    return value if type(value) in (int, float) else None


def same_amount(total, values):
    return total is not None and values and all(value is not None for value in values) and (
        abs(sum(Decimal(str(value)) for value in values) - Decimal(str(total))) <= Decimal("0.005")
    )


def is_total(value):
    return bool(re.match(r"^(?:sub)?total\b", key(value)))


def read_month(sheet, month):
    source_rows = enumerate(sheet.values, start=1)
    for number, header in source_rows:
        if any(key(cell) == "plano" for cell in header):
            break
        if number == 20:
            return None
    else:
        return None

    columns = []
    for index, cell in enumerate(header):
        if not key(cell):
            continue
        label = " ".join(str(cell).split())
        field, kind = field_for(label)
        columns.append((index, {
            "key": field or f"extra{index}",
            "label": "Quitado" if field == "bank" else label,
            "kind": kind,
        }))

    entries = []
    totals = []
    for number, cells in source_rows:
        values = {}
        for index, column in columns:
            value = display_value(cells[index])
            if value is not None:
                values[column["key"]] = value
        if not values or key(values.get("plan")) == "plano":
            continue

        gross = amount(values.get("gross"))
        paid_value = values.get("received", values.get("historicPaid"))
        paid = amount(paid_value)
        paid_as_text = isinstance(paid_value, str) and paid_value not in ("-", "—")
        plan = str(values.get("plan", "")).strip()
        monthly_total = is_total(values.get("cashDate"))
        is_summary = is_total(plan) or monthly_total or (not plan and is_total(values.get("notes")))
        if is_summary:
            totals.append({"row": number, "values": values})
            # Some historical credits are recorded only on a subtotal line.
            if paid is not None and not monthly_total:
                entries.append({"row": number, "plan": None, "kind": "subtotal", "gross": gross, "paid": paid, "values": values})
        elif plan or gross is not None or paid is not None or paid_as_text:
            entries.append({
                "row": number, "plan": plan or None, "kind": "payment",
                "gross": gross, "paid": paid, "paidAsText": paid_as_text, "values": values,
            })

    reconcile_grouped_credits(entries)
    return {
        "month": month,
        "sheet": sheet.title,
        "columns": [column for _, column in columns],
        "rows": [entry for entry in entries if entry["kind"] != "subtotal"],
        "totals": totals,
    }


def reconcile_grouped_credits(entries):
    previous = []
    unassigned = []
    for entry in entries:
        if entry["kind"] == "subtotal":
            # Match a subtotal to consecutive rows of one plan with no individual receipt.
            if previous and all(row["paid"] is None and not row.get("paidAsText") for row in previous) and same_amount(
                entry["gross"], [row["gross"] for row in previous]
            ):
                entry.update(plan=previous[0]["plan"], kind="grouped", gross=None)
                for row in previous:
                    row["grouped"] = True
            previous = []
            unassigned = []
        elif not entry["plan"]:
            previous = []
            unassigned.append(entry)
        else:
            # Preserve the dated breakdown for drill-down without summing it twice.
            if unassigned and all(
                row["gross"] is None and re.fullmatch(r"\d{2}/\d{2}/\d{4}", str(row["values"].get("cashDate", "")))
                for row in unassigned
            ) and same_amount(entry["paid"], [row["paid"] for row in unassigned]):
                for row in unassigned:
                    row.update(kind="breakdown", plan=entry["plan"])
            unassigned = []
            if previous and previous[-1]["plan"] != entry["plan"]:
                previous = []
            previous.append(entry)


def read_workbook(filename):
    from openpyxl import load_workbook

    # Passing an explicitly read-only file handle also prevents workbook saving.
    with open(filename, "rb") as source:
        book = load_workbook(source, read_only=True, data_only=True, keep_links=False)
        try:
            known_months = {key(label): index for index, label in enumerate(MONTHS, 1)}
            months = []
            unsupported = []
            for sheet in book:
                month = known_months.get(key(sheet.title))
                if month is None:
                    continue
                result = read_month(sheet, month)
                if result is None:
                    unsupported.append(sheet.title)
                else:
                    months.append(result)
            return {"months": sorted(months, key=lambda item: item["month"]), "unsupported": unsupported}
        finally:
            book.close()


def sheet_months(book):
    indices = {key(name): month for month, name in enumerate(MONTHS, 1)}
    return {indices[key(name)]: name for name in book.sheetnames if key(name) in indices}


def theme_colors(book):
    if not book.loaded_theme:
        return []
    theme = ElementTree.fromstring(book.loaded_theme)
    palette = theme.find(".//{*}clrScheme")
    if palette is None:
        return []
    swatches = {item.tag.rsplit("}", 1)[-1]: item[0].get("lastClr", item[0].get("val")) for item in palette if len(item)}
    return [swatches.get(name) for name in (
        "lt1", "dk1", "lt2", "dk2", "accent1", "accent2", "accent3", "accent4",
        "accent5", "accent6", "hlink", "folHlink",
    )]


def html_color(color, palette):
    from openpyxl.styles.colors import COLOR_INDEX

    if color is None:
        return None
    if color.type == "rgb":
        value = color.rgb
    elif color.type == "theme" and 0 <= color.theme < len(palette):
        value = palette[color.theme]
    elif color.type == "indexed" and 0 <= color.indexed < len(COLOR_INDEX):
        value = COLOR_INDEX[color.indexed]
    else:
        return None
    if not value or not re.fullmatch(r"(?:[0-9a-fA-F]{2})?[0-9a-fA-F]{6}", value):
        return None
    value = value[-6:]
    if color.tint:
        channels = (int(value[index:index + 2], 16) / 255 for index in (0, 2, 4))
        hue, lightness, saturation = rgb_to_hls(*channels)
        lightness = lightness * (1 + color.tint) if color.tint < 0 else lightness + (1 - lightness) * color.tint
        value = "".join(f"{round(channel * 255):02x}" for channel in hls_to_rgb(hue, lightness, saturation))
    return "#" + value.lower()


def cell_style(cell, palette):
    font = cell.font
    fill = cell.fill
    align = cell.alignment
    format_code = cell.number_format or ""
    percent = re.search(r"0(?:\.(0+))?%", format_code)
    border = {}
    for edge in ("top", "bottom", "left", "right"):
        side = getattr(cell.border, edge)
        if side and side.style and side.style != "hair":
            border[edge] = {
                "color": html_color(side.color, palette) or "#738491",
                "weight": 2 if side.style.startswith(("medium", "thick", "double")) else 1,
            }
    return {
        "background": html_color(fill.fgColor, palette) if fill.patternType == "solid" else None,
        "color": html_color(font.color, palette),
        "bold": bool(font.bold), "italic": bool(font.italic), "underline": bool(font.underline),
        "size": round(font.sz * 4 / 3, 1) if font.sz else None,
        "strike": bool(font.strike), "align": align.horizontal, "vertical": align.vertical,
        "wrap": bool(align.wrap_text), "border": border,
        "percentage": len(percent.group(1) or "") if percent else None,
        "currency": "R$" in format_code,
        "accountingZero": bool(re.search(r';[^;]*"-"', format_code)),
    }


DATE_MISMATCH = re.compile(r'AND\(\$([A-Z]+)(\d+)<>""\,\$([A-Z]+)(\d+)<>""\,\$\1\2<>\$\3\4\)', re.I)


def date_highlights(sheet, palette):
    # Excel stores this date-comparison rule separately from each cell's style.
    highlights = {}
    last_row, last_column = sheet.max_row, sheet.max_column
    for block in sheet.conditional_formatting:
        ranges = tuple(block.sqref.ranges)
        anchor = min(region.min_row for region in ranges)
        for rule in sheet.conditional_formatting[block]:
            formula = rule.formula[0] if rule.type == "expression" and rule.formula else ""
            match = DATE_MISMATCH.fullmatch(formula.removeprefix("="))
            if not match or not rule.dxf:
                continue
            first, start, second, end = match.groups()
            fill = rule.dxf.fill
            font = rule.dxf.font
            background = html_color(fill.fgColor if fill.patternType == "solid" else fill.bgColor, palette) if fill else None
            color = html_color(font.color, palette) if font else None
            for region in ranges:
                for row in range(region.min_row, min(region.max_row, last_row) + 1):
                    left = sheet[f"{first}{int(start) + row - anchor}"].value
                    right = sheet[f"{second}{int(end) + row - anchor}"].value
                    if left not in (None, "") and right not in (None, "") and left != right:
                        for column in range(region.min_col, min(region.max_col, last_column) + 1):
                            highlights[(row, column)] = {k: v for k, v in (("background", background), ("color", color)) if v}
    return highlights


def presentation_grid(sheet, palette):
    from openpyxl.utils import column_index_from_string

    columns = sheet.max_column or 0
    rows = sheet.max_row or 0
    if rows > 2000 or columns > 60:
        raise ValueError("A aba excede o limite do editor (2000 linhas e 60 colunas).")
    source_rows = list(sheet.iter_rows(max_row=rows, max_col=columns))
    header_index = next((i for i, row in enumerate(source_rows[:20])
                         if any(key(cell.value) == "plano" for cell in row)), None)
    if header_index is None:
        return None

    header = source_rows[header_index]
    fields = [field_for(cell.value) for cell in header]
    widths = {}
    for dimension in sheet.column_dimensions.values():
        start = dimension.min or column_index_from_string(dimension.index)
        for column in range(start, (dimension.max or start) + 1):
            widths[column] = round(dimension.width * 7 + 5)
    policies = [{
        "label": str(cell.value or "").strip(),
        "key": field[0],
        "kind": field[1],
        "width": widths.get(index),
    } for index, (cell, field) in enumerate(zip(header, fields), 1)]

    highlights = date_highlights(sheet, palette)
    styles = {}
    output = []
    for i, row in enumerate(source_rows, 1):
        fields_in_row = {field[0]: cell.value for field, cell in zip(fields, row) if field[0]}
        plan = fields_in_row.get("plan")
        subtotal = (is_total(plan) or is_total(fields_in_row.get("cashDate"))
                    or (not key(plan) and is_total(fields_in_row.get("notes"))))
        has_payment = any(fields_in_row.get(field) not in (None, "")
                          for field in ("plan", "gross", "received", "historicPaid"))
        if i <= header_index + 1:
            kind = "header"
        elif subtotal:
            kind = "total"
        elif has_payment:
            kind = "entry"
        else:
            kind = "space"
        cells = []
        for column, cell in enumerate(row, 1):
            style_id = str(cell.style_id)
            if style_id not in styles:
                styles[style_id] = cell_style(cell, palette)
            highlight = highlights.get((i, column))
            if highlight:
                base = styles[style_id]
                style_id += "-date"
                styles.setdefault(style_id, {**base, **highlight})
            cells.append({"value": display_value(cell.value), "style": style_id})
        dimension = sheet.row_dimensions.get(i)
        height = dimension.height if dimension and dimension.height else (sheet.sheet_format.defaultRowHeight or 15)
        output.append({"row": i, "kind": kind, "height": round(height * 4 / 3), "cells": cells})
    return {"columns": policies, "rows": output, "styles": styles, "headerRow": header_index + 1}


def read_annual_sheet(filename, month):
    from openpyxl import load_workbook

    with open(filename, "rb") as stream:
        data = stream.read(16 * 1024 * 1024 + 1)
    if len(data) > 16 * 1024 * 1024:
        raise ValueError("O arquivo excede o limite de 16 MB da visualização.")
    book = load_workbook(BytesIO(data), data_only=True, keep_links=False)
    try:
        months = sheet_months(book)
        return {
            "months": [{"month": number, "name": name} for number, name in sorted(months.items())],
            "month": month, "sheet": months.get(month),
            "grid": presentation_grid(book[months[month]], theme_colors(book)) if month in months else None,
        }
    finally:
        book.close()


if __name__ == "__main__":
    try:
        result = read_annual_sheet(sys.argv[1], int(sys.argv[2])) if len(sys.argv) > 2 else read_workbook(sys.argv[1])
        print(json.dumps(result, ensure_ascii=False, allow_nan=False))
    except ImportError:
        sys.exit("Instale as dependências de leitura com: pip install -r requirements.txt")
