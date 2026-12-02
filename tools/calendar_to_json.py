#!/usr/bin/env python3
"""
Turns the calendar export that Power Automate saves in SharePoint
(PSG-calendar-feed.json, raw Microsoft Graph "calendarView" output for the
PSG group calendar) into data/calendar.json, which calendar.html reads.

    python tools/calendar_to_json.py PSG-calendar-feed.json data/calendar.json

What reaches the website: title, start/end, all-day flag, location, a short
description, categories, and whether the event was cancelled.

What never does: organizer and attendee names/emails, the full event body,
online-meeting join links (Teams/Zoom), and any event marked Private or
Confidential in Outlook.
"""
import json
import re
import sys
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

LOCAL_TZ = "America/Indiana/Indianapolis"
LOCAL = ZoneInfo(LOCAL_TZ)

# Lines in a description that are meeting-join boilerplate or contain join
# details. They're dropped so nobody can join internal calls from the website.
JOIN_LINE = re.compile(
    r"(teams\.microsoft\.com|teams\.live\.com|zoom\.us|webex\.com|meet\.google\.com|"
    r"join (the )?(meeting|on your|with)|meeting id|passcode|password|dial[- ]in|"
    r"microsoft teams|click here to join|need help\?|^_{5,})",
    re.IGNORECASE,
)
# Links to online meetings are removed; other links (RSVP forms etc.) stay.
MEETING_URL = re.compile(
    r"<?https?://[^\s>]*(teams\.microsoft\.com|teams\.live\.com|zoom\.us|webex\.com|meet\.google\.com)[^\s>]*>?",
    re.IGNORECASE,
)


def text(v):
    return " ".join(str(v or "").split())


def describe(preview):
    """Plain-text bodyPreview -> short, safe description."""
    if not preview:
        return ""
    # Teams invitations start with a line of underscores; cut there.
    preview = re.split(r"_{5,}", str(preview))[0]
    keep = []
    for line in re.split(r"[\r\n]+", preview):
        line = line.strip()
        if not line or JOIN_LINE.search(line):
            continue
        keep.append(MEETING_URL.sub("", line).strip())
    out = " ".join(l for l in keep if l)
    return out[:280].rstrip() + ("…" if len(out) > 280 else "")


def parse_graph_time(t):
    """Graph gives {"dateTime": "2026-12-05T23:00:00.0000000", "timeZone": "UTC"}."""
    raw = (t or {}).get("dateTime", "")
    if not raw:
        return None
    base = raw.split(".")[0]                     # drop the 7-digit fractions
    dt = datetime.strptime(base, "%Y-%m-%dT%H:%M:%S")
    tzname = (t or {}).get("timeZone") or "UTC"
    try:
        tz = timezone.utc if tzname.upper() == "UTC" else ZoneInfo(tzname)
    except Exception:
        tz = timezone.utc                       # Windows zone names etc.: Graph defaults to UTC anyway
    return dt.replace(tzinfo=tz)


def location_name(loc):
    name = text((loc or {}).get("displayName"))
    if not name:
        return ""
    if re.search(r"teams meeting|zoom|webex|online", name, re.IGNORECASE):
        return "Online"
    return name


def convert(ev):
    if (ev.get("sensitivity") or "normal").lower() in ("private", "confidential"):
        return None
    title = text(ev.get("subject"))
    cancelled = bool(ev.get("isCancelled")) or bool(re.match(r"cancel+ed:", title, re.IGNORECASE))
    title = re.sub(r"^cancel+ed:\s*", "", title, flags=re.IGNORECASE)
    if not title:
        return None
    all_day = bool(ev.get("isAllDay"))
    start, end = parse_graph_time(ev.get("start")), parse_graph_time(ev.get("end"))
    if not start:
        return None

    if all_day:
        # All-day events are "floating" dates: use the date as written.
        # end is exclusive (a one-day event on Dec 5 ends Dec 6).
        s, e = start.date().isoformat(), (end.date().isoformat() if end else None)
    else:
        s = start.astimezone(LOCAL).isoformat(timespec="minutes")
        e = end.astimezone(LOCAL).isoformat(timespec="minutes") if end else None

    online = bool(ev.get("isOnlineMeeting"))
    loc = location_name(ev.get("location"))
    if online and not loc:
        loc = "Online"

    return {
        "id": text(ev.get("iCalUId") or ev.get("id"))[-24:],
        "title": title,
        "start": s,
        "end": e,
        "allDay": all_day,
        "location": loc,
        "description": describe(ev.get("bodyPreview")),
        "categories": [text(c) for c in (ev.get("categories") or []) if text(c)],
        "cancelled": cancelled,
    }


def main(src, dest):
    with open(src, encoding="utf-8-sig") as f:
        raw = f.read().strip()
    data = json.loads(raw)
    if isinstance(data, str):                    # file saved as a JSON string of JSON
        data = json.loads(data)
    if isinstance(data, dict) and "body" in data and "value" not in data:
        data = data["body"]                      # whole HTTP response saved instead of its body
    items = data.get("value") if isinstance(data, dict) else data
    if not isinstance(items, list):
        sys.exit("Couldn't find the list of events ('value') in the feed file.")
    if isinstance(data, dict) and data.get("@odata.nextLink"):
        print("::warning::The feed has more events than one page. Raise $top in the Power Automate URL.")

    events, seen = [], set()
    for ev in items:
        out = convert(ev)
        if not out:
            continue
        key = (out["title"], out["start"])       # recurring-series duplicates, double-booked copies
        if key in seen:
            continue
        seen.add(key)
        events.append(out)
    events.sort(key=lambda e: e["start"])

    result = {
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "timeZone": LOCAL_TZ,
        "events": events,
    }
    with open(dest, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=1, ensure_ascii=False)
    print(f"Wrote {dest}: {len(events)} events")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])