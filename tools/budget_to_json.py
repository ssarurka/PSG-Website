#!/usr/bin/env python3
"""
Turns the treasurer's budget workbook (PSG 2026-2027 Budget.xlsx) into
data/budget.json, which budget.html reads.

    python tools/budget_to_json.py "PSG 2026-2027 Budget.xlsx" data/budget.json

PRIVACY: this script only reads the summary sheets, each branch's expense
tables, and the Small Grants list. It never reads "Current Ledger", "Ledger",
"Internal Spending" or the account sheets, so payee names, payment status and
P-card details never reach the website.

It reads the values Excel last calculated (the numbers you see in Excel), so
the workbook must have been saved by Excel / Excel for the web, which is what
SharePoint always does.
"""
import json
import sys
from datetime import date, datetime, timezone

import openpyxl

# Summary rows on "Overall Budget" -> the sheet holding that section's detail.
# If the treasurer adds a new section, add it here.
SECTIONS = [
    ("Operations Budget", "Operations", "Operations"),
    ("Cabinet Budget", "Cabinet", "Cabinet"),
    ("Board of Directors Budget", "BOD", "Board of Directors"),
    ("Student Senate Budget", "Senate", "Student Senate"),
    ("Supreme Court Budget", "Court", "Supreme Court"),
    ("Retreats and Conferences Budget", "Retreats & Conferences", "Retreats & Conferences"),
    ("Small Grants", "PSG Small Grants", "Small Grants"),
]


def num(v):
    return round(float(v), 2) if isinstance(v, (int, float)) and not isinstance(v, bool) else 0.0


def text(v):
    if v is None:
        return ""
    s = str(v).strip()
    return "" if s.upper() == "N/A" else s


def day(v):
    """ISO date, or None for blanks / placeholders like '?/?' or 'N/A'."""
    if isinstance(v, (datetime, date)):
        return v.strftime("%Y-%m-%d")
    return None


def norm(s):
    return " ".join(str(s or "").lower().replace(".", "").split())


def rows(ws):
    return [list(r) for r in ws.iter_rows(values_only=True)]


def find_row(table, first_cell):
    for i, r in enumerate(table):
        if r and norm(r[0]) == norm(first_cell):
            return i
    return None


def read_overall(ws):
    t = rows(ws)
    funds = []
    i = find_row(t, "Source of Funds")
    for r in t[i + 1:]:
        if not r[0]:
            break
        if norm(r[0]).startswith("total"):
            continue
        funds.append({"name": text(r[0]), "amount": num(r[2] if r[2] is not None else r[1])})
    summary = {}
    i = find_row(t, "Use of Funds")
    for r in t[i + 1:]:
        if not r[0]:
            break
        summary[norm(r[0])] = {"budgeted": num(r[1]), "used": num(r[2]), "remaining": num(r[3])}
    return funds, summary


def read_section(ws):
    """Sub-categories (top table) + each one's expense table below it."""
    t = rows(ws)
    subs = []
    start = next(i for i, r in enumerate(t) if norm(r[0]) == "description" and "budget" in norm(r[1]))
    for r in t[start + 1:]:
        if not r[0] or norm(r[0]).startswith("total"):
            break
        subs.append({"name": text(r[0]), "budgeted": num(r[1]), "used": num(r[2]),
                     "remaining": num(r[3]), "expenses": []})

    # Expense tables: a header row whose 2nd/3rd cells are "Reason"/"Vendor".
    # They appear in the same order as the sub-categories above.
    tables = [i for i, r in enumerate(t) if len(r) > 2 and norm(r[1]) == "reason" and norm(r[2]) == "vendor"]
    for n, h in enumerate(tables):
        if n >= len(subs):
            break
        for r in t[h + 1:]:
            if r[0] is not None and norm(r[0]).startswith("total"):
                break
            amount = r[4] if len(r) > 4 else None
            if not isinstance(amount, (int, float)) or not r[0]:
                continue
            subs[n]["expenses"].append({
                "item": text(r[0]), "reason": text(r[1]), "vendor": text(r[2]),
                "date": day(r[3]), "amount": num(amount),
                "event": text(r[5]) if len(r) > 5 else "",
                "eventDate": day(r[6]) if len(r) > 6 else None,
            })
    return subs


def read_grants(ws):
    t = rows(ws)
    i = next((i for i, r in enumerate(t) if norm(r[0]) == "student org"), None)
    out = []
    if i is None:
        return out
    for r in t[i + 1:]:
        if not r[0] or norm(r[0]).startswith("total"):
            continue
        if isinstance(r[2], (int, float)):
            out.append({"org": text(r[0]), "date": day(r[1]), "amount": num(r[2])})
    return out


def main(src, dest):
    wb = openpyxl.load_workbook(src, data_only=True, read_only=False)
    funds, summary = read_overall(wb["Overall Budget"])

    sections = []
    for row_name, sheet, label in SECTIONS:
        s = summary.get(norm(row_name), {"budgeted": 0, "used": 0, "remaining": 0})
        entry = {"name": label, **s, "subcategories": []}
        if sheet in wb.sheetnames:
            if sheet == "PSG Small Grants":
                entry["grants"] = read_grants(wb[sheet])
            else:
                entry["subcategories"] = read_section(wb[sheet])
        sections.append(entry)

    total = summary.get(norm("Total PSG 2026-2027 Budget")) or {
        k: round(sum(s[k] for s in sections), 2) for k in ("budgeted", "used", "remaining")}

    # Sanity check: a total budget of 0 means the "Overall Budget" layout
    # changed or the file was never recalculated (formulas with no saved
    # values). Stop with an error instead of publishing zeros.
    if total["budgeted"] == 0:
        sys.exit("No budget totals found: was the workbook saved from Excel?")

    data = {
        "fiscalYear": "2026-2027",
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "funds": funds,
        "total": total,
        "sections": sections,
    }
    with open(dest, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=1, ensure_ascii=False)
    print(f"Wrote {dest}: ${total['used']:,.2f} used of ${total['budgeted']:,.2f}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])