
from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required, get_jwt_identity

from server.services.treatment_service import TreatmentService


treatment_bp = Blueprint("treatments", __name__)
treatment_service = TreatmentService()


@treatment_bp.route("/treatments", methods=["POST"])
@jwt_required()
def create_treatment():
    result = treatment_service.create_treatment(
        identity=get_jwt_identity(),
        data=request.get_json(silent=True),
    )
    return jsonify({"success": True, "data": result}), 201


@treatment_bp.route("/treatments", methods=["GET"])
@jwt_required()
def get_treatments():
    result = treatment_service.get_treatments(
        identity=get_jwt_identity(),
        page=request.args.get("page", 1),
        per_page=request.args.get("per_page", 20),
        plant_id=request.args.get("plant_id"),
        batch_id=request.args.get("batch_id"),
        status=request.args.get("status"),
    )
    return jsonify({"success": True, "data": result}), 200


@treatment_bp.route("/treatments/<string:public_id>", methods=["GET"])
@jwt_required()
def get_treatment(public_id):
    result = treatment_service.get_treatment(
        identity=get_jwt_identity(),
        public_id=public_id,
    )
    return jsonify({"success": True, "data": result}), 200


@treatment_bp.route("/treatments/<string:public_id>", methods=["PATCH"])
@jwt_required()
def update_treatment(public_id):
    result = treatment_service.update_treatment(
        identity=get_jwt_identity(),
        public_id=public_id,
        data=request.get_json(silent=True),
    )
    return jsonify({"success": True, "data": result}), 200


@treatment_bp.route("/treatments/<string:public_id>", methods=["DELETE"])
@jwt_required()
def delete_treatment(public_id):
    result = treatment_service.delete_treatment(
        identity=get_jwt_identity(),
        public_id=public_id,
    )
    return jsonify({"success": True, "data": result}), 200
