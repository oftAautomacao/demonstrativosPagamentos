from pathlib import Path
import runpy
import unittest


extractor = runpy.run_path(
    str(Path(__file__).resolve().parents[1] / "statement-pdf-extractor.py")
)
bradesco_credits = extractor["bradesco_credits"]


def line(value, left, top, right):
    return value, (left, top, right, top + 10)


class StatementPdfExtractorTest(unittest.TestCase):
    def test_reads_credit_for_the_same_document_and_ignores_balances(self):
        pages = [[
            line("Data", 44, 209, 62),
            line("Lançamento", 105, 209, 153),
            line("Dcto.", 272, 209, 292),
            line("Crédito (R$)", 341, 209, 388),
            line("Débito (R$)", 433, 209, 477),
            line("Saldo (R$)", 525, 209, 566),
            line("16/11/2026", 41, 888, 79),
            line("PIX RECEBIDO", 102, 892, 156),
            line("REM: PORTO SEGURO SEGURO 16/11", 102, 901, 239),
            line("734519", 268, 897, 294),
            line("7.115,41", 362, 897, 391),
            line("112.303,57", 531, 897, 569),
            line("PIX ENVIADO", 102, 911, 156),
        ], [
            line("PORTO SEGURO", 155, 56, 235),
            line("DES: PORTO SEGURO", 102, 129, 201),
            line("1372723", 268, 129, 298),
            line("-6.000,00", 448, 129, 480),
            line("106.303,57", 531, 129, 569),
            line("30/11/2026", 41, 148, 79),
            line("Total", 102, 162, 130),
            line("7.115,41", 362, 162, 391),
            line("535,70", 544, 162, 569),
            line("SALDO INVEST FÁCIL", 102, 422, 180),
            line("534,70", 544, 422, 569),
        ]]

        self.assertEqual(bradesco_credits(pages), [{
            "paymentDate": "16/11/2026",
            "paymentAmount": "7.115,41",
            "evidence": "PIX RECEBIDO REM: PORTO SEGURO SEGURO 16/11",
        }])
