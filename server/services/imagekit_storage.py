
import logging

import requests

from flask import current_app, g, has_request_context
from server.utils.exceptions import AppError


logger = logging.getLogger(__name__)


class ImageKitStorage:

    UPLOAD_URL = "https://upload.imagekit.io/api/v1/files/upload"
    API_BASE_URL = "https://api.imagekit.io/v1/files"

    def _get_auth(self):
        private_key = current_app.config.get(
            "IMAGEKIT_PRIVATE_KEY"
        )

        if not private_key:
            raise AppError(
                "Image upload is temporarily unavailable.",
                status_code=503,
                error_code="IMAGE_STORAGE_AUTH_FAILED",
            )

        return (private_key, "")

    def upload(
        self,
        file_bytes,
        file_name,
        folder="/plant-disease/images",
        mime_type="application/octet-stream"
    ):
        request_id = getattr(g, "request_id", "unavailable") if has_request_context() else "unavailable"
        try:
            response = requests.post(
                self.UPLOAD_URL,
                auth=self._get_auth(),
                files={"file": (file_name, file_bytes, mime_type)},
                data={"fileName": file_name, "folder": folder},
                timeout=60,
            )
        except requests.Timeout as error:
            logger.warning("ImageKit upload timed out stage=imagekit_upload request_id=%s", request_id)
            raise AppError(
                "Image upload took too long. Please try again.",
                status_code=503,
                error_code="IMAGE_STORAGE_TIMEOUT",
            ) from error
        except requests.RequestException as error:
            logger.exception("ImageKit upload request failed stage=imagekit_upload request_id=%s", request_id)
            raise AppError(
                "Image upload is temporarily unavailable.",
                status_code=503,
                error_code="IMAGE_STORAGE_UNAVAILABLE",
            ) from error

        if not response.ok:
            if response.status_code in (401, 403):
                logger.error("ImageKit rejected upload credentials stage=imagekit_upload status=%s request_id=%s", response.status_code, request_id)
                code = "IMAGE_STORAGE_AUTH_FAILED"
            else:
                logger.warning("ImageKit upload returned an error stage=imagekit_upload status=%s request_id=%s", response.status_code, request_id)
                code = "IMAGE_STORAGE_UNAVAILABLE"
            raise AppError("Image upload is temporarily unavailable.", status_code=503, error_code=code)

        try:
            result = response.json()
        except (ValueError, requests.exceptions.JSONDecodeError) as error:
            logger.exception("ImageKit returned malformed upload JSON stage=imagekit_upload request_id=%s", request_id)
            raise AppError(
                "Image upload is temporarily unavailable.",
                status_code=503,
                error_code="IMAGE_STORAGE_INVALID_RESPONSE",
            ) from error

        required_values = ("fileId", "filePath", "url", "fileType")
        if (
            not isinstance(result, dict)
            or any(not isinstance(result.get(key), str) or not result[key] for key in required_values)
            or isinstance(result.get("size"), bool)
            or not isinstance(result.get("size"), (int, float))
            or result["size"] <= 0
        ):
            logger.error("ImageKit upload response missed required fields stage=imagekit_upload request_id=%s", request_id)
            raise AppError(
                "Image upload is temporarily unavailable.",
                status_code=503,
                error_code="IMAGE_STORAGE_INVALID_RESPONSE",
            )

        return {
            "file_id": result["fileId"],
            "file_path": result["filePath"],
            "url": result["url"],
            "size": result["size"],
            "file_type": result["fileType"]
        }

    def delete(self, file_id):
        request_id = getattr(g, "request_id", "unavailable") if has_request_context() else "unavailable"
        try:
            response = requests.delete(
                f"{self.API_BASE_URL}/{file_id}",
                auth=self._get_auth(),
                timeout=30,
            )
        except requests.RequestException as error:
            logger.exception("ImageKit delete request failed stage=imagekit_cleanup request_id=%s", request_id)
            raise AppError(
                "Image cleanup is temporarily unavailable.",
                status_code=503,
                error_code="IMAGE_STORAGE_UNAVAILABLE",
            ) from error

        if not response.ok:
            logger.warning("ImageKit delete returned an error stage=imagekit_cleanup status=%s request_id=%s", response.status_code, request_id)
            raise AppError(
                "Image cleanup is temporarily unavailable.",
                status_code=503,
                error_code="IMAGE_STORAGE_UNAVAILABLE",
            )

        return True
