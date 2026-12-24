# Ambient Status

A calm, brutalist status board for a vertical second monitor. Something useful to glance at that never asks for your attention.

**Live: https://krugou.github.io/ambient-status/**

- **Clock**: time, date, and how much of the workday is left.
- **Focus**: one task, and a dim line for the next one.
- **Today**: fixed meetings and deadlines. Past ones dim, the next one is marked.
- **Systems**: GitHub Actions results, plus disk space and pings with the local helper.
- **Outside**: weather and daylight.

It redraws once a minute and has no animation. The colours warm to amber from 16:00. At the end of the day the board clears to `DAY COMPLETE // GO OUTSIDE`, with weather and aurora activity.

## Keys

| Key | Does |
| --- | --- |
| `F` | Set the focus and the next task |
| `X` | Mark the focus done and move the next task up |
| `E` | Edit events |
| `S` | Settings: hours, days, place, repos |
| `C` | Scanlines and glow on or off |
| `D` | Show the day view after hours |

What you type is stored in your browser. Your place name goes to Open-Meteo for the forecast, and repo names go to GitHub.

To see the board at another time, add `?now=2026-01-15T14:30` to the address.

## Local helper

Optional. It adds a focus file, a calendar feed, disk space and pings. Needs Node 22 or newer.

```sh
npm install
npm start          # http://localhost:4180
npm link           # once, to get the focus command everywhere
```

```sh
focus "Refactor auth hook"
focus --next "Write the tests"
focus --done
```

The board updates right away. You can also edit `local/focus.txt` in any editor: line 1 is now, line 2 is next.

`local/config.json` is created on first start:

```json
{
  "calendar": "https://example.com/private-feed.ics",
  "disk": "C:\\",
  "diskWarnGb": 20,
  "pings": [{ "name": "my api", "url": "http://localhost:3000/health" }]
}
```

`calendar` takes an `.ics` address or a file path. The `local/` folder is never committed.

## Kiosk mode (Windows)

```powershell
Start-Process msedge -ArgumentList "--kiosk", "http://localhost:4180", "--edge-kiosk-type=fullscreen", "--user-data-dir=$env:TEMP\ambient-kiosk", "--window-position=1920,0"
```

Change `1920,0` to the top-left corner of your vertical screen. Close it with `Alt+F4`.

## Development

Plain HTML, CSS and JavaScript with no build step. `npm test` runs the tests. Every push to `main` deploys `site/` to GitHub Pages.

Weather by [Open-Meteo](https://open-meteo.com/). Aurora Kp index by [NOAA SWPC](https://www.swpc.noaa.gov/).
