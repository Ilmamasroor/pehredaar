# Shared constants

The same enums in three languages. Copy, don't retype: if a value changes, update all three files and `docs/API_CONTRACT.md` in the same PR (Ilma approves).

- `constants.js` — PWA and Core API (`import { Mode } from "../../shared/constants/constants.js"`)
- `constants.py` — Vision service
- `constants.h` — ESP32 firmware. Arduino cannot include files outside the sketch folder, so `firmware/esp32/pehredaar_constants.h` is a copy: update both.
