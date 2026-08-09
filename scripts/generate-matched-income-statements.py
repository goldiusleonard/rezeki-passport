from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen.canvas import Canvas


OUTPUT = Path(__file__).resolve().parents[1] / "output" / "pdf"
NAVY = colors.HexColor("#16233F")
GOLD = colors.HexColor("#B98B34")
PAPER = colors.HexColor("#F6F3EA")
GREEN = colors.HexColor("#167C5B")
MUTED = colors.HexColor("#637083")


def money(value: float) -> str:
    return f"RM {value:,.2f}"


def line(canvas: Canvas, y: float) -> None:
    canvas.setStrokeColor(colors.HexColor("#D8D3C7"))
    canvas.setLineWidth(0.6)
    canvas.line(22 * mm, y, 188 * mm, y)


def draw_statement(path: Path, provider: str, statement_kind: str, transaction_date: str, description: str, amount: float, accent: colors.Color) -> None:
    canvas = Canvas(str(path), pagesize=A4)
    width, height = A4
    canvas.setTitle(f"{statement_kind} - Goldius Leonard - July 2026")
    canvas.setAuthor("Rezeki Passport demo fixtures")

    canvas.setFillColor(PAPER)
    canvas.rect(0, 0, width, height, fill=1, stroke=0)
    canvas.setFillColor(NAVY)
    canvas.rect(0, height - 48 * mm, width, 48 * mm, fill=1, stroke=0)
    canvas.setFillColor(GOLD)
    canvas.rect(0, height - 48 * mm, 8 * mm, 48 * mm, fill=1, stroke=0)

    canvas.setFillColor(colors.white)
    canvas.setFont("Helvetica-Bold", 19)
    canvas.drawString(22 * mm, height - 22 * mm, provider)
    canvas.setFont("Helvetica", 9)
    canvas.setFillColor(colors.HexColor("#DDE4F0"))
    canvas.drawString(22 * mm, height - 29 * mm, "DEMO INCOME VERIFICATION DOCUMENT")
    canvas.setFont("Helvetica-Bold", 11)
    canvas.setFillColor(GOLD)
    canvas.drawRightString(188 * mm, height - 22 * mm, statement_kind.upper())
    canvas.setFont("Helvetica", 9)
    canvas.setFillColor(colors.white)
    canvas.drawRightString(188 * mm, height - 36 * mm, "Statement period: 01 Jul 2026 - 31 Jul 2026")

    top = height - 64 * mm
    canvas.setFillColor(NAVY)
    canvas.setFont("Helvetica-Bold", 10)
    canvas.drawString(22 * mm, top, "ACCOUNT HOLDER")
    canvas.setFont("Helvetica-Bold", 16)
    canvas.drawString(22 * mm, top - 9 * mm, "Goldius Leonard")
    canvas.setFont("Helvetica", 9)
    canvas.setFillColor(MUTED)
    canvas.drawString(22 * mm, top - 16 * mm, "Malaysian Ringgit (MYR) | Personal income verification statement")
    line(canvas, top - 23 * mm)

    table_top = top - 35 * mm
    canvas.setFillColor(NAVY)
    canvas.setFont("Helvetica-Bold", 9)
    canvas.drawString(24 * mm, table_top, "DATE")
    canvas.drawString(55 * mm, table_top, "INCOMING CREDIT")
    canvas.drawRightString(185 * mm, table_top, "AMOUNT (MYR)")
    canvas.setFillColor(colors.HexColor("#E7E3D9"))
    canvas.rect(22 * mm, table_top - 8 * mm, 166 * mm, 12 * mm, fill=1, stroke=0)
    canvas.setFillColor(NAVY)
    canvas.setFont("Helvetica", 10)
    canvas.drawString(24 * mm, table_top - 1 * mm, transaction_date)
    canvas.drawString(55 * mm, table_top - 1 * mm, description)
    canvas.setFont("Helvetica-Bold", 10)
    canvas.setFillColor(GREEN)
    canvas.drawRightString(185 * mm, table_top - 1 * mm, money(amount))
    line(canvas, table_top - 14 * mm)

    summary_y = table_top - 38 * mm
    canvas.setFillColor(accent)
    canvas.roundRect(22 * mm, summary_y, 166 * mm, 23 * mm, 3 * mm, fill=1, stroke=0)
    canvas.setFillColor(colors.white)
    canvas.setFont("Helvetica-Bold", 10)
    canvas.drawString(28 * mm, summary_y + 14 * mm, "TOTAL INCOME CREDITS FOR THIS STATEMENT")
    canvas.setFont("Helvetica", 8)
    canvas.drawString(28 * mm, summary_y + 7 * mm, "One eligible income credit recorded during the statement period")
    canvas.setFont("Helvetica-Bold", 18)
    canvas.drawRightString(182 * mm, summary_y + 10 * mm, money(amount))

    foot_y = 38 * mm
    canvas.setFillColor(MUTED)
    canvas.setFont("Helvetica", 8)
    canvas.drawString(22 * mm, foot_y, "This fictional statement is a demo fixture. It contains no real account, card, or reference numbers.")
    canvas.drawRightString(188 * mm, foot_y, "Rezeki Passport | July 2026")
    canvas.showPage()
    canvas.save()


def main() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    draw_statement(
        OUTPUT / "bank-statement-goldius-leonard-matched-july-2026.pdf",
        "CIMB BANK",
        "Bank Statement",
        "12 Jul 2026",
        "Delivery platform payout",
        1000.00,
        colors.HexColor("#234A7D"),
    )
    draw_statement(
        OUTPUT / "e-wallet-statement-goldius-leonard-matched-july-2026.pdf",
        "TNG eWallet",
        "E-Wallet Statement",
        "18 Jul 2026",
        "Customer service payment",
        250.00,
        colors.HexColor("#145A52"),
    )


if __name__ == "__main__":
    main()
