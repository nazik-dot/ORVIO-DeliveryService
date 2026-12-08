"""update session model

Revision ID: 98c32acc5a19
Revises: 238e540b696c
Create Date: 2026-12-05 12:16:24.904916

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '98c32acc5a19'
down_revision: Union[str, Sequence[str], None] = '238e540b696c'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None



def upgrade() -> None:
    op.alter_column(
        'o_sessions',
        'id',
        existing_type=sa.INTEGER(),
        type_=sa.String(length=32),
        existing_nullable=False,
        postgresql_using='id::varchar'
    )


def downgrade() -> None:
    op.alter_column(
        'o_sessions',
        'id',
        existing_type=sa.String(length=32),
        type_=sa.INTEGER(),
        existing_nullable=False,
        postgresql_using='id::integer'
    )