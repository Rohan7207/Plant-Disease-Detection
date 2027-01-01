
import logging
import uuid

from flask import g, jsonify, request
from werkzeug.exceptions import HTTPException, RequestEntityTooLarge

from server.utils.exceptions import AppError

logger = logging.getLogger(__name__)


def register_error_handlers(app):

    @app.before_request
    def assign_request_diagnostics():
        g.request_id = uuid.uuid4().hex
        if request.path.endswith("/images/upload"):
            g.operation_stage = "image_upload"
        elif request.path.endswith("/predict"):
            g.operation_stage = "prediction"
        else:
            g.operation_stage = "request"

    @app.after_request
    def attach_request_id(response):
        request_id = getattr(g, "request_id", None)
        if request_id:
            response.headers["X-Request-ID"] = request_id
        return response

    @app.errorhandler(AppError)
    def handle_app_error(error):
        return jsonify({
            "success": False,
            "error": {
                "code": error.error_code,
                "message": error.message
            }
        }), error.status_code

    @app.errorhandler(HTTPException)
    def handle_http_error(error):
        if isinstance(error, RequestEntityTooLarge):
            code = "IMAGE_TOO_LARGE" if request.path.endswith("/images/upload") else "REQUEST_TOO_LARGE"
            message = "This image is too large. Choose a smaller image." if code == "IMAGE_TOO_LARGE" else "The request is too large."
        else:
            code = error.name.upper().replace(" ", "_")
            message = error.description
        return jsonify({
            "success": False,
            "error": {
                "code": code,
                "message": message
            }
        }), error.code

    @app.errorhandler(Exception)
    def handle_unexpected_error(error):
        logger.exception(
            "Unexpected application error stage=%s request_id=%s method=%s path=%s",
            getattr(g, "operation_stage", "request"),
            getattr(g, "request_id", "unavailable"),
            request.method,
            request.path,
        )

        return jsonify({
            "success": False,
            "error": {
                "code": "INTERNAL_SERVER_ERROR",
                "message": "An unexpected error occurred."
            }
        }), 500
