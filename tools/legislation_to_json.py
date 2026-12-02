import json
import sys
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.parse import urlparse

import openpyxl


REQUIRED_COLUMNS = [
    "Legislation Name",
    "Type",
    "Date Passed",
    "Link",
    "Description",
]


def clean(value):
    if value is None:
        return ""
    return str(value).strip()


def normalize(value):
    return " ".join(clean(value).lower().split())


def iso_date(value):
    """Convert Excel dates to YYYY-MM-DD; preserve unrecognized text."""
    if isinstance(value, (datetime, date)):
        return value.strftime("%Y-%m-%d")

    value = clean(value)
    if not value:
        return ""

    # Handle dates stored as text in common formats.
    for fmt in ("%Y-%m-%d", "%m/%d/%Y", "%m/%d/%y"):
        try:
            return datetime.strptime(value, fmt).strftime("%Y-%m-%d")
        except ValueError:
            pass

    return value


def get_link(cell):
    """Use the actual hyperlink target when the cell contains one."""
    value = cell.hyperlink.target if cell.hyperlink else cell.value
    return clean(value)


def valid_link(value):
    parsed = urlparse(value)
    return parsed.scheme in ("http", "https") and bool(parsed.netloc)


def main(src, dest):
    wb = openpyxl.load_workbook(
        src,
        data_only=True,
        read_only=False
    )

    if not wb.worksheets:
        sys.exit("The workbook does not contain any worksheets.")

    # Uses the first worksheet. Change this if your legislation data
    # is stored on a specific named worksheet.
    ws = wb.worksheets[0]

    header_row = next(
        ws.iter_rows(min_row=1, max_row=1, values_only=True),
        None
    )

    if not header_row:
        sys.exit("The legislation worksheet is empty.")

    headers = {
        normalize(value): index
        for index, value in enumerate(header_row)
        if value is not None
    }

    missing = [
        column for column in REQUIRED_COLUMNS
        if normalize(column) not in headers
    ]

    if missing:
        sys.exit(
            "Missing required columns: " + ", ".join(missing)
        )

    columns = {
        column: headers[normalize(column)]
        for column in REQUIRED_COLUMNS
    }

    records = []

    for row_number, row in enumerate(
        ws.iter_rows(min_row=2),
        start=2
    ):
        def value(column):
            index = columns[column]
            return row[index].value if index < len(row) else None

        name = clean(value("Legislation Name"))
        legislation_type = clean(value("Type"))
        passed = iso_date(value("Date Passed"))
        description = clean(value("Description"))

        link_cell = row[columns["Link"]]
        link = get_link(link_cell)

        # Ignore completely blank rows.
        if not any([name, legislation_type, passed, link, description]):
            continue

        if not name:
            sys.exit(
                f"Row {row_number}: legislation name is missing."
            )

        if not link or not valid_link(link):
            sys.exit(
                f"Row {row_number}: missing or invalid HTTP(S) link."
            )

        records.append({
            "name": name,
            "type": legislation_type,
            "date": passed,
            "pdf": link,
            "description": description,
        })

    if not records:
        sys.exit("No legislation records found. Nothing was published.")

    data = {
        "generatedAt": datetime.now(timezone.utc).strftime(
            "%Y-%m-%dT%H:%M:%SZ"
        ),
        "bills": records,
    }

    output = Path(dest)
    output.parent.mkdir(parents=True, exist_ok=True)

    with output.open("w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)

    print(f"Wrote {dest}: {len(records)} legislation records.")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)

    main(sys.argv[1], sys.argv[2])