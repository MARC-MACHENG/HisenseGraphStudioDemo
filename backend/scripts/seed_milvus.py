"""Create hisense_mkt_defects if missing and upsert the bundled seed dictionary.

Run from the backend directory:
    python scripts/seed_milvus.py

The script connects to an existing Milvus instance; it does not install or launch Milvus.
"""
from __future__ import annotations
import asyncio
import json
from pathlib import Path
from app.services.vector_search import defect_index


async def main() -> None:
    seed_file = Path(__file__).resolve().parents[1] / "data" / "hisense_mkt_defects_seed.json"
    defects = json.loads(seed_file.read_text(encoding="utf-8"))
    result = await defect_index.rebuild(defects, replace_existing=False)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
