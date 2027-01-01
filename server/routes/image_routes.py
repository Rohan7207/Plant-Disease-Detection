
import uuid

from flask import Blueprint, jsonify, request, current_app, g
from flask_jwt_extended import jwt_required, get_jwt_identity
from sqlalchemy import select

from server.extensions import db
from server.models.user import User
from server.services.image_service import ImageService
from server.utils.exceptions import NotFoundError


image_bp = Blueprint("images", __name__)
image_service = ImageService()


@image_bp.route("/images/upload", methods=["POST"])
@jwt_required()
def upload_image():

    current_app.logger.info(
        "Image upload request received stage=image_upload request_id=%s content_type=%s",
        getattr(g, "request_id", "unavailable"),
        request.mimetype,
    )

    identity = get_jwt_identity()

    try:
        public_id = uuid.UUID(identity).bytes
    except (ValueError, TypeError, AttributeError):
        raise NotFoundError("User not found.")

    user = db.session.scalar(
        select(User).where(User.public_id == public_id)
    )

    if not user:
        raise NotFoundError("User not found.")

    result = image_service.upload_image(
        user_id=user.id,
        uploaded_file=request.files.get("image")
    )

    return jsonify({
        "success": True,
        "data": result
    }), 201
