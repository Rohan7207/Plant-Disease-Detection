
from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required, get_jwt_identity
from uuid import UUID

from server.extensions import db
from server.models.user import User
from server.services.dashboard_service import DashboardService


dashboard_bp = Blueprint("dashboard", __name__)

dashboard_service = DashboardService()



def _get_authenticated_user():
    """Resolve the currently authenticated user."""

    identity = get_jwt_identity()

    try:
        public_id = UUID(str(identity)).bytes
    except (ValueError, TypeError, AttributeError):
        return None

    user = db.session.scalar(
        db.select(User).where(
            User.public_id == public_id
        )
    )

    return user


@dashboard_bp.route("/dashboard", methods=["GET"])
@jwt_required()
def get_dashboard():
    user = _get_authenticated_user()
    
    if user is None:
            return jsonify({
                "success": False,
                "message": "User not found."
            }), 404
    
    allowed_params = {"period"}
    unexpected_params = set(request.args.keys()) - allowed_params

    if unexpected_params:
        return jsonify({
            "success": False,
            "message": "Unsupported query parameter(s).",
            "errors": {
                "query_params": sorted(unexpected_params)
            }
        }), 400


    period = request.args.get("period", "30d").strip().lower()

    if period not in DashboardService.ALLOWED_PERIODS:
        return jsonify({
            "success": False,
            "message": "Invalid period. Allowed values: 7d, 30d, all."
        }), 400

    result = dashboard_service.get_dashboard(
        user_id=user.id,
        period=period
    )

    return jsonify({
        "success": True,
        "data": result
    }), 200
