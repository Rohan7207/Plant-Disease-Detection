from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required, get_jwt_identity

from server.services.plant_observation_service import PlantObservationService


observation_bp = Blueprint("observations", __name__)
observation_service = PlantObservationService()


@observation_bp.route("/observations", methods=["POST"])
@jwt_required()
def create_observation():
    result = observation_service.create_observation(
        identity=get_jwt_identity(),
        data=request.get_json(silent=True),
    )

    return jsonify({"success": True, "data": result}), 201


@observation_bp.route("/observations", methods=["GET"])
@jwt_required()
def get_observations():
    result = observation_service.get_observations(
        identity=get_jwt_identity(),
        page=request.args.get("page", 1),
        per_page=request.args.get("per_page", 20),
        plant_id=request.args.get("plant_id"),
        batch_id=request.args.get("batch_id"),
    )

    return jsonify({"success": True, "data": result}), 200


@observation_bp.route("/observations/<string:public_id>", methods=["GET"])
@jwt_required()
def get_observation(public_id):
    result = observation_service.get_observation(
        identity=get_jwt_identity(),
        public_id=public_id,
    )

    return jsonify({"success": True, "data": result}), 200


@observation_bp.route(
    "/observations/<string:public_id>",
    methods=["PATCH"],
)
@jwt_required()
def update_observation(public_id):
    result = observation_service.update_observation(
        identity=get_jwt_identity(),
        public_id=public_id,
        data=request.get_json(silent=True),
    )

    return jsonify({"success": True, "data": result}), 200


@observation_bp.route(
    "/observations/<string:public_id>",
    methods=["DELETE"],
)
@jwt_required()
def delete_observation(public_id):
    result = observation_service.delete_observation(
        identity=get_jwt_identity(),
        public_id=public_id,
    )

    return jsonify({"success": True, "data": result}), 200