
import requests

from flask import current_app


class ImageKitStorage:

    UPLOAD_URL = "https://upload.imagekit.io/api/v1/files/upload"
    API_BASE_URL = "https://api.imagekit.io/v1/files"

    def _get_auth(self):
        private_key = current_app.config.get(
            "IMAGEKIT_PRIVATE_KEY"
        )

        if not private_key:
            raise RuntimeError(
                "IMAGEKIT_PRIVATE_KEY is not configured."
            )

        return (private_key, "")

    def upload(
        self,
        file_bytes,
        file_name,
        folder="/plant-disease/images",
        mime_type="application/octet-stream"
    ):
        response = requests.post(
            self.UPLOAD_URL,
            auth=self._get_auth(),
            files={
                "file": (
                    file_name,
                    file_bytes,
                    mime_type
                )
            },
            data={
                "fileName": file_name,
                "folder": folder
            },
            timeout=60
        )

        if not response.ok:
            raise RuntimeError(
                f"ImageKit upload failed: {response.text}"
            )

        result = response.json()

        return {
            "file_id": result["fileId"],
            "file_path": result["filePath"],
            "url": result["url"],
            "size": result["size"],
            "file_type": result["fileType"]
        }

    def delete(self, file_id):
        response = requests.delete(
            f"{self.API_BASE_URL}/{file_id}",
            auth=self._get_auth(),
            timeout=30
        )

        if not response.ok:
            raise RuntimeError(
                f"ImageKit deletion failed: {response.text}"
            )

        return True
