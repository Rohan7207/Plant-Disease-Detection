
import logging
import tempfile
import uuid

from pathlib import Path

import requests

from flask import current_app
from sqlalchemy import select, func, and_
from sqlalchemy.exc import IntegrityError


from server.extensions import db
from server.models.image_asset import ImageAsset
from server.models.prediction import Prediction
from server.models.crop import Crop
from server.models.disease import Disease
from server.models.plant import Plant
from server.models.crop_batch import CropBatch
from server.utils.exceptions import ValidationError, NotFoundError


logger = logging.getLogger(__name__)


class PredictionService:

    def __init__(self):
        self._predictor = None

    @property
    def predictor(self):
        if self._predictor is None:
            from server.ai.predict import PlantDiseasePredictor

            self._predictor = PlantDiseasePredictor()

        return self._predictor

    @staticmethod
    def _parse_public_id(value, field_name):

        if value is None:
            return None

        try:
            return uuid.UUID(str(value)).bytes

        except (ValueError, TypeError, AttributeError):
            raise ValidationError(
                f"Invalid {field_name}."
            )

    def _get_image(self, image_asset_id, user_id):

        try:
            image_asset_id = int(image_asset_id)

        except (ValueError, TypeError):
            raise ValidationError("Invalid image_asset_id.")

        if image_asset_id <= 0:
            raise ValidationError("Invalid image_asset_id.")

        image = db.session.scalar(
            select(ImageAsset).where(
                ImageAsset.id == image_asset_id,
                ImageAsset.user_id == user_id
            )
        )

        if not image:
            raise NotFoundError("Image not found.")

        if image.storage_provider != "imagekit":
            raise ValidationError(
                "Unsupported image storage provider."
            )

        return image

    def _get_parent(self, public_id, user_id, parent_type):

        if public_id is None:
            return None

        public_id_bytes = self._parse_public_id(
            public_id,
            f"{parent_type}_id"
        )

        if parent_type == "plant":

            parent = db.session.scalar(
                select(Plant).where(
                    Plant.public_id == public_id_bytes,
                    Plant.user_id == user_id,
                    Plant.deleted_at.is_(None)
                )
            )

        else:

            parent = db.session.scalar(
                select(CropBatch).where(
                    CropBatch.public_id == public_id_bytes,
                    CropBatch.user_id == user_id,
                    CropBatch.deleted_at.is_(None)
                )
            )

        if not parent:
            raise NotFoundError(
                f"{parent_type.capitalize()} not found."
            )

        return parent

    def _download_image(self, image_asset):

        endpoint = current_app.config.get(
            "IMAGEKIT_URL_ENDPOINT", ""
        ).rstrip("/")

        if not endpoint:
            raise RuntimeError(
                "IMAGEKIT_URL_ENDPOINT is not configured."
            )

        image_url = (
            f"{endpoint}/{image_asset.storage_key.lstrip('/')}"
        )

        response = requests.get(
            image_url,
            timeout=60
        )

        if not response.ok:
            raise RuntimeError(
                "Unable to retrieve the uploaded image from ImageKit."
            )

        return response.content

    @staticmethod
    def _matches_existing_request(
        prediction,
        image_asset,
        plant,
        batch
    ):
        return (
            prediction.image_asset_id == image_asset.id
            and prediction.plant_id == (
                plant.id if plant else None
            )
            and prediction.batch_id == (
                batch.id if batch else None
            )
        )

    def _get_existing_prediction(
        self,
        user_id,
        idempotency_key,
        image_asset,
        plant,
        batch
    ):
        existing = db.session.scalar(
            select(Prediction).where(
                Prediction.user_id == user_id,
                Prediction.idempotency_key == idempotency_key
            )
        )

        if not existing:
            return None

        if not self._matches_existing_request(
            existing,
            image_asset,
            plant,
            batch
        ):
            raise ValidationError(
                "Idempotency key was already used for a different request."
            )

        if existing.result_data is None:
            raise RuntimeError(
                "Stored prediction response is unavailable."
            )

        return existing.result_data


    def predict_uploaded_image(
        self,
        user_id,
        image_asset_id,
        plant_public_id=None,
        batch_public_id=None,
        idempotency_key=None
    ):
        if plant_public_id and batch_public_id:
            raise ValidationError(
                "A prediction can belong to a plant or a crop batch, not both."
            )

        # 1. Normalize and validate idempotency key.
        if idempotency_key is not None:
            try:
                idempotency_key = str(
                    uuid.UUID(str(idempotency_key))
                )
            except (ValueError, TypeError, AttributeError):
                raise ValidationError(
                    "Invalid idempotency_key."
                )

        # 2. Verify image ownership.
        image_asset = self._get_image(
            image_asset_id,
            user_id
        )

        # 3. Verify optional parent ownership.
        plant = self._get_parent(
            plant_public_id,
            user_id,
            "plant"
        )

        batch = self._get_parent(
            batch_public_id,
            user_id,
            "batch"
        )

        # 4. Return previously saved result for a retry.
        if idempotency_key:
            existing_result = self._get_existing_prediction(
                user_id,
                idempotency_key,
                image_asset,
                plant,
                batch
            )

            if existing_result is not None:
                return existing_result

        # 5. Retrieve image from ImageKit.
        image_bytes = self._download_image(image_asset)

        if not image_bytes:
            raise ValidationError(
                "Retrieved image is empty."
            )

        temp_path = None

        try:
            suffix = Path(
                image_asset.original_filename or "image.jpg"
            ).suffix

            with tempfile.NamedTemporaryFile(
                suffix=suffix,
                delete=False
            ) as temp_file:

                temp_file.write(image_bytes)
                temp_path = Path(temp_file.name)

            # 6. Run existing MobileNetV2 inference.
            predictor = self.predictor
            result = predictor.predict(temp_path)

            if not result["success"]:
                raise ValidationError(
                    "Image failed AI prediction quality checks."
                )

            model_version = predictor.model_version

        finally:
            if temp_path and temp_path.exists():
                temp_path.unlink()

        # 7. Find crop in database.
        crop = db.session.scalar(
            select(Crop).where(
                Crop.code == result["crop"],
                Crop.is_active.is_(True)
            )
        )

        if not crop:
            raise RuntimeError(
                f"Crop catalog entry not found: {result['crop']}"
            )

        # 8. Find predicted disease in database.
        disease = db.session.scalar(
            select(Disease).where(
                Disease.crop_id == crop.id,
                Disease.code == result["disease"],
                Disease.is_active.is_(True)
            )
        )

        if not disease:
            raise RuntimeError(
                f"Disease catalog entry not found: {result['disease']}"
            )

        # Healthy predictions have no disease_id in Prediction.
        disease_id = (
            None if disease.is_healthy else disease.id
        )

        # 9. Create prediction record.
        prediction = Prediction(
            user_id=user_id,
            plant_id=plant.id if plant else None,
            batch_id=batch.id if batch else None,
            image_asset_id=image_asset.id,
            crop_id=crop.id,
            disease_id=disease_id,
            confidence_score=round(
                result["confidence"] / 100,
                5
            ),
            model_version=model_version,
            idempotency_key=idempotency_key
        )

        try:
            db.session.add(prediction)

            # Get database-generated values before building response.
            db.session.flush()
            db.session.refresh(prediction)

            # 10. Build complete API response.
            response_data = {
                "prediction_id": str(
                    uuid.UUID(bytes=prediction.public_id)
                ),
                "image_asset_id": image_asset.id,
                "plant_id": plant_public_id,
                "batch_id": batch_public_id,
                "crop": result["crop"],
                "disease": result["disease"],
                "is_healthy": disease.is_healthy,
                "confidence": result["confidence"],
                "model_version": model_version,
                "top_predictions": result["top_predictions"],
                "quality": result["quality"],
                "created_at": prediction.created_at.isoformat()
            }

            # Store original response for future retries.
            prediction.result_data = response_data

            db.session.commit()

            return response_data

        except IntegrityError:
            db.session.rollback()

            # Another simultaneous request may have saved this key.
            if idempotency_key:
                existing_result = self._get_existing_prediction(
                    user_id,
                    idempotency_key,
                    image_asset,
                    plant,
                    batch
                )

                if existing_result is not None:
                    return existing_result

            raise

        except Exception:
            db.session.rollback()
            raise

    @staticmethod
    def _build_image_url(image_asset):
        if image_asset.storage_provider != "imagekit":
            return None

        endpoint = current_app.config.get(
            "IMAGEKIT_URL_ENDPOINT", ""
        ).rstrip("/")

        if not endpoint:
            return None

        return (
            f"{endpoint}/{image_asset.storage_key.lstrip('/')}"
        )

    @staticmethod
    def _serialize_plant(plant):
        if not plant:
            return None

        return {
            "plant_id": str(uuid.UUID(bytes=plant.public_id)),
            "name": plant.name,
            "variety": plant.variety,
            "deleted": plant.deleted_at is not None,
        }

    @staticmethod
    def _serialize_batch(batch):
        if not batch:
            return None

        return {
            "batch_id": str(uuid.UUID(bytes=batch.public_id)),
            "name": batch.name,
            "variety": batch.variety,
            "cultivated_area": (
                float(batch.cultivated_area)
                if batch.cultivated_area is not None
                else None
            ),
            "area_unit": batch.area_unit,
            "plant_count": batch.plant_count,
            "deleted": batch.deleted_at is not None,
        }

    @staticmethod
    def _serialize_crop(crop):
        return {
            "code": crop.code,
            "display_name": crop.display_name,
            "scientific_name": crop.scientific_name,
        }

    @staticmethod
    def _serialize_disease(disease, result_data=None):
        if disease:
            return {
                "code": disease.code,
                "display_name": disease.display_name,
                "scientific_name": disease.scientific_name,
                "is_healthy": disease.is_healthy,
            }

        # Healthy predictions intentionally have no disease_id.
        result_data = result_data or {}

        if result_data.get("is_healthy"):
            return {
                "code": result_data.get("disease"),
                "display_name": "Healthy",
                "scientific_name": None,
                "is_healthy": True,
            }

        return None

    def _serialize_history_item(
        self,
        prediction,
        crop,
        disease,
        image_asset,
        plant,
        batch,
    ):
        result_data = prediction.result_data or {}

        return {
            "prediction_id": str(
                uuid.UUID(bytes=prediction.public_id)
            ),
            "created_at": prediction.created_at.isoformat(),
            "crop": {
                "code": crop.code,
                "display_name": crop.display_name,
            },
            "disease": self._serialize_disease(
                disease,
                result_data,
            ),
            "confidence": round(
                float(prediction.confidence_score) * 100,
                2,
            ),
            "image": {
                "image_asset_id": image_asset.id,
                "url": self._build_image_url(image_asset),
            },
            "plant": (
                {
                    "plant_id": str(
                        uuid.UUID(bytes=plant.public_id)
                    ),
                    "name": plant.name,
                }
                if plant else None
            ),
            "crop_batch": (
                {
                    "batch_id": str(
                        uuid.UUID(bytes=batch.public_id)
                    ),
                    "name": batch.name,
                }
                if batch else None
            ),
        }

    def _serialize_prediction_details(
        self,
        prediction,
        crop,
        disease,
        image_asset,
        plant,
        batch,
    ):
        result_data = prediction.result_data or {}

        return {
            "prediction_id": str(
                uuid.UUID(bytes=prediction.public_id)
            ),
            "created_at": prediction.created_at.isoformat(),
            "crop": self._serialize_crop(crop),
            "disease": self._serialize_disease(
                disease,
                result_data,
            ),
            "confidence": round(
                float(prediction.confidence_score) * 100,
                2,
            ),
            "model_version": prediction.model_version,
            "top_predictions": result_data.get(
                "top_predictions", []
            ),
            "quality": result_data.get("quality", {}),
            "image": {
                "image_asset_id": image_asset.id,
                "url": self._build_image_url(image_asset),
                "original_filename": image_asset.original_filename,
                "mime_type": image_asset.mime_type,
                "file_size_bytes": image_asset.file_size_bytes,
                "sha256_hash": image_asset.sha256_hash,
                "storage_provider": image_asset.storage_provider,
                "storage_key": image_asset.storage_key,
                "created_at": image_asset.created_at.isoformat(),
            },
            "plant": self._serialize_plant(plant),
            "crop_batch": self._serialize_batch(batch),
        }

    def _build_prediction_query(self, user_id):
        return (
            select(
                Prediction,
                Crop,
                Disease,
                ImageAsset,
                Plant,
                CropBatch,
            )
            .join(
                Crop,
                Crop.id == Prediction.crop_id,
            )
            .outerjoin(
                Disease,
                Disease.id == Prediction.disease_id,
            )
            .join(
                ImageAsset,
                ImageAsset.id == Prediction.image_asset_id,
            )
            .outerjoin(
                Plant,
                and_(
                    Plant.id == Prediction.plant_id,
                    Plant.user_id == Prediction.user_id,
                ),
            )
            .outerjoin(
                CropBatch,
                and_(
                    CropBatch.id == Prediction.batch_id,
                    CropBatch.user_id == Prediction.user_id,
                ),
            )
            .where(Prediction.user_id == user_id)
        )

    def get_prediction_history(
        self,
        user_id,
        page=1,
        per_page=10,
        crop_code=None,
        disease_code=None,
        plant_public_id=None,
        batch_public_id=None,
    ):
        # Validate pagination.
        try:
            page = int(page)
            per_page = int(per_page)
        except (ValueError, TypeError):
            raise ValidationError("Invalid pagination values.")

        if page < 1:
            raise ValidationError("page must be at least 1.")

        if per_page < 1 or per_page > 100:
            raise ValidationError(
                "per_page must be between 1 and 100."
            )

        if plant_public_id and batch_public_id:
            raise ValidationError(
                "Filter by plant or crop batch, not both."
            )

        conditions = [
            Prediction.user_id == user_id
        ]

        if crop_code is not None:
            crop_code = str(crop_code).strip()

            if not crop_code:
                raise ValidationError("Invalid crop_code.")

            conditions.append(Crop.code == crop_code)

        if disease_code is not None:
            disease_code = str(disease_code).strip()

            if not disease_code:
                raise ValidationError("Invalid disease_code.")

            conditions.append(Disease.code == disease_code)

        if plant_public_id is not None:
            plant_id_bytes = self._parse_public_id(
                plant_public_id,
                "plant_id",
            )
            conditions.append(
                Plant.public_id == plant_id_bytes
            )

        if batch_public_id is not None:
            batch_id_bytes = self._parse_public_id(
                batch_public_id,
                "batch_id",
            )
            conditions.append(
                CropBatch.public_id == batch_id_bytes
            )

        base_query = self._build_prediction_query(user_id)

        # Total records matching the filters.
        count_query = (
            select(func.count(Prediction.id))
            .select_from(Prediction)
            .join(
                Crop,
                Crop.id == Prediction.crop_id,
            )
            .outerjoin(
                Disease,
                Disease.id == Prediction.disease_id,
            )
            .outerjoin(
                Plant,
                and_(
                    Plant.id == Prediction.plant_id,
                    Plant.user_id == Prediction.user_id,
                ),
            )
            .outerjoin(
                CropBatch,
                and_(
                    CropBatch.id == Prediction.batch_id,
                    CropBatch.user_id == Prediction.user_id,
                ),
            )
            .where(*conditions)
        )

        total = db.session.scalar(count_query) or 0

        # Retrieve the requested page.
        query = (
            base_query
            .where(*conditions)
            .order_by(
                Prediction.created_at.desc(),
                Prediction.id.desc(),
            )
            .offset((page - 1) * per_page)
            .limit(per_page)
        )

        rows = db.session.execute(query).all()

        items = [
            self._serialize_history_item(
                prediction,
                crop,
                disease,
                image_asset,
                plant,
                batch,
            )
            for (
                prediction,
                crop,
                disease,
                image_asset,
                plant,
                batch,
            ) in rows
        ]

        return {
            "items": items,
            "pagination": {
                "page": page,
                "per_page": per_page,
                "total": total,
                "pages": (total + per_page - 1) // per_page,
                "has_next": page * per_page < total,
                "has_previous": page > 1,
            },
        }

    def get_prediction_details(self, user_id, prediction_public_id):
        prediction_id_bytes = self._parse_public_id(
            prediction_public_id,
            "prediction_id",
        )

        query = self._build_prediction_query(user_id).where(
            Prediction.public_id == prediction_id_bytes
        )

        row = db.session.execute(query).one_or_none()

        if not row:
            raise NotFoundError("Prediction not found.")

        (
            prediction,
            crop,
            disease,
            image_asset,
            plant,
            batch,
        ) = row

        return self._serialize_prediction_details(
            prediction,
            crop,
            disease,
            image_asset,
            plant,
            batch,
        )
