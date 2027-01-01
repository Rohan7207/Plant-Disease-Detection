
import hashlib
import logging
import tempfile
import uuid

from pathlib import Path

from flask import current_app, g, has_request_context
from werkzeug.utils import secure_filename

from server.extensions import db
from server.models.image_asset import ImageAsset
from server.services.imagekit_storage import ImageKitStorage
from server.ai.image_quality import check_image_quality
from server.utils.exceptions import AppError, ValidationError


logger = logging.getLogger(__name__)


class ImageService:

    MIME_TYPES = {
        "JPEG": "image/jpeg",
        "PNG": "image/png",
        "WEBP": "image/webp",
        "MPO": "image/jpeg",
    }

    EXTENSIONS = {
        "JPEG": ".jpg",
        "PNG": ".png",
        "WEBP": ".webp",
        "MPO": ".jpg",
    }

    def __init__(self):
        self.storage = ImageKitStorage()

    def upload_image(self, user_id, uploaded_file):
        request_id = getattr(g, "request_id", "unavailable") if has_request_context() else "unavailable"

        if not uploaded_file or not uploaded_file.filename:
            raise ValidationError("An image file is required.", error_code="IMAGE_REQUIRED")

        original_filename = secure_filename(
            uploaded_file.filename
        )[:255]

        file_bytes = uploaded_file.read()

        if not file_bytes:
            raise ValidationError("Uploaded image is empty.", error_code="EMPTY_IMAGE")

        request_limit = current_app.config.get("MAX_CONTENT_LENGTH", 10 * 1024 * 1024)
        multipart_overhead = current_app.config.get("MULTIPART_OVERHEAD_BYTES", 64 * 1024)
        max_size = max(
            0,
            min(
                current_app.config.get("MAX_IMAGE_SIZE_BYTES", request_limit),
                request_limit - multipart_overhead,
            ),
        )

        if len(file_bytes) > max_size:
            raise ValidationError(
                "This image is too large. Choose a smaller image.",
                status_code=413,
                error_code="IMAGE_TOO_LARGE",
            )

        logger.info(
            "Image upload validated stage=image_validation request_id=%s user_id=%s size_bytes=%s",
            request_id,
            user_id,
            len(file_bytes),
        )

        # Run the existing image-quality checker.
        temp_path = None

        try:
            with tempfile.NamedTemporaryFile(
                suffix=Path(original_filename).suffix,
                delete=False
            ) as temp_file:
                temp_file.write(file_bytes)
                temp_path = temp_file.name

            try:
                quality = check_image_quality(temp_path)
            except Exception as error:
                logger.exception(
                    "Image validation failed stage=image_quality request_id=%s user_id=%s",
                    request_id,
                    user_id,
                )
                raise AppError(
                    "The image could not be processed. Please select another image.",
                    status_code=422,
                    error_code="IMAGE_QUALITY_REJECTED",
                ) from error

        finally:
            if temp_path and Path(temp_path).exists():
                try:
                    Path(temp_path).unlink()
                except OSError:
                    logger.exception(
                        "Temporary image cleanup failed stage=image_validation request_id=%s",
                        request_id,
                    )

        if not isinstance(quality, dict) or not quality.get("valid"):
            errors = quality.get("errors", []) if isinstance(quality, dict) else []
            unsupported = isinstance(errors, list) and "Unsupported image format" in errors
            code = "UNSUPPORTED_IMAGE" if unsupported else "IMAGE_QUALITY_REJECTED"
            status = 415 if unsupported else 422
            raise ValidationError(
                "This image format is not supported. Select another image." if unsupported
                else "Please select a clearer leaf image with sufficient lighting.",
                status_code=status,
                error_code=code,
            )

        image_format = quality.get("format")
        if image_format not in self.MIME_TYPES or image_format not in self.EXTENSIONS:
            raise ValidationError(
                "This image format is not supported. Select another image.",
                status_code=415,
                error_code="UNSUPPORTED_IMAGE",
            )
        mime_type = self.MIME_TYPES[image_format]
        extension = self.EXTENSIONS[image_format]

        sha256_hash = hashlib.sha256(
            file_bytes
        ).hexdigest()

        generated_filename = (
            f"{uuid.uuid4().hex}{extension}"
        )

        # Upload to ImageKit.
        uploaded = self.storage.upload(
            file_bytes=file_bytes,
            file_name=generated_filename,
            folder="/plant-disease/images",
            mime_type=mime_type
        )

        image = ImageAsset(
            user_id=user_id,
            storage_provider="imagekit",
            storage_key=uploaded["file_path"],
            provider_file_id=uploaded["file_id"],
            original_filename=original_filename,
            mime_type=mime_type,
            file_size_bytes=len(file_bytes),
            sha256_hash=sha256_hash,
        )

        try:
            db.session.add(image)
            db.session.commit()
            db.session.refresh(image)

        except Exception as error:
            db.session.rollback()
            logger.exception(
                "Image asset persistence failed stage=image_persistence request_id=%s user_id=%s",
                request_id,
                user_id,
            )

            # Avoid leaving an orphaned ImageKit file.
            try:
                self.storage.delete(uploaded["file_id"])
            except Exception:
                logger.exception(
                    "Failed to clean up ImageKit file stage=image_persistence_cleanup request_id=%s",
                    request_id,
                )

            raise AppError(
                "Image upload could not be saved. Please try again.",
                status_code=503,
                error_code="IMAGE_PERSISTENCE_FAILED",
            ) from error

        endpoint = current_app.config.get(
            "IMAGEKIT_URL_ENDPOINT", ""
        ).rstrip("/")

        return {
            "id": image.id,
            "original_filename": image.original_filename,
            "mime_type": image.mime_type,
            "file_size_bytes": image.file_size_bytes,
            "sha256_hash": image.sha256_hash,
            "storage_provider": image.storage_provider,
            "storage_key": image.storage_key,
            "url": f"{endpoint}/{image.storage_key.lstrip('/')}",
            "quality": quality,
            "created_at": image.created_at.isoformat(),
        }
