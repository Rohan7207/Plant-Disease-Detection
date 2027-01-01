from types import SimpleNamespace

from flask import Flask

from server.routes import prediction_routes


def test_model_capabilities_reports_active_checkpoint_classes(monkeypatch):
    monkeypatch.setattr(prediction_routes.prediction_service, "_predictor", SimpleNamespace(
        model_variant="curated_23",
        model_version="mobilenetv2_curated_23_v1",
        classes=[
            "rice__blast",
            "chilli__healthy_leaf",
            "rice__healthy_leaf",
        ],
    ))
    app = Flask(__name__)
    app.register_blueprint(prediction_routes.prediction_bp, url_prefix="/api")

    response = app.test_client().get("/api/model/capabilities")

    assert response.status_code == 200
    assert response.get_json() == {
        "success": True,
        "data": {
            "model_variant": "curated_23",
            "model_version": "mobilenetv2_curated_23_v1",
            "class_count": 3,
            "max_upload_size_bytes": 10 * 1024 * 1024 - 64 * 1024,
            "supported_crops": ["chilli", "rice"],
            "supported_classes": [
                {"crop": "rice", "disease": "blast", "class_name": "rice__blast"},
                {
                    "crop": "chilli",
                    "disease": "healthy_leaf",
                    "class_name": "chilli__healthy_leaf",
                },
                {
                    "crop": "rice",
                    "disease": "healthy_leaf",
                    "class_name": "rice__healthy_leaf",
                },
            ],
        },
    }


def test_model_capabilities_is_public_read_only(monkeypatch):
    monkeypatch.setattr(prediction_routes.prediction_service, "_predictor", SimpleNamespace(
        model_variant="phase2",
        model_version="phase2-model-version",
        classes=["apple__apple_scab"],
    ))
    app = Flask(__name__)
    app.register_blueprint(prediction_routes.prediction_bp, url_prefix="/api")

    response = app.test_client().get("/api/model/capabilities")

    assert response.status_code == 200
    assert response.get_json()["data"]["supported_crops"] == ["apple"]

