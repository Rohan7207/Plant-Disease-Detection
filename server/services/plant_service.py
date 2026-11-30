
import logging
import uuid
from datetime import date, datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError

from server.extensions import db
from server.models.crop import Crop
from server.models.plant import Plant
from server.models.user import User
from server.utils.exceptions import (
    NotFoundError,
    UnauthorizedError,
    ValidationError,
)

logger = logging.getLogger(__name__)

CREATE_FIELDS = {
    "name",
    "crop_code",
    "variety",
    "planted_on",
    "location",
    "notes",
}

UPDATE_FIELDS = CREATE_FIELDS


class PlantService:
    """Owner-scoped plant management."""

    @staticmethod
    def _get_user_id(identity):
        try:
            public_id = uuid.UUID(str(identity)).bytes
        except (ValueError, TypeError, AttributeError):
            raise UnauthorizedError("Invalid authentication identity.")

        user = db.session.execute(
            select(User).where(User.public_id == public_id)
        ).scalar_one_or_none()

        if user is None:
            raise UnauthorizedError("Authenticated user was not found.")

        return user.id

    @staticmethod
    def _parse_payload(payload, allowed_fields):
        if not isinstance(payload, dict):
            raise ValidationError("Request body must be a JSON object.")

        unknown_fields = set(payload) - allowed_fields
        if unknown_fields:
            raise ValidationError(
                f"Unsupported field(s): {', '.join(sorted(unknown_fields))}."
            )

        return payload

    @staticmethod
    def _parse_optional_string(payload, field):
        value = payload.get(field)

        if value is None:
            return None

        if not isinstance(value, str):
            raise ValidationError(f"'{field}' must be a string.")

        value = value.strip()
        return value or None

    @staticmethod
    def _parse_planted_on(value):
        if value is None or value == "":
            return None

        if not isinstance(value, str):
            raise ValidationError("'planted_on' must be an ISO date (YYYY-MM-DD).")

        try:
            return date.fromisoformat(value)
        except ValueError:
            raise ValidationError("'planted_on' must use YYYY-MM-DD format.")

    @staticmethod
    def _get_active_crop(crop_code):
        if not isinstance(crop_code, str) or not crop_code.strip():
            raise ValidationError("'crop_code' is required.")

        crop = db.session.execute(
            select(Crop).where(
                Crop.code == crop_code.strip().lower(),
                Crop.is_active.is_(True),
            )
        ).scalar_one_or_none()

        if crop is None:
            raise NotFoundError("Crop not found or inactive.")

        return crop

    @staticmethod
    def _get_plant(user_id, public_id):
        try:
            plant_uuid = uuid.UUID(str(public_id))
        except (ValueError, TypeError, AttributeError):
            raise NotFoundError("Plant not found.")

        result = db.session.execute(
            select(Plant, Crop)
            .join(Crop, Plant.crop_id == Crop.id)
            .where(
                Plant.public_id == plant_uuid.bytes,
                Plant.user_id == user_id,
                Plant.deleted_at.is_(None),
            )
        ).one_or_none()

        if result is None:
            raise NotFoundError("Plant not found.")

        return result

    @staticmethod
    def _serialize(plant, crop):
        return {
            "id": str(uuid.UUID(bytes=plant.public_id)),
            "name": plant.name,
            "crop": {
                "code": crop.code,
                "name": crop.display_name,
            },
            "variety": plant.variety,
            "planted_on": (
                plant.planted_on.isoformat()
                if plant.planted_on
                else None
            ),
            "location": plant.location,
            "notes": plant.notes,
            "created_at": (
                plant.created_at.isoformat()
                if plant.created_at
                else None
            ),
            "updated_at": (
                plant.updated_at.isoformat()
                if plant.updated_at
                else None
            ),
        }

    @staticmethod
    def _commit():
        try:
            db.session.commit()
        except SQLAlchemyError:
            db.session.rollback()
            logger.exception("Database error during plant operation.")
            raise

    def create_plant(self, identity, payload):
        payload = self._parse_payload(payload, CREATE_FIELDS)

        name = self._parse_optional_string(payload, "name")
        if not name:
            raise ValidationError("'name' is required.")

        crop = self._get_active_crop(payload.get("crop_code"))

        plant = Plant(
            public_id=uuid.uuid4().bytes,
            user_id=self._get_user_id(identity),
            crop_id=crop.id,
            name=name,
            variety=self._parse_optional_string(payload, "variety"),
            planted_on=self._parse_planted_on(payload.get("planted_on")),
            location=self._parse_optional_string(payload, "location"),
            notes=self._parse_optional_string(payload, "notes"),
        )

        db.session.add(plant)
        self._commit()

        return self._serialize(plant, crop)

    def list_plants(self, identity, page=1, per_page=20):
        user_id = self._get_user_id(identity)

        if page < 1:
            raise ValidationError("'page' must be at least 1.")

        if per_page < 1 or per_page > 100:
            raise ValidationError("'per_page' must be between 1 and 100.")

        filters = (
            Plant.user_id == user_id,
            Plant.deleted_at.is_(None),
        )

        total = db.session.scalar(
            select(func.count())
            .select_from(Plant)
            .where(*filters)
        )

        results = db.session.execute(
            select(Plant, Crop)
            .join(Crop, Plant.crop_id == Crop.id)
            .where(*filters)
            .order_by(Plant.created_at.desc(), Plant.id.desc())
            .offset((page - 1) * per_page)
            .limit(per_page)
        ).all()

        return {
            "items": [
                self._serialize(plant, crop)
                for plant, crop in results
            ],
            "pagination": {
                "page": page,
                "per_page": per_page,
                "total": total,
                "pages": (total + per_page - 1) // per_page,
            },
        }

    def get_plant(self, identity, public_id):
        user_id = self._get_user_id(identity)
        plant, crop = self._get_plant(user_id, public_id)
        return self._serialize(plant, crop)

    def update_plant(self, identity, public_id, payload):
        payload = self._parse_payload(payload, UPDATE_FIELDS)

        if not payload:
            raise ValidationError("Provide at least one field to update.")

        user_id = self._get_user_id(identity)
        plant, crop = self._get_plant(user_id, public_id)

        if "name" in payload:
            name = self._parse_optional_string(payload, "name")
            if not name:
                raise ValidationError("'name' cannot be empty.")
            plant.name = name

        if "crop_code" in payload:
            crop = self._get_active_crop(payload["crop_code"])
            plant.crop_id = crop.id

        if "variety" in payload:
            plant.variety = self._parse_optional_string(payload, "variety")

        if "planted_on" in payload:
            plant.planted_on = self._parse_planted_on(payload["planted_on"])

        if "location" in payload:
            plant.location = self._parse_optional_string(payload, "location")

        if "notes" in payload:
            plant.notes = self._parse_optional_string(payload, "notes")

        self._commit()

        return self._serialize(plant, crop)

    def delete_plant(self, identity, public_id):
        user_id = self._get_user_id(identity)
        plant, _ = self._get_plant(user_id, public_id)

        plant.deleted_at = datetime.now(timezone.utc).replace(tzinfo=None)
        self._commit()

        return {"id": str(uuid.UUID(bytes=plant.public_id)), "deleted": True}
