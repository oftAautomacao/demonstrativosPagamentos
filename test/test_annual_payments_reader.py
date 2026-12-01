from datetime import date
from pathlib import Path
import runpy
from types import SimpleNamespace
import unittest


reader = runpy.run_path(
    str(Path(__file__).resolve().parents[1] / "annual-payments-reader.py")
)
read_month = reader["read_month"]


class AnnualPaymentsReaderTest(unittest.TestCase):
    def test_keeps_excel_types_and_handles_shifted_headers(self):
        sheet = SimpleNamespace(title="Novembro", values=iter([
            ("Plano", "Valor no Demonstrativo Valor Bruto", "Data do Pagamento Site",
             "Data do Pagamento na Tesouraria", "Tesouraria Valor Líquido", "Total de Impostos"),
            ("Plano A", 100, date(2026, 11, 5), None, None, 0),
            ("Plano B", 200, None, date(2026, 11, 6), "180,00", 20),
            ("Plano C", 0, None, date(2026, 11, 6), 0, 0),
            (None, None, None, "Total Líquido:", 0, 20),
        ]))

        result = read_month(sheet, 11)
        pending, text, zero = result["rows"]
        self.assertEqual(pending["values"]["reportDate"], "05/11/2026")
        self.assertIsNone(pending["paid"])
        self.assertEqual(text["values"]["received"], "180,00")
        self.assertTrue(text["paidAsText"])
        self.assertEqual(zero["paid"], 0)
        self.assertEqual(result["totals"][0]["values"]["tax"], 20)

    def test_reconciles_grouped_credits_and_preserves_historical_rows(self):
        sheet = SimpleNamespace(title="Agosto", values=iter([
            ("Plano", "Valor Pago no Demonstrativo", "Observações", "Data do Pagamento na Tesouraria", "Tesouraria"),
            ("Plano A", 100, None, None, "-"),
            ("Plano A", 50, None, None, "-"),
            (None, 150, "total", None, 140),
            (None, None, None, date(2025, 8, 1), 10),
            (None, None, None, date(2025, 8, 2), 20),
            ("Plano B", 32, None, None, 30),
            (None, None, None, date(2025, 8, 3), 40),
        ]))

        result = read_month(sheet, 8)
        rows = result["rows"]
        self.assertEqual([row["kind"] for row in rows], [
            "payment", "payment", "grouped", "breakdown", "breakdown", "payment", "payment",
        ])
        self.assertTrue(rows[0]["grouped"])
        self.assertEqual(rows[2]["plan"], "Plano A")
        self.assertIsNone(rows[2]["gross"])
        self.assertEqual(rows[4]["plan"], "Plano B")
        self.assertIsNone(rows[-1]["plan"])
        self.assertEqual(sum(row["paid"] or 0 for row in rows if row["kind"] != "breakdown"), 210)

    def test_historical_paid_column_is_not_used_as_gross(self):
        sheet = SimpleNamespace(title="Abril", values=iter([
            ("Empresa", "Plano", "Data do Pagamento", "Valor Pago"),
            ("Empresa A", "Plano A", date(2024, 4, 4), 80.10),
        ]))

        row = read_month(sheet, 4)["rows"][0]
        self.assertEqual(row["paid"], 80.10)
        self.assertIsNone(row["gross"])
        self.assertEqual(row["values"]["company"], "Empresa A")

    def test_sheet_presentation_reads_excel_styles_and_cached_values(self):
        from openpyxl import Workbook
        from openpyxl.formatting.rule import FormulaRule
        from openpyxl.styles import Font, PatternFill

        book = Workbook()
        sheet = book.active
        sheet.append(("Plano", "Valor Bruto", "Observações", "% dif", "Data de Pagamento Site", "Data do Pagamento na Tesouraria"))
        sheet.append(("Plano A", 0, None, .1, date(2026, 12, 1), date(2026, 12, 3)))
        sheet.append((None, None, None, None, None, "Total Líquido:"))
        sheet.column_dimensions["A"].width = 19
        sheet.row_dimensions[1].height = 32
        sheet["A1"].fill = PatternFill("solid", fgColor="E8F3FF")
        sheet["A1"].font = Font(color="103456", bold=True)
        sheet["D2"].number_format = "0.0%"
        sheet.conditional_formatting.add("E2:F2", FormulaRule(
            formula=['AND($E2<>"",$F2<>"",$E2<>$F2)'],
            fill=PatternFill("solid", fgColor="FFC7CE"),
        ))

        grid = reader["presentation_grid"](sheet, [])
        style_at = lambda row, col: grid["styles"][grid["rows"][row - 1]["cells"][col - 1]["style"]]
        self.assertEqual(grid["headerRow"], 1)
        self.assertEqual(grid["rows"][0]["height"], 43)
        self.assertEqual(grid["columns"][0]["width"], 138)
        self.assertEqual(style_at(1, 1)["background"], "#e8f3ff")
        self.assertEqual(style_at(1, 1)["color"], "#103456")
        self.assertTrue(style_at(1, 1)["bold"])
        self.assertEqual(style_at(2, 4)["percentage"], 1)
        self.assertEqual(style_at(2, 5)["background"], "#ffc7ce")
        self.assertEqual(grid["rows"][1]["cells"][1]["value"], 0)
        self.assertIsNone(grid["rows"][1]["cells"][2]["value"])
        self.assertEqual(grid["rows"][2]["kind"], "total")


if __name__ == "__main__":
    unittest.main()
