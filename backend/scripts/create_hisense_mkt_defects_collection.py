"""Create the hisense_mkt_defects Collection on an existing Milvus server.

Run from the backend directory after configuring .env:
    python scripts/create_hisense_mkt_defects_collection.py

This script does not install, start, or recreate the Milvus server.
"""
from app.services.vector_search import defect_index


def main() -> None:
    before = defect_index.health()
    if before["collection_exists"]:
        print(f"Collection already exists: {before['collection']} ({before.get('row_count')} rows)")
        print("No schema/data changes were made.")
        return

    defect_index.ensure_collection()
    after = defect_index.health()
    print(f"Created collection: {after['collection']}")
    print(f"Milvus URI: {after['uri']}")
    print(f"Vector dimension: {__import__('app.config.settings', fromlist=['settings']).settings.embedding_dimensions}")
    print("Vector index: AUTOINDEX / COSINE")


if __name__ == "__main__":
    main()
