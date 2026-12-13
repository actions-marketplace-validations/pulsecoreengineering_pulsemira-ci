# PulseMIRA Test

Test your Arduino, Raspberry Pi Pico and ESP32 sketches on every push, with no
hardware. This action builds the sketch on [PulseMIRA](https://mira.pulsecoreengineering.com)
and runs it in the same simulator as the PulseMIRA editor, stepping through
test scenarios you write in YAML: wait for serial text, press buttons, turn
knobs, type into the serial port and check pins.

```yaml
name: Firmware tests
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pulsecoreengineering/pulsemira-ci@v1
        with:
          token: ${{ secrets.PULSEMIRA_TOKEN }}
          path: firmware
          board: uno
```

## Setup

1. Sign in at [mira.pulsecoreengineering.com](https://mira.pulsecoreengineering.com/app),
   open the account menu and choose **API keys**. Make a key.
2. In your repository, go to **Settings → Secrets and variables → Actions**
   and add it as a secret named `PULSEMIRA_TOKEN`.
3. Put a `*.test.yaml` scenario next to your sketch and add the workflow above.

## A test scenario

```yaml
name: The LED blinks every half second
timeout: 5s
steps:
  - delay: 100ms
  - expect-pin: { pin: 13, value: high }
  - wait-pin: { pin: 13, value: low, timeout: 1s }
```

Every step, board and pin name is in the
[CI docs](https://mira.pulsecoreengineering.com/docs/ci).

## Inputs

| Input | Default | |
|---|---|---|
| `token` | | Your PulseMIRA API key. Builds and ESP32 tests need it. |
| `path` | `.` | The folder with the sketch and its `*.test.yaml` files |
| `board` | | `uno`, `nano`, `mega`, `pico` or `esp32`; `all` for every board, or a list such as `uno,pico` (or `"board"` in `pulsemira.json`) |
| `scenarios` | every `*.test.yaml` | Scenario files to run, separated by spaces |
| `firmware` | | Test an already-built `.hex`, `.uf2` or `.bin` instead of building |
| `timeout` | | Overrides every scenario's timeout, for example `20s` |
| `junit` | `pulsemira-results.xml` | Where to write a JUnit XML report |

The step fails when a test fails (exit code 1), when the setup is wrong
(exit code 2), or when the sketch doesn't build (exit code 3). With
`board: all`, the sketch is built and tested on every board, the log ends
with a pass/fail line per board, and the step fails if any board fails.
Each board's runs use CI minutes.

## CI minutes

Each run counts toward your account's CI minutes for the month: 100 on Free
and 2,000 on Pro, reset on the 1st (UTC). Minutes are counted in simulated
time, so a 10-second test of an Uno uses 10 seconds even though it finishes
in well under one. You can see every run, and how many minutes are left, in
the editor under **CI runs** in the account menu.

## Outside GitHub

The same tool is on npm, so it runs in GitLab, Jenkins or on your laptop:

```sh
PULSEMIRA_TOKEN=pk_... npx pulsemira test firmware --board uno
```

## License

MIT, see `LICENSE`. This covers the action and the `pulsemira` CLI. The
PulseMIRA compile service and simulator behind the API key are not part of it.

PulseMIRA is made by PulseCore Engineering. The simulators bundled in `dist/`
use avr8js and rp2040js (MIT) and the RP2040 boot ROM (BSD-3-Clause); their
licences are in `dist/THIRD_PARTY_NOTICES.txt`.
