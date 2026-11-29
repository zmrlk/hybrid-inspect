// Fictional RB-HP-1 heat pump controller for the RedactBay demo (ESP32 or Arduino, USB serial).
// Read-only: it answers `identify` and `export` and changes nothing; every other line is refused.
// EXPORT_TEXT must stay byte-identical to public/demo/devices/rb-hp-1-before.txt, so a board and
// that file give the same readings (checked by tests/unit/device/serial.test.ts).

#include <Arduino.h>

static const char EXPORT_TEXT[] PROGMEM = R"RBHP(
RB-HP-1 EXPORT 1
# Simulated export of a fictional controller. Exported before repair.
identify.manufacturer=Tavmelby
identify.model=AW-9
identify.serial=AW9-25-1182
identify.firmware=2.4.1

read.state.mode=standby
read.state.compressor=off
read.fault.active=E-HP
read.fault.history=E-HP@2026-11-28T07:41:00Z;E-HP@2026-11-27T22:15:00Z
read.sensor.outdoor_c=3.5
read.sensor.flow_c=29.0
read.sensor.return_c=27.5
read.sensor.hp_bar=24.0
read.sensor.lp_bar=6.1
read.sensor.evaporator_delta_k=11.2
read.sensor.fan_rpm=420
read.counter.compressor_hours=3120
read.counter.starts=4810
read.counter.dry_run_minutes=0
read.setting.flow_setpoint_c=35.0
read.setting.pump_speed_pct=70

# Site data written by the installer; must be removed before anything leaves the laptop.
config.wifi.ssid=HALDEN-HOME-5G
config.wifi.password=river-corn-4417
config.site.gps=52.10000,21.00000
note.installer=Owner Mira Halden asks for a call at 555-0142 before visits; spare key in the meter box.
)RBHP";

static const char END_MARKER[] = "# RB-HP-1 END";

// Prints the export, or with identifyOnly just its header and identify lines.
static void printExport(bool identifyOnly) {
  char line[160];
  size_t n = 0;
  bool first = true;
  // Index 0 is the newline that opens the raw string literal.
  for (size_t i = 1;; i++) {
    char c = pgm_read_byte(EXPORT_TEXT + i);
    if (c != '\n' && c != '\0') {
      if (n < sizeof(line) - 1) line[n++] = c;
      continue;
    }
    line[n] = '\0';
    if (!identifyOnly || first || strncmp(line, "identify.", 9) == 0) {
      if (!(c == '\0' && n == 0)) Serial.println(line);
    }
    first = false;
    n = 0;
    if (c == '\0') break;
  }
  Serial.println(END_MARKER);
}

void setup() {
  Serial.begin(115200);
}

void loop() {
  static char cmd[32];
  static size_t len = 0;
  while (Serial.available() > 0) {
    char c = Serial.read();
    if (c == '\r') continue;
    if (c != '\n') {
      if (len < sizeof(cmd) - 1) cmd[len++] = c;
      continue;
    }
    cmd[len] = '\0';
    len = 0;
    if (strcmp(cmd, "export") == 0) printExport(false);
    else if (strcmp(cmd, "identify") == 0) printExport(true);
    else if (cmd[0] != '\0') Serial.println("# ERR read-only device: use identify or export");
  }
}
