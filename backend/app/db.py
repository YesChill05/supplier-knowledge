import os
from pathlib import Path
from dotenv import load_dotenv
from sqlalchemy import create_engine, text

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
STORE = ROOT / "storage"
engine = create_engine(os.getenv("DATABASE_URL","postgresql+psycopg://localhost/supplier_knowledge"), pool_pre_ping=True)

def rows(sql, **params):
    with engine.begin() as conn:
        result = conn.execute(text(sql),params)
        return [dict(r) for r in result.mappings()] if result.returns_rows else []
