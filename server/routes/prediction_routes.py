
import uuid

from flask import Blueprint, current_app, jsonify, request
from flask_jwt_extended import jwt_required, get_jwt_identity
from sqlalchemy import select

from server.extensions import db
from server.models.user import User
from server.services.prediction_service import PredictionService
from server.utils.exceptions import ValidationError, NotFoundError


prediction_bp = Blueprint("prediction", __name__)

prediction_service = PredictionService()


@prediction_bp.route("/model/capabilities", methods=["GET"])
def get_model_capabilities():
    """Report capabilities from the active checkpoint, never from a frontend constant."""
    predictor = prediction_service.predictor
    request_limit = (
        current_app.config.get("MAX_CONTENT_LENGTH")
        or 10 * 1024 * 1024
    )

    multipart_overhead = current_app.config.get(
        "MULTIPART_OVERHEAD_BYTES",
        64 * 1024,
    )

    configured_image_limit = current_app.config.get(
        "MAX_IMAGE_SIZE_BYTES"
    )

    if configured_image_limit is None:
        configured_image_limit = request_limit

    max_image_size = max(
        0,
        min(
            configured_image_limit,
            request_limit - multipart_overhead,
        ),
    ) 
       
    multipart_overhead = current_app.config.get("MULTIPART_OVERHEAD_BYTES", 64 * 1024)
    
    max_image_size = max(
        0,
        min(
            current_app.config.get("MAX_IMAGE_SIZE_BYTES", request_limit),
            request_limit - multipart_overhead,
        ),
    )
    supported_classes = []
    supported_crops = set()

    for class_name in predictor.classes:
        if not isinstance(class_name, str) or "__" not in class_name:
            raise RuntimeError("The active model has an invalid class mapping.")
        crop, disease = class_name.split("__", 1)
        if not crop or not disease:
            raise RuntimeError("The active model has an invalid class mapping.")
        supported_crops.add(crop)
        supported_classes.append({
            "crop": crop,
            "disease": disease,
            "class_name": class_name,
        })

    return jsonify({
        "success": True,
        "data": {
            "model_variant": predictor.model_variant,
            "model_version": predictor.model_version,
            "class_count": len(supported_classes),
            "max_upload_size_bytes": max_image_size,
            "supported_crops": sorted(supported_crops),
            "supported_classes": supported_classes,
        },
    }), 200


def _get_authenticated_user():
    """Resolve the currently authenticated user."""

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

    return user


def _get_positive_integer(value, field_name, default):
    """Parse and validate a positive integer query parameter."""

    if value is None:
        return default

    try:
        parsed_value = int(value)

    except (ValueError, TypeError):
        raise ValidationError(
            f"{field_name} must be a positive integer."
        )

    if parsed_value <= 0:
        raise ValidationError(
            f"{field_name} must be a positive integer."
        )

    return parsed_value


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
        "batch_id",
        "idempotency_key",
        "crop_code",
    }

    unsupported_fields = set(data.keys()) - allowed_fields

    if unsupported_fields:
        raise ValidationError(
            "The request contains unsupported fields.",
            error_code="UNSUPPORTED_FIELDS",
        )

    if "image_asset_id" not in data:
        raise ValidationError(
            "image_asset_id is required.",
            error_code="INVALID_IMAGE_ASSET_ID",
        )
        
    crop_code = data.get("crop_code")

    if crop_code is not None:
        if not isinstance(crop_code, str) or not crop_code.strip():
            raise ValidationError(
                "crop_code must be a non-empty string.",
                error_code="INVALID_CROP_CODE",
            )

        crop_code = crop_code.strip().lower()

    image_asset_id = data["image_asset_id"]

    if (
        isinstance(image_asset_id, bool)
        or not isinstance(image_asset_id, int)
        or image_asset_id <= 0
    ):
        raise ValidationError(
            "image_asset_id must be a positive integer.",
            error_code="INVALID_IMAGE_ASSET_ID",
        )

    idempotency_key = data.get("idempotency_key")

    if not idempotency_key:
        raise ValidationError(
            "idempotency_key is required.",
            error_code="INVALID_IDEMPOTENCY_KEY",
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
        image_asset_id=image_asset_id,
        plant_public_id=data.get("plant_id"),
        batch_public_id=data.get("batch_id"),
        idempotency_key=idempotency_key,
        crop_code=crop_code,
    )

    return jsonify({
        "success": True,
        "data": result
    }), 201


@prediction_bp.route("/predictions", methods=["GET"])
@jwt_required()
def get_prediction_history():

    allowed_params = {
        "page",
        "per_page",
        "crop_code",
        "disease_code",
        "plant_id",
        "batch_id"
    }

    unsupported_params = set(request.args.keys()) - allowed_params

    if unsupported_params:
        raise ValidationError(
            f"Unsupported query parameters: "
            f"{', '.join(sorted(unsupported_params))}"
        )

    user = _get_authenticated_user()

    page = _get_positive_integer(
        request.args.get("page"),
        "page",
        1
    )

    per_page = _get_positive_integer(
        request.args.get("per_page"),
        "per_page",
        10
    )

    result = prediction_service.get_prediction_history(
        user_id=user.id,
        page=page,
        per_page=per_page,
        crop_code=request.args.get("crop_code"),
        disease_code=request.args.get("disease_code"),
        plant_public_id=request.args.get("plant_id"),
        batch_public_id=request.args.get("batch_id")
    )

    return jsonify({
        "success": True,
        "data": result
    }), 200


@prediction_bp.route(
    "/predictions/<prediction_id>",
    methods=["GET"]
)
@jwt_required()
def get_prediction_details(prediction_id):

    user = _get_authenticated_user()

    result = prediction_service.get_prediction_details(
        user_id=user.id,
        prediction_public_id=prediction_id
    )

    return jsonify({
        "success": True,
        "data": result
    }), 200
