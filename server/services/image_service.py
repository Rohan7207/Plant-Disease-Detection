
import hashlib
import logging
import tempfile
import uuid

from pathlib import Path

from flask import current_app
from werkzeug.utils import secure_filename

from server.extensions import db
from server.models.image_asset import ImageAsset
from server.services.imagekit_storage import ImageKitStorage
from server.ai.image_quality import check_image_quality
from server.utils.exceptions import ValidationError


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

        if not uploaded_file or not uploaded_file.filename:
            raise ValidationError("An image file is required.")

        original_filename = secure_filename(
            uploaded_file.filename
        )[:255]

        file_bytes = uploaded_file.read()

        if not file_bytes:
            raise ValidationError("Uploaded image is empty.")

        max_size = current_app.config.get(
            "MAX_CONTENT_LENGTH",
            10 * 1024 * 1024
        )

        if len(file_bytes) > max_size:
            raise ValidationError("Image exceeds the maximum file size.")

        # Run the existing image-quality checker.
        temp_path = None

        try:
            with tempfile.NamedTemporaryFile(
                suffix=Path(original_filename).suffix,
                delete=False
            ) as temp_file:
                temp_file.write(file_bytes)
                temp_path = temp_file.name

            quality = check_image_quality(temp_path)

        finally:
            if temp_path and Path(temp_path).exists():
                Path(temp_path).unlink()

        if not quality["valid"]:
            raise ValidationError(
                "; ".join(quality["errors"])
            )

        image_format = quality["format"]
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

        except Exception:
            db.session.rollback()

            # Avoid leaving an orphaned ImageKit file.
            try:
                self.storage.delete(uploaded["file_id"])
            except Exception:
                logger.exception(
                    "Failed to clean up ImageKit file after DB failure."
                )

            raise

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
