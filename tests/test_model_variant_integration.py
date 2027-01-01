import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

import pytest
import torch
from flask import Flask

from server.ai import predict as predict_module
from server.ai.predict import CHECKPOINT_PATHS, PlantDiseasePredictor
from server.services import prediction_service as prediction_service_module
from server.services.prediction_service import PredictionService


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEMO_CLASSES_PATH = PROJECT_ROOT / "datasets" / "metadata" / "curated_23_classes.json"


def _variant_app(variant=None):
    app = Flask(__name__)
    if variant is not None:
        app.config["PLANT_DISEASE_MODEL_VARIANT"] = variant
    return app


def _checkpoint_classes(variant):
    checkpoint = torch.load(
        CHECKPOINT_PATHS[variant],
        map_location="cpu",
        weights_only=True,
    )
    return checkpoint["classes"]


def test_default_selection_loads_phase2_checkpoint_and_class_order():
    with _variant_app().app_context():
        predictor = PlantDiseasePredictor()

    expected_classes = _checkpoint_classes("phase2")
    assert predictor.model_variant == "phase2"
    assert len(predictor.classes) == 130
    assert predictor.classes == expected_classes
    assert predictor.model_version == "mobilenetv2_phase2_epoch3"


def test_explicit_demo_selection_loads_23_class_checkpoint_and_order():
    with _variant_app("curated_23").app_context():
        predictor = PlantDiseasePredictor()

    expected_classes = _checkpoint_classes("curated_23")
    allowlist = json.loads(DEMO_CLASSES_PATH.read_text(encoding="utf-8"))["classes"]
    assert predictor.model_variant == "curated_23"
    assert len(predictor.classes) == 23
    assert predictor.classes == expected_classes == allowlist
    assert predictor.model_version == "mobilenetv2_curated_23_v1"


def test_unknown_model_variant_is_rejected():
    with _variant_app("curated_230").app_context():
        with pytest.raises(ValueError, match="Unknown plant disease model variant"):
            PlantDiseasePredictor()


def test_missing_selected_checkpoint_fails_without_fallback(tmp_path, monkeypatch):
    missing_checkpoint = tmp_path / "missing-demo-checkpoint.pth"
    monkeypatch.setitem(CHECKPOINT_PATHS, "phase2", missing_checkpoint)

    with _variant_app("phase2").app_context():
        with pytest.raises(FileNotFoundError) as exc_info:
            PlantDiseasePredictor()

    assert "phase2" in str(exc_info.value)
    assert str(missing_checkpoint) in str(exc_info.value)


def test_prediction_service_persists_and_returns_loaded_model_version(monkeypatch):
    crop = SimpleNamespace(id=11, code="chilli", is_active=True)
    disease = SimpleNamespace(id=22, is_healthy=True, is_active=True)

    class FakeSession:
        def __init__(self):
            self.scalar_calls = 0
            self.added_prediction = None
            self.committed = False

        def scalar(self, _statement):
            self.scalar_calls += 1
            return crop if self.scalar_calls == 1 else disease

        def add(self, prediction):
            self.added_prediction = prediction

        def flush(self):
            pass

        def refresh(self, prediction):
            prediction.public_id = uuid.uuid4().bytes
            prediction.created_at = datetime.now(timezone.utc)

        def commit(self):
            self.committed = True

        def rollback(self):
            pass

    fake_session = FakeSession()
    monkeypatch.setattr(
        prediction_service_module,
        "db",
        SimpleNamespace(session=fake_session),
    )

    model_version = "mobilenetv2_curated_23_v1"
    fake_predictor = SimpleNamespace(
        model_version=model_version,
        crop_to_indices={"chilli": [0]},
        predict=lambda _image_path,  crop_code=None: {
            "success": True,
            "crop": "chilli",
            "disease": "healthy_leaf",
            "confidence": 97.5,
            "top_predictions": [{
                "crop": "chilli",
                "disease": "healthy_leaf",
                "class": "chilli__healthy_leaf",
                "confidence": 97.5,
            }],
            "quality": {"valid": True},
            "crop_probabilities": {
                "chilli": 100.0,
            },
        },
    )
    service = PredictionService()
    service._predictor = fake_predictor
    monkeypatch.setattr(
        service,
        "_get_image",
        lambda *_args: SimpleNamespace(id=9, original_filename="leaf.jpg"),
    )
    monkeypatch.setattr(service, "_get_parent", lambda *_args: None)
    monkeypatch.setattr(service, "_download_image", lambda _image: b"image-bytes")

    response = service.predict_uploaded_image(
        user_id=7,
        image_asset_id=9,
        crop_code="chilli",
    )   

    assert fake_session.added_prediction.model_version == model_version
    assert response["model_version"] == model_version
    assert fake_session.added_prediction.result_data == response
    assert fake_session.committed
    assert set(response) == {
        "prediction_id",
        "image_asset_id",
        "plant_id",
        "batch_id",
        "crop",
        "disease",
        "is_healthy",
        "confidence",
        "model_version",
        "top_predictions",
        "crop_probabilities",
        "quality",
        "created_at",
    }


def test_predictor_is_still_loaded_lazily_and_cached(monkeypatch):
    sentinel = object()
    constructor_calls = []

    def fake_predictor_constructor():
        constructor_calls.append(True)
        return sentinel

    monkeypatch.setattr(
        predict_module,
        "PlantDiseasePredictor",
        fake_predictor_constructor,
    )
    service = PredictionService()

    assert service._predictor is None
    assert service.predictor is sentinel
    assert service.predictor is sentinel
    assert len(constructor_calls) == 1


def test_idempotency_returns_cached_response_before_loading_predictor(monkeypatch):
    service = PredictionService()
    
    crop = SimpleNamespace(
        id=11,
        code="chilli",
        is_active=True,
    )

    monkeypatch.setattr(
        prediction_service_module,
        "db",
        SimpleNamespace(
            session=SimpleNamespace(
                scalar=lambda _statement: crop
            )
        ),
    )
    
    cached_response = {"success": True, "model_version": "previous-version"}
   
    monkeypatch.setattr(service, "_get_image", lambda *_args: object())
    monkeypatch.setattr(service, "_get_parent", lambda *_args: None)
    monkeypatch.setattr(
        service,
        "_get_existing_prediction",
        lambda *_args: cached_response,
    )
    monkeypatch.setattr(
        service,
        "_download_image",
        lambda *_args: pytest.fail("Cached idempotent response should short-circuit"),
    )

    result = service.predict_uploaded_image(
        user_id=7,
        image_asset_id=9,
        crop_code="chilli",
        idempotency_key=str(uuid.uuid4()),
    )

    assert result is cached_response
    assert service._predictor is None
