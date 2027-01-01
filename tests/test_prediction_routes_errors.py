import io
import uuid
from types import SimpleNamespace

from flask import Flask, request
from flask_jwt_extended import create_access_token

from server.extensions import jwt
from server.routes import image_routes, prediction_routes
from server.utils.error_handlers import register_error_handlers


def _jwt_app():
    app = Flask(__name__)
    app.config.update(SECRET_KEY="test-secret-key-with-more-than-32-bytes", JWT_SECRET_KEY="test-jwt-secret-key-with-more-than-32-bytes")
    jwt.init_app(app)
    register_error_handlers(app)
    return app


def test_upload_route_returns_image_asset_envelope_and_request_id(monkeypatch):
    app = _jwt_app()
    app.register_blueprint(image_routes.image_bp, url_prefix="/api")
    identity = str(uuid.uuid4())
    monkeypatch.setattr(image_routes, "db", SimpleNamespace(session=SimpleNamespace(
        scalar=lambda _statement: SimpleNamespace(id=7),
    )))
    monkeypatch.setattr(image_routes.image_service, "upload_image", lambda **_kwargs: {
        "id": 42, "mime_type": "image/jpeg", "file_size_bytes": 12,
    })
    with app.app_context():
        token = create_access_token(identity=identity)

    response = app.test_client().post(
        "/api/images/upload",
        headers={"Authorization": f"Bearer {token}"},
        data={"image": (io.BytesIO(b"image"), "leaf.jpg", "image/jpeg")},
        content_type="multipart/form-data",
    )

    assert response.status_code == 201
    assert response.get_json()["success"] is True
    assert response.get_json()["data"]["id"] == 42
    assert response.headers.get("X-Request-ID")


def test_invalid_prediction_asset_id_returns_stable_validation_error():
    app = _jwt_app()
    app.register_blueprint(prediction_routes.prediction_bp, url_prefix="/api")
    with app.app_context():
        token = create_access_token(identity=str(uuid.uuid4()))

    response = app.test_client().post(
        "/api/predict",
        headers={"Authorization": f"Bearer {token}"},
        json={"image_asset_id": True, "idempotency_key": str(uuid.uuid4())},
    )

    assert response.status_code == 400
    assert response.get_json()["error"]["code"] == "INVALID_IMAGE_ASSET_ID"
    assert response.get_json()["error"]["message"] == "image_asset_id must be a positive integer."


def test_multipart_request_limit_returns_safe_upload_error():
    app = _jwt_app()
    app.config["MAX_CONTENT_LENGTH"] = 32

    @app.post("/api/images/upload")
    def read_upload():
        request.files.get("image")
        return {"success": True}

    response = app.test_client().post(
        "/api/images/upload",
        data={"image": (io.BytesIO(b"x" * 256), "leaf.jpg", "image/jpeg")},
        content_type="multipart/form-data",
    )

    assert response.status_code == 413
    assert response.get_json()["error"]["code"] == "IMAGE_TOO_LARGE"
    assert response.get_json()["error"]["message"] == "This image is too large. Choose a smaller image."
    assert response.headers.get("X-Request-ID")
