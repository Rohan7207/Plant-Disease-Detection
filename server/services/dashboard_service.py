
import uuid
from datetime import datetime, timedelta

from flask import current_app
from sqlalchemy import select, func, and_, or_

from server.extensions import db
from server.models.prediction import Prediction
from server.models.plant import Plant
from server.models.crop_batch import CropBatch
from server.models.crop import Crop
from server.models.disease import Disease
from server.models.image_asset import ImageAsset
from server.utils.exceptions import ValidationError


class DashboardService:

    ALLOWED_PERIODS = {"7d", "30d", "all"}

    def get_dashboard(self, user_id, period="30d"):
        if period not in self.ALLOWED_PERIODS:
            raise ValidationError(
                "period must be one of: 7d, 30d, all."
            )

        start_date = self._get_start_date(period)

        return {
            "period": period,
            "summary": self._get_summary(user_id, start_date),
            "scan_trends": self._get_scan_trends(
                user_id, period, start_date
            ),
            "health_distribution": self._get_health_distribution(
                user_id, start_date
            ),
            "crop_statistics": self._get_crop_statistics(
                user_id, start_date
            ),
            "disease_statistics": self._get_disease_statistics(
                user_id, start_date
            ),
            "recent_predictions": self._get_recent_predictions(
                user_id
            ),
        }

    @staticmethod
    def _get_start_date(period):
        if period == "all":
            return None

        today = datetime.now().date()

        days = 6 if period == "7d" else 29

        return datetime.combine(
            today - timedelta(days=days),
            datetime.min.time()
        )

    @staticmethod
    def _base_conditions(user_id, start_date=None):
        conditions = [
            Prediction.user_id == user_id
        ]

        if start_date is not None:
            conditions.append(
                Prediction.created_at >= start_date
            )

        return conditions

    def _get_summary(self, user_id, start_date):
        conditions = self._base_conditions(
            user_id, start_date
        )

        healthy_count = self._count_health(
            user_id, start_date, True
        )

        diseased_count = self._count_health(
            user_id, start_date, False
        )

        total_scans = db.session.scalar(
            select(func.count(Prediction.id)).where(
                *conditions
            )
        ) or 0

        active_plants = db.session.scalar(
            select(func.count(Plant.id)).where(
                Plant.user_id == user_id,
                Plant.deleted_at.is_(None)
            )
        ) or 0

        active_batches = db.session.scalar(
            select(func.count(CropBatch.id)).where(
                CropBatch.user_id == user_id,
                CropBatch.deleted_at.is_(None)
            )
        ) or 0

        return {
            "total_scans": total_scans,
            "healthy_scans": healthy_count,
            "diseased_scans": diseased_count,
            "active_plants": active_plants,
            "active_batches": active_batches,
            "unclassified_scans": (
                total_scans - healthy_count - diseased_count
            ),
        }

    @staticmethod
    def _health_expression():
        return func.lower(
            func.json_unquote(
                func.json_extract(
                    Prediction.result_data,
                    "$.is_healthy"
                )
            )
        )

    
    def _count_health(self, user_id, start_date, healthy):
        conditions = self._base_conditions(
            user_id, start_date
        )

        expected_value = "true" if healthy else "false"

        return db.session.scalar(
            select(func.count(Prediction.id))
            .outerjoin(
                Disease,
                Prediction.disease_id == Disease.id
            )
            .where(
                *conditions,
                or_(
                    Disease.is_healthy == healthy,
                    and_(
                        Prediction.disease_id.is_(None),
                        self._health_expression() == expected_value
                    )
                )
            )
        ) or 0


    def _get_health_distribution(self, user_id, start_date):
        return {
            "healthy": self._count_health(
                user_id, start_date, True
            ),
            "diseased": self._count_health(
                user_id, start_date, False
            ),
        }

    def _get_scan_trends(self, user_id, period, start_date):
        conditions = self._base_conditions(
            user_id, start_date
        )

        if period == "all":
            bucket = func.date_format(
                Prediction.created_at,
                "%Y-%m"
            )
        else:
            bucket = func.date(
                Prediction.created_at
            )

        rows = db.session.execute(
            select(
                bucket.label("period"),
                func.count(Prediction.id).label("total")
            )
            .where(*conditions)
            .group_by(bucket)
            .order_by(bucket)
        ).all()

        return [
            {
                "date": (
                    row.period.isoformat()
                    if hasattr(row.period, "isoformat")
                    else str(row.period)
                ),
                "total_scans": row.total,
            }
            for row in rows
        ]

    def _get_crop_statistics(self, user_id, start_date):
        conditions = self._base_conditions(
            user_id, start_date
        )

        rows = db.session.execute(
            select(
                Crop.code,
                Crop.display_name,
                func.count(Prediction.id).label("total")
            )
            .join(
                Crop,
                Crop.id == Prediction.crop_id
            )
            .where(*conditions)
            .group_by(
                Crop.id,
                Crop.code,
                Crop.display_name
            )
            .order_by(func.count(Prediction.id).desc())
        ).all()

        return [
            {
                "crop_code": row.code,
                "crop_name": row.display_name,
                "total_scans": row.total,
            }
            for row in rows
        ]

    def _get_disease_statistics(self, user_id, start_date):
        conditions = self._base_conditions(
            user_id, start_date
        )

        rows = db.session.execute(
            select(
                Disease.code,
                Disease.display_name,
                Crop.display_name.label("crop_name"),
                func.count(Prediction.id).label("total")
            )
            .join(
                Disease,
                Disease.id == Prediction.disease_id
            )
            .join(
                Crop,
                Crop.id == Prediction.crop_id
            )
            .where(*conditions)
            .group_by(
                Disease.id,
                Disease.code,
                Disease.display_name,
                Crop.display_name
            )
            .order_by(
                func.count(Prediction.id).desc()
            )
            .limit(10)
        ).all()

        return [
            {
                "disease_code": row.code,
                "disease_name": row.display_name,
                "crop_name": row.crop_name,
                "total_scans": row.total,
            }
            for row in rows
        ]

    def _get_recent_predictions(self, user_id):
        rows = db.session.execute(
            select(
                Prediction,
                Crop,
                Disease,
                ImageAsset,
                Plant,
                CropBatch
            )
            .join(
                Crop,
                Crop.id == Prediction.crop_id
            )
            .outerjoin(
                Disease,
                Disease.id == Prediction.disease_id
            )
            .join(
                ImageAsset,
                ImageAsset.id == Prediction.image_asset_id
            )
            .outerjoin(
                Plant,
                and_(
                    Plant.id == Prediction.plant_id,
                    Plant.user_id == Prediction.user_id
                )
            )
            .outerjoin(
                CropBatch,
                and_(
                    CropBatch.id == Prediction.batch_id,
                    CropBatch.user_id == Prediction.user_id
                )
            )
            .where(
                Prediction.user_id == user_id
            )
            .order_by(
                Prediction.created_at.desc(),
                Prediction.id.desc()
            )
            .limit(5)
        ).all()

        return [
            self._serialize_recent_prediction(
                prediction,
                crop,
                disease,
                image_asset,
                plant,
                batch
            )
            for (
                prediction,
                crop,
                disease,
                image_asset,
                plant,
                batch
            ) in rows
        ]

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

    def _serialize_recent_prediction(
        self,
        prediction,
        crop,
        disease,
        image_asset,
        plant,
        batch
    ):
        result_data = prediction.result_data or {}

        if disease:
            disease_data = {
                "code": disease.code,
                "display_name": disease.display_name,
                "is_healthy": disease.is_healthy,
            }
        elif result_data.get("is_healthy"):
            disease_data = {
                "code": result_data.get("disease"),
                "display_name": "Healthy",
                "is_healthy": True,
            }
        else:
            disease_data = None

        return {
            "prediction_id": str(
                uuid.UUID(bytes=prediction.public_id)
            ),
            "created_at": prediction.created_at.isoformat(),
            "crop": {
                "code": crop.code,
                "display_name": crop.display_name,
            },
            "disease": disease_data,
            "confidence": round(
                float(prediction.confidence_score) * 100,
                2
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
