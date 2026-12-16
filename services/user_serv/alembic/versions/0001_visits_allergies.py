"""visits, performed_services, patient_allergies

Зависит от таблиц других сервисов: users (auth_serv), patients / appointments / services (recp_serv).
Их миграции должны быть применены раньше (docker-compose ждёт healthcheck recp_serv).

Revision ID: 0001
Revises:
Create Date: 2026-12-17
"""
import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "visits",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("appointment_id", sa.BigInteger(), sa.ForeignKey("appointments.id", ondelete="RESTRICT"),
                  nullable=False, unique=True),
        sa.Column("patient_id", sa.BigInteger(), sa.ForeignKey("patients.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("doctor_user_id", sa.BigInteger(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("service_id", sa.BigInteger(), sa.ForeignKey("services.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("service_name", sa.String(150), nullable=False),
        sa.Column("start_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True)),
        sa.Column("finished_at", sa.DateTime(timezone=True)),
        sa.Column("complaints", sa.Text()),
        sa.Column("diagnosis", sa.Text()),
        sa.Column("summary", sa.Text()),
        sa.Column("recommendations", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_visits_patient_start", "visits", ["patient_id", "start_at"])
    op.create_index("ix_visits_doctor_user_id", "visits", ["doctor_user_id"])
    op.create_index("ix_visits_start_at", "visits", ["start_at"])

    op.create_table(
        "performed_services",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("visit_id", sa.BigInteger(), sa.ForeignKey("visits.id", ondelete="CASCADE"), nullable=False),
        sa.Column("service_id", sa.BigInteger(), sa.ForeignKey("services.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("service_name", sa.String(150), nullable=False),
        sa.Column("tooth_number", sa.SmallInteger()),
        sa.Column("quantity", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("price", sa.Numeric(10, 2), nullable=False),
        sa.CheckConstraint("quantity >= 1", name="ck_performed_services_quantity"),
        sa.CheckConstraint("price >= 0", name="ck_performed_services_price"),
    )
    op.create_index("ix_performed_services_visit_id", "performed_services", ["visit_id"])

    op.create_table(
        "patient_allergies",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("patient_id", sa.BigInteger(), sa.ForeignKey("patients.id", ondelete="CASCADE"), nullable=False),
        sa.Column("allergen", sa.String(150), nullable=False),
        sa.Column("reaction", sa.String(255)),
        sa.Column("severity", sa.String(20), nullable=False, server_default="MODERATE"),
        sa.Column("notes", sa.Text()),
        sa.Column("created_by", sa.BigInteger(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("patient_id", "allergen", name="uq_patient_allergies_patient_allergen"),
        sa.CheckConstraint("severity IN ('MILD','MODERATE','SEVERE')", name="ck_patient_allergies_severity"),
    )
    op.create_index("ix_patient_allergies_patient_id", "patient_allergies", ["patient_id"])


def downgrade() -> None:
    op.drop_table("patient_allergies")
    op.drop_table("performed_services")
    op.drop_table("visits")
