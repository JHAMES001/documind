from alembic import op
import sqlalchemy as sa

revision = "0005"
down_revision = "0004"

def owner(name, table):
    return sa.Column(name, sa.Integer, sa.ForeignKey(f"{table}.id", ondelete="CASCADE"), nullable=False, index=True)

def stamp(name):
    return sa.Column(name, sa.DateTime(timezone=True), nullable=False)

def upgrade():
    op.create_table("conversations",
        sa.Column("id", sa.Integer, primary_key=True), owner("user_id", "users"),
        sa.Column("title", sa.String(100), nullable=False),
        sa.Column("document_ids", sa.JSON, nullable=False),
        stamp("created_at"), stamp("updated_at"))
    op.create_table("messages",
        sa.Column("id", sa.Integer, primary_key=True), owner("conversation_id", "conversations"),
        sa.Column("role", sa.String(10), nullable=False),
        sa.Column("content", sa.Text, nullable=False),
        sa.Column("sources", sa.JSON, nullable=False), stamp("created_at"))

def downgrade():
    op.drop_table("messages")
    op.drop_table("conversations")
