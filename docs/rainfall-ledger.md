# Rainfall Ledger card setup

The Rainfall Ledger card (`custom:burnett-vintage-rainfall-ledger`) is a
hand-ruled ledger of monthly rainfall: a row per month, a column per
year, and the long-term average alongside. Months at least 25% wetter
or drier than average are tinted, the current year is picked out with a
red rule, and the month in progress is filled in live (in italics) until
it is saved at month end.

Like the Records card it only displays data. The data lives in a small
archive file that is read by a `command_line` sensor.

## 1. The archive

1. Copy [`archive/rain_archive.py`](../archive/rain_archive.py) to your
   Home Assistant `/config` folder.
2. Copy [`archive/rain_monthly.example.csv`](../archive/rain_monthly.example.csv)
   to `/config/rain_monthly.csv` and replace its rows with your own
   history (`year,month,mm`, one row per month).
3. Merge [`archive/rain-archive.yaml`](../archive/rain-archive.yaml) into
   `configuration.yaml` and `automations.yaml`, then restart.

`sensor.rain_archive` then carries these attributes: `monthly`
(year → twelve values, `null` where not recorded), `yearly_totals` and
`monthly_average` (both from complete years only). The month-end
automation adds each new month on its own.

## 2. Add the card

```yaml
type: custom:burnett-vintage-rainfall-ledger
archive_entity: sensor.rain_archive
month_entity: sensor.rain_this_month      # optional — fills the month in progress
year_entity: sensor.rain_year_to_date     # optional — "year to date" footnote
name: Burnett Street
subtitle: Weather Station
established: "2026"
theme: classic_oak          # or "observatory"
years_shown: 5              # most recent years to show
footnote: "Rain data before July 2026 obtained from West Crichie Farm."   # optional
```

| Option | Default | Notes |
| --- | --- | --- |
| `archive_entity` | required | Sensor with the `monthly` attribute |
| `month_entity` | none | Rain so far this month; shown in italics until saved |
| `year_entity` | none | Adds "<year> to date … % of an average year" |
| `years_shown` | 5 | Most recent years to show |
| `unit` | mm | Label only |
| `footnote` | none | Optional line of text under the table, e.g. where older data came from |
| `wet_threshold` / `dry_threshold` | 25 | % above/below average that tints a month |
| `theme` | classic_oak | or `observatory` |

Tapping the card opens the archive sensor's more-info dialog. The card
tightens its spacing automatically on narrow screens.
