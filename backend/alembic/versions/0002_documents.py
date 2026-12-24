from alembic import op
import sqlalchemy as sa

revision = "0002"
down_revision = "0001"

def col(name, type_, null=False, *args):
    return sa.Column(name, type_, *args, nullable=null)

def upgrade():
    op.create_table("documents",
        sa.Column("id", sa.Integer, primary_key=True),
        col("user_id", sa.Integer, False, sa.ForeignKey("users.id", ondelete="CASCADE")),
        col("name", sa.String(255)), col("file_type", sa.String(4)),
        col("file_size", sa.Integer), col("sha256", sa.String(64)),
        col("storage_path", sa.String(500)), col("status", sa.String(10)),
        col("error_message", sa.String(255), True), col("page_count", sa.Integer, True),
        col("uploaded_at", sa.DateTime(timezone=True)),
        col("last_accessed_at", sa.DateTime(timezone=True), True),
        sa.UniqueConstraint("user_id", "sha256"))
    op.create_index("ix_documents_user_id", "documents", ["user_id"])
    op.create_table("document_sections",
        sa.Column("id", sa.Integer, primary_key=True),
        col("document_id", sa.Integer, False, sa.ForeignKey("documents.id", ondelete="CASCADE")),
        col("page_number", sa.Integer, True), col("title", sa.String(255), True),
        col("text", sa.Text))
    op.create_index("ix_document_sections_document_id", "document_sections", ["document_id"])

def downgrade():
    op.drop_table("document_sections")
    op.drop_table("documents")
