#!/usr/bin/env python3
"""Burnett Street rainfall archive: one row per month in /config/rain_monthly.csv.

  python3 /config/rain_archive.py add <year> <month> <mm>   save or replace a month
  python3 /config/rain_archive.py json                      print the archive as JSON

Used by shell_command.rain_archive_add (month-end automation) and by the
command_line sensor "Rain Archive" in configuration.yaml. Standard library only.
"""
import csv, json, os, sys, tempfile
from datetime import datetime

PATH = os.environ.get("RAIN_ARCHIVE_CSV", "/config/rain_monthly.csv")
HEADER = ["year", "month", "mm"]


def load():
    comments, rows = [], {}
    if not os.path.exists(PATH):
        return comments, rows
    with open(PATH, newline="", encoding="utf-8") as f:
        for line in f:
            s = line.strip()
            if not s:
                continue
            if s.startswith("#"):
                comments.append(s)
                continue
            if s.lower().startswith("year,"):
                continue
            y, m, v = s.split(",")[:3]
            rows[(int(y), int(m))] = float(v)
    return comments, rows


def save(comments, rows):
    d = os.path.dirname(PATH) or "."
    fd, tmp = tempfile.mkstemp(dir=d, suffix=".tmp")
    with os.fdopen(fd, "w", newline="", encoding="utf-8") as f:
        for c in comments:
            f.write(c + "\n")
        f.write(",".join(HEADER) + "\n")
        for (y, m) in sorted(rows):
            v = round(rows[(y, m)], 1)
            f.write("%d,%d,%s\n" % (y, m, ("%g" % v)))
    os.replace(tmp, PATH)


def summary(rows):
    years = sorted({y for y, _ in rows})
    monthly = {str(y): [rows.get((y, m)) for m in range(1, 13)] for y in years}
    complete = [y for y in years if all(rows.get((y, m)) is not None for m in range(1, 13))]
    totals = {str(y): round(sum(rows[(y, m)] for m in range(1, 13) if (y, m) in rows), 1)
              for y in years}
    complete_totals = {str(y): totals[str(y)] for y in complete}
    if complete:
        avg_m = [round(sum(rows[(y, m)] for y in complete) / len(complete), 1) for m in range(1, 13)]
        avg_year = round(sum(complete_totals.values()) / len(complete), 1)
    else:
        avg_m, avg_year = [None] * 12, 0
    return {
        "average_year": avg_year,
        "monthly_average": avg_m,
        "years_in_average": [str(y) for y in complete],
        "yearly_totals": complete_totals,
        "monthly": monthly,
        "updated": datetime.now().strftime("%Y-%m-%d %H:%M"),
    }


def main(argv):
    comments, rows = load()
    if len(argv) >= 2 and argv[1] == "json":
        print(json.dumps(summary(rows)))
        return 0
    if len(argv) == 5 and argv[1] == "add":
        y, m, v = int(argv[2]), int(argv[3]), float(argv[4])
        if not (1 <= m <= 12 and 1990 < y < 2200 and 0 <= v <= 1500):
            print("rejected: out of range", file=sys.stderr)
            return 2
        rows[(y, m)] = v
        save(comments, rows)
        print("saved %d-%02d = %g mm" % (y, m, round(v, 1)))
        return 0
    print(__doc__, file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
