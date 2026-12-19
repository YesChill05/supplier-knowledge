from alembic import op

revision = "001"
down_revision = None

def upgrade():
    op.execute("""CREATE TABLE suppliers (
        id text PRIMARY KEY, name text NOT NULL UNIQUE, region text NOT NULL,
        category text NOT NULL, tags text NOT NULL, description text NOT NULL,
        extra jsonb DEFAULT '{}', external_id text, created timestamptz DEFAULT now())""")
    op.execute("""CREATE TABLE documents (
        id text PRIMARY KEY, supplier_id text NOT NULL REFERENCES suppliers(id),
        filename text NOT NULL, status text NOT NULL, error text DEFAULT '',
        created timestamptz DEFAULT now())""")
    op.execute("""CREATE TABLE chunks (
        id text PRIMARY KEY, doc_id text NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        pos int NOT NULL, location text NOT NULL, page int, body text NOT NULL,
        UNIQUE(doc_id,pos))""")
    op.execute("CREATE INDEX docs_supplier ON documents(supplier_id)")

def downgrade():
    for table in ('chunks','documents','suppliers'):
        op.drop_table(table)
