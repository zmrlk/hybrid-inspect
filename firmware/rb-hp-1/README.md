# RB-HP-1 demo board

Firmware that turns any ESP32 or Arduino board with USB serial into the fictional RB-HP-1 heat pump controller. It is read-only: it answers `identify` and `export` at 115200 baud and refuses everything else. The export is the same text as `public/demo/devices/rb-hp-1-before.txt`, so the board and that file give the same readings.

Flash with Arduino IDE or `arduino-cli compile --upload -b <fqbn> -p <port> firmware/rb-hp-1`.

In Chrome on a laptop, RedactBay reads it through Web Serial (`src/device/serial/index.ts`): it sends `export`, takes everything from the `RB-HP-1 EXPORT` header up to `# RB-HP-1 END` and validates it with the same reader as the file import. Without the board, load the export file instead.
