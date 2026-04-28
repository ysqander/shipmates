import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import json

from bot.db import DB_PATH, init_db, upsert_participant

SEED_PATH = ROOT / "data" / "dev_seed.json"


def main() -> None:
    init_db(DB_PATH)
    entries = json.loads(SEED_PATH.read_text())
    for payload in entries:
        upsert_participant(payload, DB_PATH)
    print(f"Seeded {len(entries)} participants into {DB_PATH}")


if __name__ == "__main__":
    main()
