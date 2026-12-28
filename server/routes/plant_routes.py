
from flask import Blueprint, jsonify, request
from flask_jwt_extended import get_jwt_identity, jwt_required

from server.services.plant_service import PlantService

plant_bp = Blueprint("plants", __name__)
plant_service = PlantService()


def _get_json_body():
    payload = request.get_json(silent=True)

    if not isinstance(payload, dict):
        from server.utils.exceptions import ValidationError
        raise ValidationError("Request body must be a valid JSON object.")

    return payload


@plant_bp.route("/plants", methods=["POST"])
@jwt_required()
def create_plant():
    result = plant_service.create_plant(
        get_jwt_identity(),
        _get_json_body(),
    )
    return jsonify({"success": True, "data": result}), 201


@plant_bp.route("/plants", methods=["GET"])
@jwt_required()
def list_plants():
    try:
        page = int(request.args.get("page", 1))
        per_page = int(request.args.get("per_page", 20))
    except (TypeError, ValueError):
        from server.utils.exceptions import ValidationError
        raise ValidationError("'page' and 'per_page' must be integers.")

    result = plant_service.list_plants(
        get_jwt_identity(),
        page=page,
        per_page=per_page,
    )
    return jsonify({"success": True, "data": result}), 200


@plant_bp.route("/plants/<string:public_id>", methods=["GET"])
@jwt_required()
def get_plant(public_id):
    result = plant_service.get_plant(get_jwt_identity(), public_id)
    return jsonify({"success": True, "data": result}), 200


@plant_bp.route("/plants/<string:public_id>", methods=["PATCH"])
@jwt_required()
def update_plant(public_id):
    result = plant_service.update_plant(
        get_jwt_identity(),
        public_id,
        _get_json_body(),
    )
    return jsonify({"success": True, "data": result}), 200


@plant_bp.route("/plants/<string:public_id>", methods=["DELETE"])
@jwt_required()
def delete_plant(public_id):
    result = plant_service.delete_plant(get_jwt_identity(), public_id)
    return jsonify({"success": True, "data": result}), 200
