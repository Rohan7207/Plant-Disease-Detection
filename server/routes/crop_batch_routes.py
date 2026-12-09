from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required, get_jwt_identity

from server.services.crop_batch_service import CropBatchService


crop_batch_bp = Blueprint("crop_batches", __name__)
crop_batch_service = CropBatchService()


@crop_batch_bp.route("/crop-batches", methods=["POST"])
@jwt_required()
def create_crop_batch():
    result = crop_batch_service.create_batch(
        identity=get_jwt_identity(),
        data=request.get_json(silent=True),
    )
    return jsonify({"success": True, "data": result}), 201


@crop_batch_bp.route("/crop-batches", methods=["GET"])
@jwt_required()
def get_crop_batches():
    result = crop_batch_service.get_batches(
        identity=get_jwt_identity(),
        page=request.args.get("page", 1),
        per_page=request.args.get("per_page", 20),
    )
    return jsonify({"success": True, "data": result}), 200


@crop_batch_bp.route("/crop-batches/<string:public_id>", methods=["GET"])
@jwt_required()
def get_crop_batch(public_id):
    result = crop_batch_service.get_batch(
        identity=get_jwt_identity(),
        public_id=public_id,
    )
    return jsonify({"success": True, "data": result}), 200


@crop_batch_bp.route("/crop-batches/<string:public_id>", methods=["PATCH"])
@jwt_required()
def update_crop_batch(public_id):
    result = crop_batch_service.update_batch(
        identity=get_jwt_identity(),
        public_id=public_id,
        data=request.get_json(silent=True),
    )
    return jsonify({"success": True, "data": result}), 200


@crop_batch_bp.route("/crop-batches/<string:public_id>", methods=["DELETE"])
@jwt_required()
def delete_crop_batch(public_id):
    result = crop_batch_service.delete_batch(
        identity=get_jwt_identity(),
        public_id=public_id,
    )
    return jsonify({"success": True, "data": result}), 200