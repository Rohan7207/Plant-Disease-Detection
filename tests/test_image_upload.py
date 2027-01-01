import io
from datetime import datetime, timezone
from types import SimpleNamespace

import pytest
import requests
from flask import Flask
from werkzeug.datastructures import FileStorage

from server.services import image_service as image_service_module
from server.services.image_service import ImageService
from server.services.imagekit_storage import ImageKitStorage
from server.utils.exceptions import AppError


VALID_QUALITY = {
    "valid": True,
    "format": "JPEG",
    "width": 256,
    "height": 256,
    "warnings": [],
    "errors": [],
}


class FakeSession:
    def __init__(self, *, fail_commit=False):
        self.fail_commit = fail_commit
        self.added = None
        self.committed = False
        self.rolled_back = False

    def add(self, value):
        self.added = value

    def commit(self):
        if self.fail_commit:
            raise RuntimeError("database credentials and SQL must not reach the client")
        self.committed = True

    def refresh(self, value):
        value.id = 17
        value.created_at = datetime.now(timezone.utc)

    def rollback(self):
        self.rolled_back = True


def _upload_file(data=b"image-bytes", filename="leaf.jpg"):
    return FileStorage(stream=io.BytesIO(data), filename=filename, content_type="image/jpeg")


def _app(**config):
    app = Flask(__name__)
    app.config.update({
        "MAX_CONTENT_LENGTH": 10 * 1024 * 1024,
        "MAX_IMAGE_SIZE_BYTES": 1024,
        "MULTIPART_OVERHEAD_BYTES": 64 * 1024,
        "IMAGEKIT_URL_ENDPOINT": "https://ik.example",
    })
    app.config.update(config)
    return app


def test_upload_requires_a_file_and_rejects_empty_content():
    service = ImageService()
    with _app().app_context(), pytest.raises(AppError, match="image file is required") as missing:
        service.upload_image(3, None)
    assert missing.value.error_code == "IMAGE_REQUIRED"

    with _app().app_context(), pytest.raises(AppError, match="empty") as empty:
        service.upload_image(3, _upload_file(b""))
    assert empty.value.error_code == "EMPTY_IMAGE"


def test_upload_rejects_oversize_unsupported_and_quality_failures(monkeypatch):
    service = ImageService()
    with _app(MAX_IMAGE_SIZE_BYTES=4).app_context(), pytest.raises(AppError) as oversized:
        service.upload_image(3, _upload_file(b"12345"))
    assert oversized.value.status_code == 413
    assert oversized.value.error_code == "IMAGE_TOO_LARGE"

    monkeypatch.setattr(image_service_module, "check_image_quality", lambda _path: {
        **VALID_QUALITY, "valid": False, "errors": ["Unsupported image format"],
    })
    with _app().app_context(), pytest.raises(AppError) as unsupported:
        service.upload_image(3, _upload_file())
    assert unsupported.value.status_code == 415
    assert unsupported.value.error_code == "UNSUPPORTED_IMAGE"

    monkeypatch.setattr(image_service_module, "check_image_quality", lambda _path: {
        **VALID_QUALITY, "valid": False, "errors": ["Image dimensions are too small"],
    })
    with _app().app_context(), pytest.raises(AppError) as quality:
        service.upload_image(3, _upload_file())
    assert quality.value.status_code == 422
    assert quality.value.error_code == "IMAGE_QUALITY_REJECTED"


def test_successful_upload_persists_asset_and_returns_numeric_id(monkeypatch):
    session = FakeSession()
    monkeypatch.setattr(image_service_module, "db", SimpleNamespace(session=session))
    monkeypatch.setattr(image_service_module, "check_image_quality", lambda _path: VALID_QUALITY)
    service = ImageService()
    monkeypatch.setattr(service.storage, "upload", lambda **_kwargs: {
        "file_id": "provider-17", "file_path": "/plant-disease/images/17.jpg",
        "url": "https://ik.example/17.jpg", "size": 12, "file_type": "image",
    })

    with _app().app_context():
        result = service.upload_image(3, _upload_file())

    assert result["id"] == 17
    assert result["storage_provider"] == "imagekit"
    assert result["mime_type"] == "image/jpeg"
    assert session.committed
    assert session.added.user_id == 3


def test_database_failure_rolls_back_and_deletes_uploaded_image(monkeypatch):
    session = FakeSession(fail_commit=True)
    monkeypatch.setattr(image_service_module, "db", SimpleNamespace(session=session))
    monkeypatch.setattr(image_service_module, "check_image_quality", lambda _path: VALID_QUALITY)
    service = ImageService()
    deleted = []
    monkeypatch.setattr(service.storage, "upload", lambda **_kwargs: {
        "file_id": "provider-17", "file_path": "/17.jpg", "url": "https://ik.example/17.jpg",
        "size": 12, "file_type": "image",
    })
    monkeypatch.setattr(service.storage, "delete", lambda file_id: deleted.append(file_id))

    with _app().app_context(), pytest.raises(AppError) as error:
        service.upload_image(3, _upload_file())

    assert error.value.error_code == "IMAGE_PERSISTENCE_FAILED"
    assert session.rolled_back
    assert deleted == ["provider-17"]
    assert "database credentials" not in error.value.message


def test_imagekit_timeout_and_authentication_failures_are_safe(monkeypatch):
    storage = ImageKitStorage()
    app = _app(IMAGEKIT_PRIVATE_KEY="test-only")
    monkeypatch.setattr(requests, "post", lambda *_args, **_kwargs: (_ for _ in ()).throw(requests.Timeout()))
    with app.app_context(), pytest.raises(AppError) as timeout:
        storage.upload(b"bytes", "leaf.jpg")
    assert timeout.value.error_code == "IMAGE_STORAGE_TIMEOUT"
    assert timeout.value.status_code == 503

    response = SimpleNamespace(ok=False, status_code=401)
    monkeypatch.setattr(requests, "post", lambda *_args, **_kwargs: response)
    with app.app_context(), pytest.raises(AppError) as auth_error:
        storage.upload(b"bytes", "leaf.jpg")
    assert auth_error.value.error_code == "IMAGE_STORAGE_AUTH_FAILED"
    assert "401" not in auth_error.value.message


def test_imagekit_rejects_malformed_provider_response_without_echoing_body(monkeypatch):
    storage = ImageKitStorage()
    response = SimpleNamespace(ok=True, json=lambda: {"private": "provider response"})
    monkeypatch.setattr(requests, "post", lambda *_args, **_kwargs: response)

    with _app(IMAGEKIT_PRIVATE_KEY="test-only").app_context(), pytest.raises(AppError) as error:
        storage.upload(b"bytes", "leaf.jpg")

    assert error.value.error_code == "IMAGE_STORAGE_INVALID_RESPONSE"
    assert "private" not in error.value.message
