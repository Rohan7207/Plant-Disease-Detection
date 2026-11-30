
import uuid

from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required, get_jwt_identity
from sqlalchemy import select

from server.extensions import db
from server.models.user import User
from server.services.prediction_service import PredictionService
from server.utils.exceptions import ValidationError, NotFoundError


prediction_bp = Blueprint("prediction", __name__)

prediction_service = PredictionService()


@prediction_bp.route("/predict", methods=["POST"])
@jwt_required()
def predict():

    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        raise ValidationError(
            "A valid JSON request body is required."
        )

    allowed_fields = {
        "image_asset_id",
        "plant_id",
        "batch_id"
    }

    unsupported_fields = set(data.keys()) - allowed_fields

    if unsupported_fields:
        raise ValidationError(
            f"Unsupported fields: {', '.join(sorted(unsupported_fields))}"
        )

    if "image_asset_id" not in data:
        raise ValidationError(
            "image_asset_id is required."
        )

    # Resolve authenticated user.
    identity = get_jwt_identity()

    try:
        public_id = uuid.UUID(identity).bytes

    except (ValueError, TypeError, AttributeError):
        raise NotFoundError("User not found.")

    user = db.session.scalar(
        select(User).where(
            User.public_id == public_id
        )
    )

    if not user:
        raise NotFoundError("User not found.")

    # Run prediction and save its database record.
    result = prediction_service.predict_uploaded_image(
        user_id=user.id,
        image_asset_id=data["image_asset_id"],
        plant_public_id=data.get("plant_id"),
        batch_public_id=data.get("batch_id")
    )

    return jsonify({
        "success": True,
        "data": result
    }), 201
