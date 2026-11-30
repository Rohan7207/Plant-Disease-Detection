
from datetime import date
import uuid

from sqlalchemy import select, func

from server.extensions import db
from server.models.user import User
from server.models.plant import Plant
from server.models.crop_batch import CropBatch
from server.models.treatment import Treatment
from server.utils.exceptions import ValidationError, NotFoundError


class TreatmentService:

    ALLOWED_FIELDS = {
        "plant_id",
        "batch_id",
        "treatment_name",
        "treatment_date",
        "status",
        "description",
        "notes",
    }

    ALLOWED_STATUSES = {
        "planned",
        "in_progress",
        "completed",
        "cancelled",
    }

    def _get_user_id(self, identity):
        try:
            public_id = uuid.UUID(identity).bytes
        except (ValueError, TypeError, AttributeError):
            raise NotFoundError("User not found.")

        user = db.session.scalar(
            select(User).where(User.public_id == public_id)
        )

        if not user:
            raise NotFoundError("User not found.")

        return user.id

    def _parse_public_id(self, value, field):
        if not isinstance(value, str) or not value.strip():
            raise ValidationError(f"'{field}' must be a valid UUID.")

        try:
            return uuid.UUID(value).bytes
        except (ValueError, TypeError, AttributeError):
            raise ValidationError(f"'{field}' must be a valid UUID.")

    def _get_plant(self, public_id, user_id):
        plant_uuid = self._parse_public_id(public_id, "plant_id")

        plant = db.session.scalar(
            select(Plant).where(
                Plant.public_id == plant_uuid,
                Plant.user_id == user_id,
                Plant.deleted_at.is_(None),
            )
        )

        if not plant:
            raise NotFoundError("Plant not found.")

        return plant

    def _get_batch(self, public_id, user_id):
        batch_uuid = self._parse_public_id(public_id, "batch_id")

        batch = db.session.scalar(
            select(CropBatch).where(
                CropBatch.public_id == batch_uuid,
                CropBatch.user_id == user_id,
                CropBatch.deleted_at.is_(None),
            )
        )

        if not batch:
            raise NotFoundError("Crop batch not found.")

        return batch

    def _get_treatment(self, public_id, user_id):
        try:
            treatment_uuid = uuid.UUID(public_id).bytes
        except (ValueError, TypeError, AttributeError):
            raise NotFoundError("Treatment not found.")

        treatment = db.session.scalar(
            select(Treatment).where(
                Treatment.public_id == treatment_uuid,
                Treatment.user_id == user_id,
            )
        )

        if not treatment:
            raise NotFoundError("Treatment not found.")

        return treatment

    def _parse_date(self, value):
        if not isinstance(value, str) or not value.strip():
            raise ValidationError(
                "'treatment_date' must use YYYY-MM-DD format."
            )

        try:
            return date.fromisoformat(value.strip())
        except ValueError:
            raise ValidationError(
                "'treatment_date' must use YYYY-MM-DD format."
            )

    def _validate_data(self, data, creating=False):
        if not isinstance(data, dict):
            raise ValidationError("Request body must be a JSON object.")

        unsupported = set(data.keys()) - self.ALLOWED_FIELDS

        if unsupported:
            fields = ", ".join(sorted(unsupported))
            raise ValidationError(f"Unsupported field(s): {fields}.")

        if creating:
            required_fields = (
                "treatment_name",
                "treatment_date",
            )

            for field in required_fields:
                if not data.get(field):
                    raise ValidationError(f"'{field}' is required.")

        elif not data:
            raise ValidationError("Provide at least one field to update.")

        cleaned = {}

        if "treatment_name" in data:
            value = data["treatment_name"]

            if not isinstance(value, str) or not value.strip():
                raise ValidationError(
                    "'treatment_name' must be a non-empty string."
                )

            value = value.strip()

            if len(value) > 150:
                raise ValidationError(
                    "'treatment_name' cannot exceed 150 characters."
                )

            cleaned["treatment_name"] = value

        if "treatment_date" in data:
            cleaned["treatment_date"] = self._parse_date(
                data["treatment_date"]
            )

        if "status" in data:
            status = data["status"]

            if (
                not isinstance(status, str)
                or status not in self.ALLOWED_STATUSES
            ):
                raise ValidationError(
                    "Invalid status. Allowed values: "
                    "planned, in_progress, completed, cancelled."
                )

            cleaned["status"] = status

        for field in ("description", "notes"):
            if field not in data:
                continue

            value = data[field]

            if value is not None and not isinstance(value, str):
                raise ValidationError(
                    f"'{field}' must be a string or null."
                )

            cleaned[field] = value.strip() if value is not None else None

        return cleaned

    def _serialize(self, treatment):
        plant_public_id = None
        batch_public_id = None

        if treatment.plant_id is not None:
            plant = db.session.get(Plant, treatment.plant_id)

            if plant:
                plant_public_id = str(
                    uuid.UUID(bytes=plant.public_id)
                )

        if treatment.batch_id is not None:
            batch = db.session.get(CropBatch, treatment.batch_id)

            if batch:
                batch_public_id = str(
                    uuid.UUID(bytes=batch.public_id)
                )

        return {
            "id": str(uuid.UUID(bytes=treatment.public_id)),
            "plant_id": plant_public_id,
            "batch_id": batch_public_id,
            "treatment_name": treatment.treatment_name,
            "treatment_date": treatment.treatment_date.isoformat(),
            "status": treatment.status,
            "description": treatment.description,
            "notes": treatment.notes,
            "created_at": treatment.created_at.isoformat(),
            "updated_at": treatment.updated_at.isoformat(),
        }

    def create_treatment(self, identity, data):
        user_id = self._get_user_id(identity)
        cleaned = self._validate_data(data, creating=True)

        plant_value = data.get("plant_id")
        batch_value = data.get("batch_id")

        if bool(plant_value) == bool(batch_value):
            raise ValidationError(
                "Provide exactly one of 'plant_id' or 'batch_id'."
            )

        plant_id = None
        batch_id = None

        if plant_value:
            plant = self._get_plant(plant_value, user_id)
            plant_id = plant.id
        else:
            batch = self._get_batch(batch_value, user_id)
            batch_id = batch.id

        treatment = Treatment(
            user_id=user_id,
            plant_id=plant_id,
            batch_id=batch_id,
            **cleaned,
        )

        db.session.add(treatment)
        db.session.commit()
        db.session.refresh(treatment)

        return self._serialize(treatment)

    def get_treatments(
        self,
        identity,
        page=1,
        per_page=20,
        plant_id=None,
        batch_id=None,
        status=None,
    ):
        user_id = self._get_user_id(identity)

        try:
            page = int(page)
            per_page = int(per_page)
        except (ValueError, TypeError):
            raise ValidationError("'page' and 'per_page' must be integers.")

        if page < 1:
            raise ValidationError("'page' must be at least 1.")

        if per_page < 1 or per_page > 100:
            raise ValidationError("'per_page' must be between 1 and 100.")

        if plant_id and batch_id:
            raise ValidationError(
                "Filter by either 'plant_id' or 'batch_id', not both."
            )

        if status and status not in self.ALLOWED_STATUSES:
            raise ValidationError("Invalid treatment status.")

        query = select(Treatment).where(
            Treatment.user_id == user_id
        )

        if plant_id:
            plant = self._get_plant(plant_id, user_id)
            query = query.where(Treatment.plant_id == plant.id)

        if batch_id:
            batch = self._get_batch(batch_id, user_id)
            query = query.where(Treatment.batch_id == batch.id)

        if status:
            query = query.where(Treatment.status == status)

        total = db.session.scalar(
            select(func.count()).select_from(query.subquery())
        )

        treatments = db.session.scalars(
            query.order_by(
                Treatment.treatment_date.desc(),
                Treatment.created_at.desc(),
            )
            .offset((page - 1) * per_page)
            .limit(per_page)
        ).all()

        return {
            "items": [
                self._serialize(item)
                for item in treatments
            ],
            "pagination": {
                "page": page,
                "per_page": per_page,
                "total": total,
                "pages": (total + per_page - 1) // per_page,
            },
        }

    def get_treatment(self, identity, public_id):
        user_id = self._get_user_id(identity)
        treatment = self._get_treatment(public_id, user_id)

        return self._serialize(treatment)

    def update_treatment(self, identity, public_id, data):
        user_id = self._get_user_id(identity)
        treatment = self._get_treatment(public_id, user_id)

        cleaned = self._validate_data(data)

        if "plant_id" in data or "batch_id" in data:
            plant_value = data.get("plant_id")
            batch_value = data.get("batch_id")

            if bool(plant_value) == bool(batch_value):
                raise ValidationError(
                    "Provide exactly one of 'plant_id' or 'batch_id'."
                )

            if plant_value:
                plant = self._get_plant(plant_value, user_id)
                treatment.plant_id = plant.id
                treatment.batch_id = None
            else:
                batch = self._get_batch(batch_value, user_id)
                treatment.batch_id = batch.id
                treatment.plant_id = None

        for field, value in cleaned.items():
            setattr(treatment, field, value)

        db.session.commit()
        db.session.refresh(treatment)

        return self._serialize(treatment)

    def delete_treatment(self, identity, public_id):
        user_id = self._get_user_id(identity)
        treatment = self._get_treatment(public_id, user_id)

        treatment_id = str(uuid.UUID(bytes=treatment.public_id))

        db.session.delete(treatment)
        db.session.commit()

        return {
            "id": treatment_id,
            "deleted": True,
        }
