# RB-HP-1 demo controller

RB-HP-1 is a fictional heat pump controller. The files here are simulated; no real device, person or site.

| File | What |
|---|---|
| `rb-hp-1-before.txt` | Export before repair: active fault `E-HP`, blocked outdoor exchanger |
| `rb-hp-1-after.txt` | Export of the same controller after cleaning and reset: no active fault |
| `rb-hp-1.profile.json` | Device profile: what can be read, what the simulator may change, limits and forbidden writes |
| `rb-hp-1.service.json` | What the simulator reads after a person confirms the physical work of a field action (cleaned exchanger: ΔT 5.1 K); only `sensor.*` readings, never faults, modes or counters |

## Export format

Plain UTF-8 text, one entry per line. Line 1 is `RB-HP-1 EXPORT 1`. Blank lines and lines starting with `#` are ignored. Every other line is `<section>.<key>=<value>`:

- `identify`: `manufacturer`, `model`, `serial`, `firmware` (required; select the device pack)
- `read`: readings described in the profile (state, faults, sensors, counters, settings)
- `config`: site data such as Wi-Fi SSID, Wi-Fi password and GPS
- `note`: free text left by the installer

`config` and `note` carry personal and site data. They stay on the laptop and are removed before anything is shared.

Reader and write checks: `src/domain/device-profile/index.ts`.
