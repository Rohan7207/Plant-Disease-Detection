
import logging
import tempfile
import uuid

from pathlib import Path

import requests

from flask import current_app
from sqlalchemy import select

from server.extensions import db
from server.models.image_asset import ImageAsset
from server.models.prediction import Prediction
from server.models.crop import Crop
from server.models.disease import Disease
from server.models.plant import Plant
from server.models.crop_batch import CropBatch
from server.ai.predict import PlantDiseasePredictor
from server.utils.exceptions import ValidationError, NotFoundError


logger = logging.getLogger(__name__)


MODEL_VERSION = "mobilenetv2_phase2_epoch3"


class PredictionService:

    def __init__(self):
        self._predictor = None

    @property
    def predictor(self):
        if self._predictor is None:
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

    def predict_uploaded_image(
        self,
        user_id,
        image_asset_id,
        plant_public_id=None,
        batch_public_id=None
    ):

        if plant_public_id and batch_public_id:
            raise ValidationError(
                "A prediction can belong to a plant or a crop batch, not both."
            )

        # 1. Verify image ownership.
        image_asset = self._get_image(
            image_asset_id,
            user_id
        )

        # 2. Verify optional parent ownership.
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

        # 3. Retrieve image from ImageKit.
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

            # 4. Run existing MobileNetV2 inference.
            result = self.predictor.predict(temp_path)

            if not result["success"]:
                raise ValidationError(
                    "Image failed AI prediction quality checks."
                )

        finally:

            if temp_path and temp_path.exists():
                temp_path.unlink()

        # 5. Find crop in database.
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

        # 6. Find predicted disease in database.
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

        # 7. Save prediction.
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
            model_version=MODEL_VERSION
        )

        try:

            db.session.add(prediction)
            db.session.commit()
            db.session.refresh(prediction)

        except Exception:

            db.session.rollback()
            raise

        # 8. Return prediction details.
        return {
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
            "model_version": MODEL_VERSION,
            "top_predictions": result["top_predictions"],
            "quality": result["quality"],
            "created_at": prediction.created_at.isoformat()
        }
