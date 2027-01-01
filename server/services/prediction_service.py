
import logging
import math
import tempfile
import uuid

from pathlib import Path

import requests

from flask import current_app, g, has_request_context
from sqlalchemy import select, func, and_
from sqlalchemy.exc import IntegrityError


from server.extensions import db
from server.models.image_asset import ImageAsset
from server.models.prediction import Prediction
from server.models.crop import Crop
from server.models.disease import Disease
from server.models.plant import Plant
from server.models.crop_batch import CropBatch
from server.utils.exceptions import AppError, ValidationError, NotFoundError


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
        if isinstance(image_asset_id, bool) or not isinstance(image_asset_id, int) or image_asset_id <= 0:
            raise ValidationError("image_asset_id must be a positive integer.", error_code="INVALID_IMAGE_ASSET_ID")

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
    
    def _resolve_prediction_crop(
        self,
        plant,
        batch,
        crop_code=None,
    ):
        # A selected plant or batch determines the crop.
        parent_crop_id = (
            plant.crop_id if plant else
            batch.crop_id if batch else
            None
        )

        if parent_crop_id is not None:
            crop = db.session.scalar(
                select(Crop).where(
                    Crop.id == parent_crop_id,
                    Crop.is_active.is_(True)
                )
            )

            if not crop:
                raise ValidationError(
                    "The selected plant or batch has an inactive crop.",
                    error_code="INVALID_CROP",
                )

            # If frontend also sends a crop code, verify it.
            if crop_code is not None:
                if not isinstance(crop_code, str):
                    raise ValidationError("Invalid crop_code.")

                if crop.code != crop_code.strip().lower():
                    raise ValidationError(
                        "Selected crop does not match the plant or batch.",
                        error_code="CROP_MISMATCH",
                    )

            return crop

        if not isinstance(crop_code, str) or not crop_code.strip():
            raise ValidationError(
                "Please select a crop before analyzing the image.",
                error_code="CROP_REQUIRED",
            )

        crop = db.session.scalar(
            select(Crop).where(
                Crop.code == crop_code.strip().lower(),
                Crop.is_active.is_(True)
            )
        )

        if not crop:
            raise ValidationError(
                "The selected crop is not available.",
                error_code="INVALID_CROP",
            )

        return crop

    def _download_image(self, image_asset):
        request_id = getattr(g, "request_id", "unavailable") if has_request_context() else "unavailable"

        endpoint = current_app.config.get(
            "IMAGEKIT_URL_ENDPOINT", ""
        ).rstrip("/")

        if not endpoint:
            logger.error("ImageKit endpoint is not configured stage=image_download request_id=%s", request_id)
            raise AppError(
                "Image retrieval is temporarily unavailable.",
                status_code=503,
                error_code="IMAGE_STORAGE_UNAVAILABLE",
            )

        image_url = (
            f"{endpoint}/{image_asset.storage_key.lstrip('/')}"
        )

        try:
            response = requests.get(image_url, timeout=60)
        except requests.Timeout as error:
            logger.warning("ImageKit download timed out stage=image_download request_id=%s", request_id)
            raise AppError(
                "Image retrieval took too long. Please try again.",
                status_code=503,
                error_code="IMAGE_STORAGE_TIMEOUT",
            ) from error
        except requests.RequestException as error:
            logger.exception("ImageKit download failed stage=image_download request_id=%s", request_id)
            raise AppError(
                "Image retrieval is temporarily unavailable.",
                status_code=503,
                error_code="IMAGE_STORAGE_UNAVAILABLE",
            ) from error

        if not response.ok:
            logger.warning("ImageKit download returned an error stage=image_download status=%s request_id=%s", response.status_code, request_id)
            raise AppError(
                "Image retrieval is temporarily unavailable.",
                status_code=503,
                error_code="IMAGE_STORAGE_UNAVAILABLE",
            )

        if not response.content:
            raise ValidationError(
                "The uploaded image could not be read. Please upload it again.",
                status_code=422,
                error_code="INVALID_STORED_IMAGE",
            )

        return response.content

    @staticmethod
    def _matches_existing_request(
        prediction,
        image_asset,
        plant,
        batch,
        crop
    ):
        return (
            prediction.image_asset_id == image_asset.id
            and prediction.plant_id == (
                plant.id if plant else None
            )
            and prediction.batch_id == (
                batch.id if batch else None
            )
            and prediction.crop_id == crop.id
        )

    def _get_existing_prediction(
        self,
        user_id,
        idempotency_key,
        image_asset,
        plant,
        batch,
        crop,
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
            batch,
            crop
        ):
            raise ValidationError(
                "Idempotency key was already used for a different request.",
                error_code="IDEMPOTENCY_CONFLICT",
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
        idempotency_key=None,
        crop_code=None
    ):
        request_id = getattr(g, "request_id", "unavailable") if has_request_context() else "unavailable"
        if plant_public_id and batch_public_id:
            raise ValidationError(
                "A prediction can belong to a plant or a crop batch, not both.",
                error_code="INVALID_PREDICTION_ASSOCIATION",
            )

        # 1. Normalize and validate idempotency key.
        if idempotency_key is not None:
            try:
                idempotency_key = str(
                    uuid.UUID(str(idempotency_key))
                )
            except (ValueError, TypeError, AttributeError):
                raise ValidationError(
                    "Invalid idempotency_key.",
                    error_code="INVALID_IDEMPOTENCY_KEY",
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
        
        selected_crop = self._resolve_prediction_crop(
            plant,
            batch,
            crop_code,
        )

        # 4. Return previously saved result for a retry.
        if idempotency_key:
            existing_result = self._get_existing_prediction(
                user_id,
                idempotency_key,
                image_asset,
                plant,
                batch,
                selected_crop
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
            try:
                predictor = self.predictor
                result = predictor.predict(
                    temp_path,
                    crop_code=selected_crop.code,
                )
            except Exception as error:
                logger.exception("Model inference failed stage=model_inference request_id=%s user_id=%s", request_id, user_id)
                raise AppError(
                    "We couldn't analyze this image right now. Please try again.",
                    status_code=503,
                    error_code="PREDICTION_FAILED",
                ) from error

            if not isinstance(result, dict) or result.get("success") is not True:
                raise ValidationError(
                    "Please select a clearer leaf image with sufficient lighting.",
                    status_code=422,
                    error_code="IMAGE_QUALITY_REJECTED",
                )

            confidence = result.get("confidence")
            top_predictions = result.get("top_predictions")
            if (
                not isinstance(result.get("crop"), str)
                or not result["crop"].strip()
                or not isinstance(result.get("disease"), str)
                or not result["disease"].strip()
                or isinstance(confidence, bool)
                or not isinstance(confidence, (int, float))
                or not math.isfinite(confidence)
                or not 0 <= confidence <= 100
                or not isinstance(top_predictions, list)
                or not top_predictions
                or any(
                    not isinstance(item, dict)
                    or not isinstance(item.get("crop"), str)
                    or not isinstance(item.get("disease"), str)
                    or not isinstance(item.get("class"), str)
                    or isinstance(item.get("confidence"), bool)
                    or not isinstance(item.get("confidence"), (int, float))
                    or not math.isfinite(item["confidence"])
                    or not 0 <= item["confidence"] <= 100
                    for item in top_predictions
                )
                or not isinstance(result.get("quality"), dict)
                or result["quality"].get("valid") is not True
                or not isinstance(predictor.model_version, str)
                or not predictor.model_version
            ):
                logger.error("Model returned malformed result stage=model_inference request_id=%s", request_id)
                raise AppError(
                    "We couldn't analyze this image right now. Please try again.",
                    status_code=503,
                    error_code="PREDICTION_FAILED",
                )
                
            crop_probabilities = result.get("crop_probabilities")

            if (
                not isinstance(crop_probabilities, dict)
                or set(crop_probabilities.keys()) != set(predictor.crop_to_indices.keys())
                or any(
                    isinstance(score, bool)
                    or not isinstance(score, (int, float))
                    or not math.isfinite(score)
                    or not 0 <= score <= 100
                    for score in crop_probabilities.values()
                )
            ):
                logger.error(
                    "Invalid crop probabilities stage=model_inference request_id=%s",
                    request_id,
                )
                raise AppError(
                    "We couldn't analyze this image right now. Please try again.",
                    status_code=503,
                    error_code="PREDICTION_FAILED",
                )
                            
            # Ensure the model returned the crop selected by the user.
            if result["crop"] != selected_crop.code:
                logger.error(
                    "Model returned a different crop than requested "
                    "stage=model_inference request_id=%s user_id=%s "
                    "requested_crop=%s returned_crop=%s",
                    request_id,
                    user_id,
                    selected_crop.code,
                    result["crop"],
                )
                raise AppError(
                    "The prediction did not match the selected crop. Please try again.",
                    status_code=503,
                    error_code="PREDICTION_CROP_MISMATCH",
                )

            model_version = predictor.model_version

        finally:
            if temp_path and temp_path.exists():
                try:
                    temp_path.unlink()
                except OSError:
                    logger.exception("Temporary prediction image cleanup failed stage=temp_cleanup request_id=%s", request_id)

        # 7. Find crop in database.
        crop = selected_crop

        # 8. Find predicted disease in database.
        disease = db.session.scalar(
            select(Disease).where(
                Disease.crop_id == crop.id,
                Disease.code == result["disease"],
                Disease.is_active.is_(True)
            )
        )

        if not disease:
            logger.error("Active model disease missing from catalogue stage=catalog_lookup request_id=%s crop=%s disease=%s", request_id, result["crop"], result["disease"])
            raise AppError(
                "The active model returned an unsupported result. Please try again later.",
                status_code=503,
                error_code="MODEL_CATALOG_MISMATCH",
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
                "crop_probabilities": result["crop_probabilities"],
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
                    batch,
                    selected_crop,
                )

                if existing_result is not None:
                    return existing_result

            raise

        except Exception:
            db.session.rollback()
            logger.exception("Prediction persistence failed stage=prediction_persistence request_id=%s user_id=%s", request_id, user_id)
            raise AppError(
                "We couldn't analyze this image right now. Please try again.",
                status_code=503,
                error_code="PREDICTION_PERSISTENCE_FAILED",
            )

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
            "crop_probabilities": result_data.get(
                "crop_probabilities", {}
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
