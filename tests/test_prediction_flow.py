import uuid
from datetime import datetime, timezone
from types import SimpleNamespace

import pytest
import requests
from flask import Flask

from server.services import prediction_service as prediction_service_module
from server.services.prediction_service import PredictionService
from server.utils.exceptions import AppError, NotFoundError, ValidationError


PREDICTION_RESULT = {
    "success": True,
    "crop": "chilli",
    "disease": "healthy_leaf",
    "confidence": 97.5,
    "top_predictions": [{
        "crop": "chilli", "disease": "healthy_leaf",
        "class": "chilli__healthy_leaf", "confidence": 97.5,
    }],
    "crop_probabilities": {
        "chilli": 100.0,
    },
    "quality": {"valid": True},
}


class FakeSession:
    def __init__(self, rows=None, fail_commit=False):
        self.rows = list(rows or [])
        self.fail_commit = fail_commit
        self.added = None
        self.committed = False
        self.rolled_back = False

    def scalar(self, _statement):
        return self.rows.pop(0) if self.rows else None

    def add(self, value):
        self.added = value

    def flush(self):
        pass

    def refresh(self, value):
        value.public_id = uuid.uuid4().bytes
        value.created_at = datetime.now(timezone.utc)

    def commit(self):
        if self.fail_commit:
            raise RuntimeError("private database diagnostic")
        self.committed = True

    def rollback(self):
        self.rolled_back = True


def _service(monkeypatch, *, result=PREDICTION_RESULT, rows=None, fail_commit=False):
    if rows is None:
        rows = [
            SimpleNamespace(id=11, code="chilli", is_active=True)
        ]
   
    session = FakeSession(rows, fail_commit)
    monkeypatch.setattr(prediction_service_module, "db", SimpleNamespace(session=session))
    service = PredictionService()
    service._predictor = SimpleNamespace(
        model_version="model-v1",
        crop_to_indices={"chilli": [0]},
        predict=lambda _path, **_kwargs: result
    )
    monkeypatch.setattr(service, "_get_image", lambda *_args: SimpleNamespace(
        id=9, original_filename="leaf.jpg", storage_provider="imagekit",
    ))
    monkeypatch.setattr(service, "_get_parent", lambda *_args: None)
    monkeypatch.setattr(service, "_get_existing_prediction", lambda *_args: None)
    monkeypatch.setattr(service, "_download_image", lambda _image: b"image bytes")
    return service, session


def test_prediction_requires_positive_integer_image_asset_id(monkeypatch):
    service = PredictionService()
    for invalid in (0, -1, True, "9", None):
        with pytest.raises(ValidationError) as error:
            service._get_image(invalid, 3)
        assert error.value.error_code == "INVALID_IMAGE_ASSET_ID"


def test_prediction_image_ownership_failure_is_not_found(monkeypatch):
    session = FakeSession()
    session.scalar = lambda _statement: None
    monkeypatch.setattr(prediction_service_module, "db", SimpleNamespace(session=session))

    with pytest.raises(NotFoundError):
        PredictionService()._get_image(9, 3)


def test_prediction_rejects_unsupported_storage_provider(monkeypatch):
    session = FakeSession([SimpleNamespace(id=9, storage_provider="local")])
    monkeypatch.setattr(prediction_service_module, "db", SimpleNamespace(session=session))

    with pytest.raises(ValidationError):
        PredictionService()._get_image(9, 3)


def test_imagekit_download_timeout_and_empty_image_are_classified(monkeypatch):
    service = PredictionService()
    image = SimpleNamespace(storage_key="leaf.jpg")
    app = Flask(__name__)
    app.config["IMAGEKIT_URL_ENDPOINT"] = "https://ik.example"
    monkeypatch.setattr(prediction_service_module.requests, "get", lambda *_args, **_kwargs: (_ for _ in ()).throw(requests.Timeout()))
    with app.app_context(), pytest.raises(AppError) as timeout:
        service._download_image(image)
    assert timeout.value.error_code == "IMAGE_STORAGE_TIMEOUT"

    monkeypatch.setattr(prediction_service_module.requests, "get", lambda *_args, **_kwargs: SimpleNamespace(ok=True, content=b""))
    with app.app_context(), pytest.raises(ValidationError) as empty:
        service._download_image(image)
    assert empty.value.error_code == "INVALID_STORED_IMAGE"


def test_prediction_rejects_invalid_idempotency_and_dual_association(monkeypatch):
    service = PredictionService()
    with pytest.raises(ValidationError) as invalid_key:
        service.predict_uploaded_image(3, 9, idempotency_key="not-a-uuid", crop_code="chilli")
    assert invalid_key.value.error_code == "INVALID_IDEMPOTENCY_KEY"

    with pytest.raises(ValidationError) as dual_parent:
        service.predict_uploaded_image(3, 9, plant_public_id="plant", batch_public_id="batch", crop_code="chilli")
    assert dual_parent.value.error_code == "INVALID_PREDICTION_ASSOCIATION"


def test_prediction_inference_failure_returns_safe_error(monkeypatch):
    broken = RuntimeError("model weights path and stack details")
    service, _session = _service(monkeypatch, result=None)
    service._predictor.predict = lambda _path, **_kwargs: (_ for _ in ()).throw(broken)
    
    with Flask(__name__).app_context(), pytest.raises(AppError) as error:
        service.predict_uploaded_image(3, 9, crop_code="chilli")

    assert error.value.error_code == "PREDICTION_FAILED"
    assert error.value.status_code == 503
    assert "weights path" not in error.value.message


@pytest.mark.parametrize("bad_result", [
    {"success": True, "crop": "chilli", "disease": "healthy_leaf"},
    {**PREDICTION_RESULT, "confidence": float("nan")},
    {**PREDICTION_RESULT, "top_predictions": "not-a-list"},
])
def test_prediction_rejects_malformed_inference_output(monkeypatch, bad_result):
    service, _session = _service(monkeypatch, result=bad_result)

    with Flask(__name__).app_context(), pytest.raises(AppError) as error:
        service.predict_uploaded_image(3, 9, crop_code="chilli")

    assert error.value.error_code == "PREDICTION_FAILED"


def test_missing_crop_or_disease_mapping_fails_safely(monkeypatch):
    crop = SimpleNamespace(id=11, code="chilli", is_active=True)
    service, _session = _service(monkeypatch, rows=[crop, None])

    with Flask(__name__).app_context(), pytest.raises(AppError) as error:
        service.predict_uploaded_image(3, 9, crop_code="chilli")

    assert error.value.error_code == "MODEL_CATALOG_MISMATCH"
    assert "chilli" not in error.value.message


def test_prediction_persistence_failure_rolls_back_and_hides_database_error(monkeypatch):
    crop = SimpleNamespace(id=11, code="chilli", is_active=True)
    disease = SimpleNamespace(id=22, is_healthy=True, is_active=True)
    service, session = _service(monkeypatch, rows=[crop, disease], fail_commit=True)

    with Flask(__name__).app_context(), pytest.raises(AppError) as error:
        service.predict_uploaded_image(3, 9, idempotency_key=str(uuid.uuid4()), crop_code="chilli")

    assert error.value.error_code == "PREDICTION_PERSISTENCE_FAILED"
    assert session.rolled_back
    assert "private database" not in error.value.message


def test_healthy_prediction_commits_and_returns_expected_contract(monkeypatch):
    crop = SimpleNamespace(id=11, code="chilli", is_active=True)
    disease = SimpleNamespace(id=22, is_healthy=True, is_active=True)
    service, session = _service(monkeypatch, rows=[crop, disease])

    with Flask(__name__).app_context():
        result = service.predict_uploaded_image(3, 9, idempotency_key=str(uuid.uuid4()), crop_code="chilli",)

    assert session.committed
    assert session.added.disease_id is None
    assert result["is_healthy"] is True
    assert result["crop"] == "chilli"
