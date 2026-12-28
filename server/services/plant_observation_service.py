from datetime import datetime, timezone
import uuid

from sqlalchemy import select, func

from server.extensions import db
from server.models.user import User
from server.models.plant import Plant
from server.models.crop_batch import CropBatch
from server.models.plant_observation import PlantObservation
from server.utils.exceptions import ValidationError, NotFoundError


class PlantObservationService:

    ALLOWED_FIELDS = {
        "plant_id",
        "batch_id",
        "observation_type",
        "description",
        "observed_at",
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

    def _parse_observed_at(self, value):
        if not isinstance(value, str) or not value.strip():
            raise ValidationError(
                "'observed_at' must be a valid ISO 8601 datetime."
            )

        try:
            parsed = datetime.fromisoformat(
                value.strip().replace("Z", "+00:00")
            )
        except ValueError:
            raise ValidationError(
                "'observed_at' must be a valid ISO 8601 datetime."
            )

        # Store timestamps as UTC-naive values because the model uses
        # MySQL DATETIME, which does not store timezone information.
        if parsed.tzinfo is not None:
            parsed = parsed.astimezone(timezone.utc).replace(tzinfo=None)

        return parsed

    def _validate_data(self, data, creating=False):
        if not isinstance(data, dict):
            raise ValidationError("Request body must be a JSON object.")

        unsupported = set(data.keys()) - self.ALLOWED_FIELDS

        if unsupported:
            fields = ", ".join(sorted(unsupported))
            raise ValidationError(f"Unsupported field(s): {fields}.")

        if creating:
            if not data.get("observation_type"):
                raise ValidationError("'observation_type' is required.")

            if not data.get("description"):
                raise ValidationError("'description' is required.")

            if not data.get("plant_id") and not data.get("batch_id"):
                raise ValidationError(
                    "Provide either 'plant_id' or 'batch_id'."
                )

        elif not data:
            raise ValidationError("Provide at least one field to update.")

        cleaned = {}

        for field in ("observation_type", "description"):
            if field not in data:
                continue

            value = data[field]

            if not isinstance(value, str) or not value.strip():
                raise ValidationError(f"'{field}' must be a non-empty string.")

            value = value.strip()

            if field == "observation_type" and len(value) > 50:
                raise ValidationError(
                    "'observation_type' cannot exceed 50 characters."
                )

            cleaned[field] = value

        if "observed_at" in data:
            cleaned["observed_at"] = self._parse_observed_at(
                data["observed_at"]
            )

        return cleaned

    def _get_observation(self, public_id, user_id):
        try:
            observation_uuid = uuid.UUID(public_id).bytes
        except (ValueError, TypeError, AttributeError):
            raise NotFoundError("Observation not found.")

        observation = db.session.scalar(
            select(PlantObservation).where(
                PlantObservation.public_id == observation_uuid,
                PlantObservation.user_id == user_id,
            )
        )

        if not observation:
            raise NotFoundError("Observation not found.")

        return observation

    def _serialize(self, observation):
        plant_public_id = None
        batch_public_id = None

        if observation.plant_id is not None:
            plant = db.session.get(Plant, observation.plant_id)
            if plant:
                plant_public_id = str(uuid.UUID(bytes=plant.public_id))

        if observation.batch_id is not None:
            batch = db.session.get(CropBatch, observation.batch_id)
            if batch:
                batch_public_id = str(uuid.UUID(bytes=batch.public_id))

        return {
            "id": str(uuid.UUID(bytes=observation.public_id)),
            "plant_id": plant_public_id,
            "batch_id": batch_public_id,
            "observation_type": observation.observation_type,
            "description": observation.description,
            "observed_at": observation.observed_at.isoformat(),
            "created_at": observation.created_at.isoformat(),
        }

    def create_observation(self, identity, data):
        user_id = self._get_user_id(identity)
        cleaned = self._validate_data(data, creating=True)

        has_plant = bool(data.get("plant_id"))
        has_batch = bool(data.get("batch_id"))

        if has_plant == has_batch:
            raise ValidationError(
                "Provide exactly one of 'plant_id' or 'batch_id'."
            )

        plant_id = None
        batch_id = None

        if has_plant:
            plant = self._get_plant(data["plant_id"], user_id)
            plant_id = plant.id

        if has_batch:
            batch = self._get_batch(data["batch_id"], user_id)
            batch_id = batch.id

        observation = PlantObservation(
            user_id=user_id,
            plant_id=plant_id,
            batch_id=batch_id,
            **cleaned,
        )

        db.session.add(observation)
        db.session.commit()
        db.session.refresh(observation)

        return self._serialize(observation)

    def get_observations(
        self, identity, page=1, per_page=20,
        plant_id=None, batch_id=None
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

        query = select(PlantObservation).where(
            PlantObservation.user_id == user_id
        )

        if plant_id:
            plant = self._get_plant(plant_id, user_id)
            query = query.where(
                PlantObservation.plant_id == plant.id
            )

        if batch_id:
            batch = self._get_batch(batch_id, user_id)
            query = query.where(
                PlantObservation.batch_id == batch.id
            )

        total_query = select(func.count()).select_from(
            query.subquery()
        )
        total = db.session.scalar(total_query)

        observations = db.session.scalars(
            query.order_by(
                PlantObservation.observed_at.desc(),
                PlantObservation.created_at.desc(),
            )
            .offset((page - 1) * per_page)
            .limit(per_page)
        ).all()

        return {
            "items": [
                self._serialize(observation)
                for observation in observations
            ],
            "pagination": {
                "page": page,
                "per_page": per_page,
                "total": total,
                "pages": (total + per_page - 1) // per_page,
            },
        }

    def get_observation(self, identity, public_id):
        user_id = self._get_user_id(identity)
        observation = self._get_observation(public_id, user_id)

        return self._serialize(observation)

    def update_observation(self, identity, public_id, data):
        user_id = self._get_user_id(identity)
        observation = self._get_observation(public_id, user_id)

        cleaned = self._validate_data(data)

        has_plant = "plant_id" in data
        has_batch = "batch_id" in data

        if has_plant or has_batch:
            if bool(data.get("plant_id")) == bool(data.get("batch_id")):
                raise ValidationError(
                    "Provide exactly one of 'plant_id' or 'batch_id'."
                )

            if has_plant:
                plant = self._get_plant(data["plant_id"], user_id)
                observation.plant_id = plant.id
                observation.batch_id = None

            else:
                batch = self._get_batch(data["batch_id"], user_id)
                observation.batch_id = batch.id
                observation.plant_id = None

        for field, value in cleaned.items():
            setattr(observation, field, value)

        db.session.commit()
        db.session.refresh(observation)

        return self._serialize(observation)

    def delete_observation(self, identity, public_id):
        user_id = self._get_user_id(identity)
        observation = self._get_observation(public_id, user_id)

        observation_id = str(uuid.UUID(bytes=observation.public_id))

        db.session.delete(observation)
        db.session.commit()

        return {
            "id": observation_id,
            "deleted": True,
        }