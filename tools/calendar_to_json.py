
#!/usr/bin/env python3
"""
Converts the PSG Excel event calendar into data/calendar.json.

Expected Excel table: EventsTable

Expected columns:
    Name | Start | End | AllDay | Category | Location | Description

Usage:
    python tools/calendar_to_json.py input.xlsx data/calendar.json

All-day event convention:
    Enter the last day the event occurs in the Excel End column.
    The converter changes it to the exclusive end date expected by
    the website calendar.

Timed events are interpreted in America/Indiana/Indianapolis.
"""

import json
import sys
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

import openpyxl


LOCAL_TZ = ZoneInfo("America/Indiana/Indianapolis")
TABLE_NAME = "EventsTable"


def clean_text(value):
    if value is None:
        return ""
    return str(value).strip()


def parse_bool(value):
    """Read Excel TRUE/FALSE values, including text versions."""
    if isinstance(value, bool):
        return value

    if isinstance(value, (int, float)):
        return bool(value)

    value = str(value or "").strip().lower()

    if value in ("true", "yes", "1"):
        return True

    if value in ("false", "no", "0", ""):
        return False

    raise ValueError(f"Invalid AllDay value: {value!r}")


def parse_date(value):
    """Return a date from an Excel date cell or ISO date string."""
    if isinstance(value, datetime):
        return value.date()

    if isinstance(value, date):
        return value

    if isinstance(value, str):
        value = value.strip()
        if not value:
            return None

        try:
            return date.fromisoformat(value[:10])
        except ValueError:
            pass

    return None


def parse_datetime(value):
    """Return an Indiana-localized datetime."""
    if isinstance(value, datetime):
        result = value

    elif isinstance(value, date):
        result = datetime.combine(value, time.min)

    elif isinstance(value, str):
        value = value.strip()
        if not value:
            return None

        try:
            result = datetime.fromisoformat(
                value.replace("Z", "+00:00")
            )
        except ValueError:
            return None

    else:
        return None

    if result.tzinfo is None:
        result = result.replace(tzinfo=LOCAL_TZ)
    else:
        result = result.astimezone(LOCAL_TZ)

    return result


def find_events_table(workbook):
    """Find EventsTable on any worksheet."""
    for worksheet in workbook.worksheets:
        if TABLE_NAME in worksheet.tables:
            return worksheet, worksheet.tables[TABLE_NAME]

    raise ValueError(
        f"Could not find an Excel table named {TABLE_NAME!r}."
    )


def read_events(workbook):
    worksheet, table = find_events_table(workbook)

    # Read only the cells inside the named Excel table.
    table_rows = worksheet[table.ref]

    if not table_rows:
        raise ValueError("The EventsTable table is empty.")

    headers = [
        clean_text(cell.value).lower()
        for cell in table_rows[0]
    ]

    required = [
        "name",
        "start",
        "end",
        "allday",
        "category",
        "location",
        "description",
    ]

    missing = [name for name in required if name not in headers]

    if missing:
        raise ValueError(
            "EventsTable is missing these columns: "
            + ", ".join(missing)
        )

    column = {name: headers.index(name) for name in required}

    events = []

    for row_number, row in enumerate(table_rows[1:], start=2):
        values = [cell.value for cell in row]

        def get(name):
            index = column[name]
            return values[index] if index < len(values) else None

        name = clean_text(get("name"))

        # Ignore completely blank rows.
        if not name and all(value is None for value in values):
            continue

        # Ignore rows without an event name or dates.
        if not name:
            print(f"Skipping row {row_number}: missing Name.")
            continue

        try:
            all_day = parse_bool(get("allday"))

            if all_day:
                start_date = parse_date(get("start"))
                end_date = parse_date(get("end"))

                if not start_date:
                    print(f"Skipping row {row_number}: invalid Start date.")
                    continue

                if not end_date:
                    end_date = start_date

                if end_date < start_date:
                    print(f"Skipping row {row_number}: End is before Start.")
                    continue

                # Website calendar expects an exclusive end date.
                exclusive_end = end_date + timedelta(days=1)

                start_value = start_date.isoformat()
                end_value = exclusive_end.isoformat()

            else:
                start_dt = parse_datetime(get("start"))
                end_dt = parse_datetime(get("end"))

                if not start_dt or not end_dt:
                    print(f"Skipping row {row_number}: invalid Start or End time.")
                    continue

                if end_dt <= start_dt:
                    print(f"Skipping row {row_number}: End must be after Start.")
                    continue

                start_value = start_dt.isoformat()
                end_value = end_dt.isoformat()

            category = clean_text(get("category")) or "General"

            event = {
                "title": name,
                "start": start_value,
                "end": end_value,
                "allDay": all_day,
                "category": category,
                "location": clean_text(get("location")),
                "description": clean_text(get("description")),
            }

            events.append(event)

        except (ValueError, TypeError) as error:
            print(f"Skipping row {row_number}: {error}")

    events.sort(key=lambda event: (event["start"], event["title"].lower()))

    return events


def main(source, destination):
    workbook = openpyxl.load_workbook(
        source,
        data_only=True,
        read_only=False,
    )

    events = read_events(workbook)

    data = {
        "generatedAt": datetime.now(timezone.utc).strftime(
            "%Y-%m-%dT%H:%M:%SZ"
        ),
        "timeZone": "America/Indiana/Indianapolis",
        "events": events,
    }

    with open(destination, "w", encoding="utf-8") as output:
        json.dump(data, output, indent=2, ensure_ascii=False)

    print(f"Wrote {destination}: {len(events)} events.")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)

    main(sys.argv[1], sys.argv[2])
