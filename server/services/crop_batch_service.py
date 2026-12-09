from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
import uuid

from flask import current_app
from sqlalchemy import select

from server.extensions import db
from server.models.user import User
from server.models.crop import Crop
from server.models.crop_batch import CropBatch
from server.utils.exceptions import ValidationError, NotFoundError


class CropBatchService:

    ALLOWED_FIELDS = {
        "name",
        "crop_code",
        "variety",
        "planted_on",
        "cultivated_area",
        "area_unit",
        "plant_count",
        "location",
        "notes",
    }

    OPTIONAL_STRING_FIELDS = {
        "variety",
        "area_unit",
        "location",
        "notes",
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

    def _parse_date(self, value):
        if value is None or value == "":
            return None

        if not isinstance(value, str):
            raise ValidationError("'planted_on' must use YYYY-MM-DD format.")

        try:
            return date.fromisoformat(value)
        except ValueError:
            raise ValidationError("'planted_on' must use YYYY-MM-DD format.")

    def _parse_area(self, value):
        if value is None or value == "":
            return None

        if isinstance(value, bool):
            raise ValidationError("'cultivated_area' must be a positive number.")

        try:
            area = Decimal(str(value))
        except (InvalidOperation, ValueError, TypeError):
            raise ValidationError("'cultivated_area' must be a positive number.")

        if not area.is_finite() or area <= 0:
            raise ValidationError("'cultivated_area' must be a positive number.")

        return area

    def _parse_plant_count(self, value):
        if value is None or value == "":
            return None

        if isinstance(value, bool):
            raise ValidationError("'plant_count' must be a positive integer.")

        try:
            count = int(value)
        except (ValueError, TypeError):
            raise ValidationError("'plant_count' must be a positive integer.")

        if str(value).strip() != str(count) or count <= 0:
            raise ValidationError("'plant_count' must be a positive integer.")

        return count

    def _validate_fields(self, data, creating=False):
        if not isinstance(data, dict):
            raise ValidationError("Request body must be a JSON object.")

        unsupported = set(data.keys()) - self.ALLOWED_FIELDS
        if unsupported:
            fields = ", ".join(sorted(unsupported))
            raise ValidationError(f"Unsupported field(s): {fields}.")

        if creating and not data.get("name"):
            raise ValidationError("'name' is required.")

        if creating and not data.get("crop_code"):
            raise ValidationError("'crop_code' is required.")

        if not creating and not data:
            raise ValidationError("Provide at least one field to update.")

        cleaned = {}

        for field in ("name", "variety", "area_unit", "location", "notes"):
            if field not in data:
                continue

            value = data[field]

            if value is None and field != "name":
                cleaned[field] = None
                continue

            if not isinstance(value, str):
                raise ValidationError(f"'{field}' must be a string.")

            value = value.strip()

            if field == "name" and not value:
                raise ValidationError("'name' cannot be empty.")

            if field in self.OPTIONAL_STRING_FIELDS and value == "":
                cleaned[field] = None
            else:
                cleaned[field] = value

        if "crop_code" in data:
            if not isinstance(data["crop_code"], str) or not data["crop_code"].strip():
                raise ValidationError("'crop_code' must be a non-empty string.")
            cleaned["crop_code"] = data["crop_code"].strip().lower()

        if "planted_on" in data:
            cleaned["planted_on"] = self._parse_date(data["planted_on"])

        if "cultivated_area" in data:
            cleaned["cultivated_area"] = self._parse_area(data["cultivated_area"])

        if "plant_count" in data:
            cleaned["plant_count"] = self._parse_plant_count(data["plant_count"])

        return cleaned

    def _get_crop(self, crop_code):
        crop = db.session.scalar(
            select(Crop).where(
                Crop.code == crop_code,
                Crop.is_active.is_(True),
            )
        )

        if not crop:
            raise NotFoundError("Crop not found or inactive.")

        return crop

    def _get_batch(self, public_id, user_id):
        try:
            batch_uuid = uuid.UUID(public_id).bytes
        except (ValueError, TypeError, AttributeError):
            raise NotFoundError("Crop batch not found.")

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

    def _serialize(self, batch):
        crop = db.session.get(Crop, batch.crop_id)

        return {
            "id": str(uuid.UUID(bytes=batch.public_id)),
            "name": batch.name,
            "crop": {
                "code": crop.code,
                "display_name": crop.display_name,
            } if crop else None,
            "variety": batch.variety,
            "planted_on": (
                batch.planted_on.isoformat() if batch.planted_on else None
            ),
            "cultivated_area": (
                str(batch.cultivated_area)
                if batch.cultivated_area is not None else None
            ),
            "area_unit": batch.area_unit,
            "plant_count": batch.plant_count,
            "location": batch.location,
            "notes": batch.notes,
            "created_at": batch.created_at.isoformat() if batch.created_at else None,
            "updated_at": batch.updated_at.isoformat() if batch.updated_at else None,
    }

    def create_batch(self, identity, data):
        user_id = self._get_user_id(identity)
        cleaned = self._validate_fields(data, creating=True)

        crop = self._get_crop(cleaned.pop("crop_code"))

        batch = CropBatch(
            user_id=user_id,
            crop_id=crop.id,
            **cleaned,
        )

        db.session.add(batch)
        db.session.commit()

        return self._serialize(batch)

    def get_batches(self, identity, page=1, per_page=20):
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

        query = (
            select(CropBatch)
            .where(
                CropBatch.user_id == user_id,
                CropBatch.deleted_at.is_(None),
            )
            .order_by(CropBatch.created_at.desc())
        )

        total = db.session.scalar(
            select(db.func.count()).select_from(query.subquery())
        )

        batches = db.session.scalars(
            query.offset((page - 1) * per_page).limit(per_page)
        ).all()

        return {
            "items": [self._serialize(batch) for batch in batches],
            "pagination": {
                "page": page,
                "per_page": per_page,
                "total": total,
                "pages": (total + per_page - 1) // per_page,
            },
        }

    def get_batch(self, identity, public_id):
        user_id = self._get_user_id(identity)
        batch = self._get_batch(public_id, user_id)
        return self._serialize(batch)

    def update_batch(self, identity, public_id, data):
        user_id = self._get_user_id(identity)
        batch = self._get_batch(public_id, user_id)
        cleaned = self._validate_fields(data)

        if "crop_code" in cleaned:
            crop = self._get_crop(cleaned.pop("crop_code"))
            batch.crop_id = crop.id

        for field, value in cleaned.items():
            setattr(batch, field, value)

        batch.updated_at = datetime.now(timezone.utc).replace(tzinfo=None)

        db.session.commit()
        return self._serialize(batch)

    def delete_batch(self, identity, public_id):
        user_id = self._get_user_id(identity)
        batch = self._get_batch(public_id, user_id)

        batch.deleted_at = datetime.now(timezone.utc).replace(tzinfo=None)
        batch.updated_at = batch.deleted_at

        db.session.commit()

        return {
            "id": str(uuid.UUID(bytes=batch.public_id)),
            "deleted": True,
        }