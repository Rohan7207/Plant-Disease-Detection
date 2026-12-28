
from flask import Blueprint, jsonify, request

from server.services.disease_service import DiseaseService

disease_bp = Blueprint("disease", __name__)

disease_service = DiseaseService()


@disease_bp.route("/diseases/<string:crop>/<string:disease>", methods=["GET"])
def get_disease_info(crop, disease):
    language = request.args.get("language", "en")

    result = disease_service.get_disease_info(
        crop=crop,
        disease=disease,
        language=language
    )

    return jsonify({
        "success": True,
        "data": result
    }), 200
    
@disease_bp.route("/crops", methods=["GET"])
def get_all_crops():
    result = disease_service.get_all_crops()

    return jsonify({
        "success": True,
        "data": {
            "total": len(result),
            "crops": result
        }
    }), 200


@disease_bp.route("/crops/<string:crop>", methods=["GET"])
def get_crop(crop):
    result = disease_service.get_crop_by_code(crop)

    return jsonify({
        "success": True,
        "data": result
    }), 200


@disease_bp.route(
    "/crops/<string:crop>/diseases",
    methods=["GET"]
)
def get_crop_diseases(crop):
    result = disease_service.get_crop_diseases(crop)

    return jsonify({
        "success": True,
        "data": result
    }), 200