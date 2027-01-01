import argparse
import csv
import hashlib
import json
import math
import mimetypes
import os
import random
import shutil
import sys
import uuid
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

import requests
import torch


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_IMAGE_ROOT = PROJECT_ROOT / "model_real_image_test"
CHECKPOINT_PATH = (
    PROJECT_ROOT / "server" / "ai" / "mobilenetv2_curated_23_best.pth"
)
CLASS_LIST_PATH = PROJECT_ROOT / "datasets" / "metadata" / "curated_23_classes.json"
CROPS_CATALOG_PATH = PROJECT_ROOT / "server" / "data" / "crops.json"
DISEASES_CATALOG_PATH = PROJECT_ROOT / "server" / "data" / "diseases.json"
MANIFEST_PATH = PROJECT_ROOT / "datasets" / "metadata" / "master_image_manifest.csv"
DEDUPLICATION_MANIFEST_PATH = (
    PROJECT_ROOT / "datasets" / "metadata" / "deduplication_manifest.csv"
)
EXPECTED_MODEL_VERSION = "mobilenetv2_curated_23_v1"
EXPECTED_CLASS_COUNT = 23
EXPECTED_CROP_COUNT = 8
TARGET_IMAGES_PER_CROP = 5
DEFAULT_API_BASE_URL = "http://127.0.0.1:5000/api"
DEFAULT_TIMEOUT = 60.0

CSV_FIELDS = [
    "evaluation_source",
    "image_file",
    "image_sha256",
    "actual_class",
    "actual_crop",
    "actual_disease",
    "predicted_crop",
    "predicted_disease",
    "confidence",
    "prediction_id",
    "model_version",
    "image_asset_id",
    "idempotency_key",
    "status",
    "error",
    "duplicate_of",
    "upload_attempted",
    "prediction_attempted",
]


class EvaluationError(RuntimeError):
    """An expected setup, authentication, or API-contract failure."""


class AuthenticationError(EvaluationError):
    """Authentication failed; API processing must stop."""


def load_supported_mapping():
    """Take class ordering from the checkpoint and cross-check repository catalogs."""
    if not CHECKPOINT_PATH.is_file():
        raise EvaluationError(f"Demo checkpoint not found: {CHECKPOINT_PATH}")

    checkpoint = torch.load(
        CHECKPOINT_PATH,
        map_location="cpu",
        weights_only=True,
    )
    classes = checkpoint.get("classes")
    if not isinstance(classes, list) or len(classes) != EXPECTED_CLASS_COUNT:
        raise EvaluationError(
            f"Expected exactly {EXPECTED_CLASS_COUNT} ordered checkpoint classes"
        )
    if len(set(classes)) != EXPECTED_CLASS_COUNT:
        raise EvaluationError("Demo checkpoint contains duplicate classes")
    if checkpoint.get("model_version") != EXPECTED_MODEL_VERSION:
        raise EvaluationError(
            "Checkpoint version mismatch: expected "
            f"{EXPECTED_MODEL_VERSION!r}, got {checkpoint.get('model_version')!r}"
        )
    expected_mapping = {
        class_name: index for index, class_name in enumerate(classes)
    }
    if checkpoint.get("class_to_idx") != expected_mapping:
        raise EvaluationError(
            "Checkpoint class_to_idx differs from its ordered class list"
        )

    if not CLASS_LIST_PATH.is_file():
        raise EvaluationError(f"Demo class-list file not found: {CLASS_LIST_PATH}")
    class_metadata = json.loads(CLASS_LIST_PATH.read_text(encoding="utf-8"))
    if class_metadata.get("classes") != classes:
        raise EvaluationError(
            "Checkpoint class order differs from curated_23_classes.json"
        )

    try:
        crops_catalog = json.loads(CROPS_CATALOG_PATH.read_text(encoding="utf-8"))
        diseases_catalog = json.loads(
            DISEASES_CATALOG_PATH.read_text(encoding="utf-8")
        )
    except (OSError, json.JSONDecodeError) as exc:
        raise EvaluationError(f"Unable to load repository catalogs: {exc}") from exc

    class_mapping = {}
    crops_in_checkpoint_order = []
    for class_name in classes:
        if not isinstance(class_name, str) or class_name.count("__") != 1:
            raise EvaluationError(f"Invalid checkpoint class name: {class_name!r}")
        crop_code, disease_code = class_name.split("__", 1)
        if crop_code not in crops_catalog:
            raise EvaluationError(f"Checkpoint crop {crop_code!r} is not in crops.json")
        if disease_code not in diseases_catalog.get(crop_code, {}):
            raise EvaluationError(
                f"Checkpoint class {class_name!r} is not in diseases.json"
            )
        class_mapping[class_name] = (crop_code, disease_code)
        if crop_code not in crops_in_checkpoint_order:
            crops_in_checkpoint_order.append(crop_code)

    if len(crops_in_checkpoint_order) != EXPECTED_CROP_COUNT:
        raise EvaluationError(
            f"Expected {EXPECTED_CROP_COUNT} crops, "
            f"found {len(crops_in_checkpoint_order)}"
        )
    return classes, class_mapping, crops_in_checkpoint_order


def resolve_image_root(value):
    image_root = Path(value).expanduser()
    if not image_root.is_absolute():
        image_root = PROJECT_ROOT / image_root
    image_root = image_root.resolve()

    protected_roots = [PROJECT_ROOT / "datasets", PROJECT_ROOT / "server"]
    overlaps_protected_data = any(
        image_root == protected
        or protected in image_root.parents
        or image_root in protected.parents
        for protected in protected_roots
    )
    if image_root == PROJECT_ROOT or image_root in PROJECT_ROOT.parents:
        raise EvaluationError(
            "Image root must be a dedicated directory, not the project root or its ancestor"
        )
    if overlaps_protected_data:
        raise EvaluationError(
            "Image root must not be datasets/, server/, or a path overlapping either"
        )
    return image_root


def validate_api_base_url(value):
    parsed = urlsplit(value)
    if (
        parsed.scheme not in {"http", "https"}
        or not parsed.netloc
        or parsed.username is not None
        or parsed.password is not None
        or parsed.query
        or parsed.fragment
    ):
        raise EvaluationError(
            "API base URL must be an http(s) URL without embedded credentials, "
            "query parameters, or fragments"
        )
    return value.rstrip("/")


def create_image_directories(image_root, classes):
    """Create all empty crop/class folders from the exact checkpoint class order."""
    image_root.mkdir(parents=True, exist_ok=True)
    for class_name in classes:
        crop_code = class_name.split("__", 1)[0]
        (image_root / crop_code / class_name).mkdir(
            parents=True,
            exist_ok=True,
        )
    (image_root / "results").mkdir(parents=True, exist_ok=True)


def load_dataset_exclusions():
    manifest_paths = set()
    if MANIFEST_PATH.is_file():
        with MANIFEST_PATH.open("r", encoding="utf-8-sig", newline="") as file:
            for row in csv.DictReader(file):
                image_value = row.get("Image")
                if image_value:
                    manifest_paths.add((PROJECT_ROOT / image_value).resolve())

    dataset_hashes = set()
    if DEDUPLICATION_MANIFEST_PATH.is_file():
        with DEDUPLICATION_MANIFEST_PATH.open(
            "r", encoding="utf-8-sig", newline=""
        ) as file:
            for row in csv.DictReader(file):
                digest = row.get("SHA256", "").strip().lower()
                if digest:
                    dataset_hashes.add(digest)
    return manifest_paths, dataset_hashes


def _sha256_file(path):
    digest = hashlib.sha256()
    with path.open("rb") as image_file:
        for chunk in iter(lambda: image_file.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _manual_image_hashes(image_root):
    """Hash only manually collected files, excluding generated sample runs."""
    hashes = set()
    supported_suffixes = {".jpg", ".jpeg", ".png", ".webp", ".mpo"}
    if not image_root.is_dir():
        return hashes

    for path in image_root.rglob("*"):
        relative = path.relative_to(image_root)
        if relative.parts and relative.parts[0] in {"dataset_sampled", "results"}:
            continue
        if (
            not path.is_file()
            or path.is_symlink()
            or path.suffix.lower() not in supported_suffixes
        ):
            continue
        try:
            hashes.add(_sha256_file(path))
        except OSError:
            # An unreadable manual file cannot be matched by content; the API
            # evaluator will report its read failure separately.
            continue
    return hashes


def _create_unique_directory(parent, prefix):
    parent.mkdir(parents=True, exist_ok=True)
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S_%fZ")
    candidate = parent / f"{prefix}_{timestamp}"
    try:
        candidate.mkdir(exist_ok=False)
    except FileExistsError:
        candidate = parent / f"{prefix}_{timestamp}_{uuid.uuid4().hex[:8]}"
        candidate.mkdir(exist_ok=False)
    return candidate


def sample_test_dataset(image_root, classes, class_mapping, crops):
    """Copy a reproducible, disease-diverse sample from manifest TEST rows only."""
    if not MANIFEST_PATH.is_file():
        raise EvaluationError(f"Dataset manifest not found: {MANIFEST_PATH}")

    manual_hashes = _manual_image_hashes(image_root)
    candidates_by_crop = {crop: defaultdict(list) for crop in crops}
    seen_dataset_hashes = set()
    eligible_rows = 0
    rejected = Counter()
    datasets_root = (PROJECT_ROOT / "datasets").resolve()

    try:
        with MANIFEST_PATH.open("r", encoding="utf-8-sig", newline="") as source_file:
            rows = list(csv.DictReader(source_file))
    except OSError as exc:
        raise EvaluationError(f"Unable to read dataset manifest: {exc}") from exc

    for row in sorted(rows, key=lambda item: item.get("Image", "")):
        if row.get("Split", "").strip().casefold() != "test":
            continue
        if row.get("Classification_Action", "").strip().upper() != "KEEP":
            continue

        class_name = row.get("Class", "").strip()
        class_pair = class_mapping.get(class_name)
        if class_pair is None:
            continue
        crop_code, disease_code = class_pair
        if crop_code not in candidates_by_crop:
            continue

        image_value = row.get("Image", "").strip()
        if not image_value:
            rejected[crop_code] += 1
            continue
        source_input_path = PROJECT_ROOT / Path(image_value.replace("\\", "/"))
        if source_input_path.is_symlink():
            rejected[crop_code] += 1
            continue
        source_path = source_input_path.resolve()
        try:
            source_path.relative_to(datasets_root)
        except ValueError:
            rejected[crop_code] += 1
            continue
        path_parts = {part.casefold() for part in source_path.parts}
        if path_parts.intersection({"train", "val", "validation"}):
            rejected[crop_code] += 1
            continue
        if source_path.is_symlink() or not source_path.is_file():
            rejected[crop_code] += 1
            continue

        try:
            digest = _sha256_file(source_path)
        except OSError:
            rejected[crop_code] += 1
            continue
        if digest in manual_hashes or digest in seen_dataset_hashes:
            rejected[crop_code] += 1
            continue
        seen_dataset_hashes.add(digest)
        candidates_by_crop[crop_code][class_name].append({
            "source_path": source_path,
            "crop_code": crop_code,
            "disease_code": disease_code,
            "class_name": class_name,
            "sha256": digest,
        })
        eligible_rows += 1

    sample_root = _create_unique_directory(image_root / "dataset_sampled", "sample")
    rng = random.Random(42)
    copied_rows = []
    crop_summary = {}

    for crop_code in crops:
        class_candidates = candidates_by_crop[crop_code]
        for class_rows in class_candidates.values():
            rng.shuffle(class_rows)
        disease_classes = list(class_candidates)
        rng.shuffle(disease_classes)

        selected = []
        while len(selected) < TARGET_IMAGES_PER_CROP:
            added_this_round = False
            for class_name in disease_classes:
                if class_candidates[class_name]:
                    selected.append(class_candidates[class_name].pop())
                    added_this_round = True
                    if len(selected) == TARGET_IMAGES_PER_CROP:
                        break
            if not added_this_round:
                break

        for candidate in selected:
            destination = (
                sample_root
                / crop_code
                / candidate["class_name"]
                / candidate["source_path"].name
            )
            destination.parent.mkdir(parents=True, exist_ok=True)
            if destination.exists():
                raise EvaluationError(f"Refusing to overwrite sampled image: {destination}")
            shutil.copy2(candidate["source_path"], destination)
            if _sha256_file(destination) != candidate["sha256"]:
                raise EvaluationError(f"Copied image hash mismatch: {destination}")
            copied_rows.append({
                "source_path": str(candidate["source_path"]),
                "copied_path": str(destination),
                "crop_code": candidate["crop_code"],
                "disease_code": candidate["disease_code"],
                "source_split": "test",
                "random_seed": 42,
            })

        eligible_count = sum(len(items) for items in class_candidates.values()) + len(selected)
        selected_count = len(selected)
        shortage = max(0, TARGET_IMAGES_PER_CROP - selected_count)
        crop_summary[crop_code] = {
            "eligible_images": eligible_count,
            "selected_images": selected_count,
            "shortage": shortage,
            "rejected_or_excluded": rejected[crop_code],
        }
        if shortage:
            print(
                f"SHORTAGE {crop_code}: {selected_count}/{TARGET_IMAGES_PER_CROP} "
                f"eligible TEST images; short by {shortage}"
            )

    manifest_path = sample_root / "sample_manifest.csv"
    manifest_fields = [
        "source_path", "copied_path", "crop_code", "disease_code",
        "source_split", "random_seed",
    ]
    with manifest_path.open("x", encoding="utf-8-sig", newline="") as manifest_file:
        writer = csv.DictWriter(manifest_file, fieldnames=manifest_fields)
        writer.writeheader()
        writer.writerows(copied_rows)

    summary = {
        "evaluation_source": "existing_test_dataset_sample",
        "source_split": "test",
        "source_manifest": str(MANIFEST_PATH),
        "random_seed": 42,
        "target_images_per_crop": TARGET_IMAGES_PER_CROP,
        "eligible_test_images": eligible_rows,
        "selected_images": len(copied_rows),
        "manually_collected_hashes_excluded": len(manual_hashes),
        "crops": crop_summary,
    }
    (sample_root / "sample_summary.json").write_text(
        json.dumps(summary, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    return sample_root, summary


def _base_record(path, image_root, class_mapping):
    relative = path.relative_to(image_root)
    parts = relative.parts
    record = {
        "evaluation_source": "real_world_test",
        "image_file": relative.as_posix(),
        "image_sha256": None,
        "actual_class": None,
        "actual_crop": None,
        "actual_disease": None,
        "predicted_crop": None,
        "predicted_disease": None,
        "confidence": None,
        "prediction_id": None,
        "model_version": None,
        "image_asset_id": None,
        "idempotency_key": None,
        "status": "INVALID_FOLDER",
        "error": None,
        "duplicate_of": None,
        "upload_attempted": False,
        "prediction_attempted": False,
        "upload_response": None,
        "prediction_response": None,
    }

    if len(parts) >= 1:
        record["actual_crop"] = parts[0]
    if len(parts) >= 2:
        record["actual_class"] = parts[1]
        class_pair = class_mapping.get(parts[1])
        if class_pair is not None and class_pair[0] == parts[0]:
            record["actual_disease"] = class_pair[1]

    if len(parts) != 3:
        record["error"] = (
            "Expected image path {crop_code}/{checkpoint_class}/{filename}"
        )
    elif parts[1] not in class_mapping or class_mapping[parts[1]][0] != parts[0]:
        record["error"] = (
            f"Unsupported crop/disease folder pair: {parts[0]!r}/{parts[1]!r}"
        )
    else:
        record["status"] = "PENDING"
    return record


def discover_images(image_root, classes, class_mapping, manifest_paths, dataset_hashes):
    records = []
    invalid_directories = []
    expected_crops = {class_name.split("__", 1)[0] for class_name in classes}

    for path in sorted(image_root.rglob("*")):
        relative = path.relative_to(image_root)
        if relative.parts and relative.parts[0] in {"results", "dataset_sampled"}:
            continue
        if relative.as_posix() in {"sample_manifest.csv", "sample_summary.json"}:
            continue

        if path.is_dir():
            parts = relative.parts
            if len(parts) == 1 and parts[0] not in expected_crops:
                invalid_directories.append({
                    "directory": relative.as_posix(),
                    "reason": "Unsupported crop folder",
                })
            elif len(parts) == 2 and (
                parts[1] not in class_mapping
                or class_mapping[parts[1]][0] != parts[0]
            ):
                invalid_directories.append({
                    "directory": relative.as_posix(),
                    "reason": "Unsupported disease/class folder for crop",
                })
            elif len(parts) > 2:
                invalid_directories.append({
                    "directory": relative.as_posix(),
                    "reason": "Images must be directly inside class folders",
                })
            continue

        if not path.is_file():
            continue

        record = _base_record(path, image_root, class_mapping)
        if path.is_symlink():
            record["status"] = "INVALID_FILE"
            record["error"] = "Symbolic-link image files are not accepted"
        elif path.resolve() in manifest_paths:
            record["status"] = "NOT_INDEPENDENT"
            record["error"] = (
                "File is referenced by the project image manifest; "
                "use an independently sourced image"
            )
        elif record["status"] == "PENDING":
            try:
                digest = hashlib.sha256(path.read_bytes()).hexdigest()
            except OSError as exc:
                record["status"] = "FILE_READ_FAILED"
                record["error"] = f"Unable to read image: {exc}"
            else:
                record["image_sha256"] = digest
                if digest in dataset_hashes:
                    record["status"] = "NOT_INDEPENDENT"
                    record["error"] = (
                        "Image bytes match a project dataset hash; "
                        "use an independently sourced image"
                    )
        records.append(record)

    first_by_hash = {}
    for record in records:
        if record["status"] != "PENDING":
            continue
        digest = record["image_sha256"]
        if digest in first_by_hash:
            record["status"] = "DUPLICATE_SKIPPED"
            record["duplicate_of"] = first_by_hash[digest]
            record["error"] = "Identical image bytes were already queued this run"
        else:
            first_by_hash[digest] = record["image_file"]
    return records, invalid_directories


def _response_json(response):
    try:
        payload = response.json()
    except ValueError:
        return None
    return payload if isinstance(payload, dict) else None


def _response_error(response, payload):
    message = None
    if isinstance(payload, dict):
        error = payload.get("error")
        if isinstance(error, dict):
            message = error.get("message")
        elif isinstance(error, str):
            message = error
        if not message:
            message = payload.get("message")
    if not message:
        message = response.reason or "Request failed"
    return f"HTTP {response.status_code}: {str(message)[:500]}"


class BackendClient:
    def __init__(self, base_url, timeout, email, password):
        self.base_url = base_url
        self.timeout = timeout
        self.email = email
        self.password = password
        self.session = requests.Session()
        self.access_token = None
        self.refresh_token = None

    def _url(self, endpoint):
        return f"{self.base_url}/{endpoint.lstrip('/')}"

    def login(self):
        try:
            response = self.session.post(
                self._url("auth/login"),
                json={"email": self.email, "password": self.password},
                timeout=self.timeout,
            )
        except requests.RequestException as exc:
            raise AuthenticationError(
                f"Backend is unavailable during login ({exc.__class__.__name__})"
            ) from exc

        payload = _response_json(response)
        if not response.ok or not payload or payload.get("success") is not True:
            raise AuthenticationError(
                f"Login failed: {_response_error(response, payload)}"
            )
        tokens = payload.get("data", {}).get("tokens", {})
        self.access_token = tokens.get("access_token")
        self.refresh_token = tokens.get("refresh_token")
        if not self.access_token or not self.refresh_token:
            raise AuthenticationError(
                "Login response is missing access or refresh token"
            )

    def _refresh(self):
        try:
            response = self.session.post(
                self._url("auth/refresh"),
                json={"refresh_token": self.refresh_token},
                timeout=self.timeout,
            )
        except requests.RequestException as exc:
            raise AuthenticationError(
                f"Token refresh failed ({exc.__class__.__name__})"
            ) from exc

        payload = _response_json(response)
        if not response.ok or not payload or payload.get("success") is not True:
            raise AuthenticationError(
                f"Token refresh failed: {_response_error(response, payload)}"
            )
        tokens = payload.get("data", {}).get("tokens", {})
        access_token = tokens.get("access_token")
        refresh_token = tokens.get("refresh_token")
        if not access_token or not refresh_token:
            raise AuthenticationError(
                "Token refresh response is missing rotated tokens"
            )
        self.access_token = access_token
        self.refresh_token = refresh_token

    def _headers(self):
        return {"Authorization": f"Bearer {self.access_token}"}

    def _post_with_refresh(self, endpoint, *, json_body=None, files=None):
        for attempt in range(2):
            try:
                response = self.session.post(
                    self._url(endpoint),
                    headers=self._headers(),
                    json=json_body,
                    files=files,
                    timeout=self.timeout,
                )
            except requests.RequestException:
                raise
            if response.status_code != 401 or attempt == 1:
                return response
            response.close()
            self._refresh()
        raise AssertionError("Unreachable token-refresh state")

    def upload_image(self, image_path):
        mime_type = mimetypes.guess_type(image_path.name)[0]
        for attempt in range(2):
            try:
                with image_path.open("rb") as image_file:
                    response = self.session.post(
                        self._url("images/upload"),
                        headers=self._headers(),
                        files={
                            "image": (
                                image_path.name,
                                image_file,
                                mime_type or "application/octet-stream",
                            )
                        },
                        timeout=self.timeout,
                    )
            except (requests.RequestException, OSError):
                raise
            if response.status_code != 401 or attempt == 1:
                return response
            # Authentication is checked before the upload route stores an image.
            response.close()
            self._refresh()
        raise AssertionError("Unreachable upload token-refresh state")

    def predict(self, image_asset_id, idempotency_key):
        return self._post_with_refresh(
            "predict",
            json_body={
                "image_asset_id": image_asset_id,
                "idempotency_key": idempotency_key,
            },
        )


def _extract_upload_id(payload):
    data = payload.get("data") if isinstance(payload, dict) else None
    image_asset_id = data.get("id") if isinstance(data, dict) else None
    if isinstance(image_asset_id, bool) or not isinstance(image_asset_id, int):
        return None
    return image_asset_id if image_asset_id > 0 else None


def _process_record(client, record, image_root, supported_classes):
    image_path = image_root / Path(record["image_file"])
    record["idempotency_key"] = str(uuid.uuid4())
    record["upload_attempted"] = True

    try:
        upload_response = client.upload_image(image_path)
    except AuthenticationError:
        raise
    except (requests.RequestException, OSError) as exc:
        record["status"] = "UPLOAD_FAILED"
        record["error"] = f"Upload failed: {exc.__class__.__name__}: {exc}"
        return None

    upload_payload = _response_json(upload_response)
    record["upload_response"] = upload_payload
    if not upload_response.ok or not upload_payload or upload_payload.get("success") is not True:
        record["status"] = "UPLOAD_FAILED"
        record["error"] = _response_error(upload_response, upload_payload)
        return None

    image_asset_id = _extract_upload_id(upload_payload)
    if image_asset_id is None:
        record["status"] = "UPLOAD_RESPONSE_INVALID"
        record["error"] = "Upload response is missing positive integer data.id"
        return None
    record["image_asset_id"] = image_asset_id
    record["prediction_attempted"] = True

    try:
        prediction_response = client.predict(
            image_asset_id,
            record["idempotency_key"],
        )
    except AuthenticationError:
        raise
    except requests.RequestException as exc:
        record["status"] = "PREDICTION_FAILED"
        record["error"] = f"Prediction failed: {exc.__class__.__name__}: {exc}"
        return None

    prediction_payload = _response_json(prediction_response)
    record["prediction_response"] = prediction_payload
    if (
        not prediction_response.ok
        or not prediction_payload
        or prediction_payload.get("success") is not True
    ):
        record["status"] = "PREDICTION_FAILED"
        record["error"] = _response_error(prediction_response, prediction_payload)
        return None

    data = prediction_payload.get("data")
    if not isinstance(data, dict):
        record["status"] = "PREDICTION_RESPONSE_INVALID"
        record["error"] = "Prediction response is missing its data object"
        return None

    record["predicted_crop"] = data.get("crop")
    record["predicted_disease"] = data.get("disease")
    record["confidence"] = data.get("confidence")
    record["prediction_id"] = data.get("prediction_id")
    record["model_version"] = data.get("model_version")

    if record["model_version"] != EXPECTED_MODEL_VERSION:
        record["status"] = "MODEL_VERSION_MISMATCH"
        record["error"] = (
            f"Backend returned model version {record['model_version']!r}; expected "
            f"{EXPECTED_MODEL_VERSION!r}. Stopping further images."
        )
        return "MODEL_VERSION_MISMATCH"

    predicted_class = (
        f"{record['predicted_crop']}__{record['predicted_disease']}"
        if record["predicted_crop"] and record["predicted_disease"]
        else None
    )
    confidence = record["confidence"]
    if (
        predicted_class not in supported_classes
        or not isinstance(record["prediction_id"], str)
        or not record["prediction_id"]
        or isinstance(confidence, bool)
        or not isinstance(confidence, (int, float))
        or not math.isfinite(float(confidence))
        or not 0 <= float(confidence) <= 100
    ):
        record["status"] = "PREDICTION_RESPONSE_INVALID"
        record["error"] = (
            "Prediction response has an unsupported class, missing prediction ID, "
            "or invalid confidence"
        )
        return None

    if (
        record["actual_crop"] == record["predicted_crop"]
        and record["actual_disease"] == record["predicted_disease"]
    ):
        record["status"] = "CORRECT"
    else:
        record["status"] = "INCORRECT"
    return None


def _group_statistics(records, field, group_names):
    result = {}
    for group_name in group_names:
        group_records = [row for row in records if row.get(field) == group_name]
        successful = [
            row for row in group_records
            if row["status"] in {"CORRECT", "INCORRECT"}
        ]
        correct = sum(row["status"] == "CORRECT" for row in successful)
        result[group_name] = {
            "images_discovered": len(group_records),
            "upload_attempted": sum(row["upload_attempted"] for row in group_records),
            "successful_predictions": len(successful),
            "failed_uploads": sum(
                row["status"] in {"UPLOAD_FAILED", "UPLOAD_RESPONSE_INVALID"}
                for row in group_records
            ),
            "failed_predictions": sum(
                row["status"] in {
                    "PREDICTION_FAILED",
                    "PREDICTION_RESPONSE_INVALID",
                    "MODEL_VERSION_MISMATCH",
                }
                for row in group_records
            ),
            "correct": correct,
            "incorrect": sum(row["status"] == "INCORRECT" for row in successful),
            "accuracy": correct / len(successful) if successful else None,
        }
    return result


def build_summary(
    records,
    classes,
    crops,
    run_directory,
    image_root,
    base_url,
    timeout,
    started_at,
    finished_at,
    invalid_directories,
    abort_reason=None,
    evaluation_source="real_world_test",
):
    successful = [
        row for row in records if row["status"] in {"CORRECT", "INCORRECT"}
    ]
    correct = [row for row in successful if row["status"] == "CORRECT"]
    incorrect = [row for row in successful if row["status"] == "INCORRECT"]
    status_counts = Counter(row["status"] for row in records)

    def average_confidence(rows):
        values = [float(row["confidence"]) for row in rows if row["confidence"] is not None]
        return sum(values) / len(values) if values else None

    upload_failures = status_counts["UPLOAD_FAILED"] + status_counts["UPLOAD_RESPONSE_INVALID"]
    prediction_failures = sum(
        status_counts[status]
        for status in (
            "PREDICTION_FAILED",
            "PREDICTION_RESPONSE_INVALID",
            "MODEL_VERSION_MISMATCH",
        )
    )
    run_metadata = {
        "evaluation_source": evaluation_source,
        "expected_model_version": EXPECTED_MODEL_VERSION,
        "api_base_url": base_url,
        "image_root": str(image_root),
        "run_directory": str(run_directory),
        "started_at_utc": started_at,
        "finished_at_utc": finished_at,
        "checkpoint_path": str(CHECKPOINT_PATH),
        "ordered_classes": classes,
        "request_timeout_seconds": timeout,
        "credential_or_token_saved": False,
        "independent_source_protection": (
            "Direct master-manifest paths and hashes listed in the dataset "
            "deduplication manifest are marked NOT_INDEPENDENT; identical file "
            "bytes within the run are submitted only once."
        ),
    }
    version_responses = [
        row for row in records if row["prediction_response"] is not None
    ]
    return {
        "evaluation": run_metadata,
        "model_version_verified": bool(version_responses) and all(
            row["model_version"] == EXPECTED_MODEL_VERSION
            for row in version_responses
        ),
        "images_discovered": len(records),
        "total_images_attempted": sum(row["upload_attempted"] for row in records),
        "successful_predictions": len(successful),
        "failed_uploads": upload_failures,
        "failed_predictions": prediction_failures,
        "failed_local_reads": status_counts["FILE_READ_FAILED"],
        "failed_images": (
            upload_failures + prediction_failures + status_counts["FILE_READ_FAILED"]
        ),
        "not_processed": sum(
            1 for row in records if row["status"].startswith("NOT_PROCESSED")
        ),
        "invalid_or_non_independent": (
            status_counts["INVALID_FOLDER"]
            + status_counts["INVALID_FILE"]
            + status_counts["NOT_INDEPENDENT"]
        ),
        "duplicate_files_skipped": status_counts["DUPLICATE_SKIPPED"],
        "correct_predictions": len(correct),
        "incorrect_predictions": len(incorrect),
        "overall_accuracy": len(correct) / len(successful) if successful else None,
        "accuracy_denominator": (
            "completed predictions with the expected model version; request failures "
            "and invalid/non-independent files excluded"
        ),
        "average_confidence_correct_percent": average_confidence(correct),
        "average_confidence_incorrect_percent": average_confidence(incorrect),
        "confidence_units": "percent, as returned by the API (0-100)",
        "model_version_mismatches": status_counts["MODEL_VERSION_MISMATCH"],
        "status_counts": dict(status_counts),
        "target_images_per_crop": TARGET_IMAGES_PER_CROP,
        "crop_wise": _group_statistics(records, "actual_crop", crops),
        "disease_wise": _group_statistics(records, "actual_class", classes),
        "invalid_directories": invalid_directories,
        "abort_reason": abort_reason,
    }


def create_run_directory(image_root):
    results_root = image_root / "results"
    results_root.mkdir(parents=True, exist_ok=True)
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S_%fZ")
    run_directory = results_root / timestamp
    try:
        run_directory.mkdir(parents=False, exist_ok=False)
    except FileExistsError:
        run_directory = results_root / f"{timestamp}_{uuid.uuid4().hex[:8]}"
        run_directory.mkdir(parents=False, exist_ok=False)
    return run_directory, timestamp


def write_outputs(run_directory, records, summary):
    with (run_directory / "results.csv").open(
        "w", encoding="utf-8-sig", newline=""
    ) as output_file:
        writer = csv.DictWriter(output_file, fieldnames=CSV_FIELDS)
        writer.writeheader()
        for record in records:
            writer.writerow({field: record.get(field) for field in CSV_FIELDS})

    json_document = {
        "evaluation": summary["evaluation"],
        "summary": summary,
        "results": records,
    }
    (run_directory / "results.json").write_text(
        json.dumps(json_document, indent=2, ensure_ascii=False, allow_nan=False),
        encoding="utf-8",
    )
    (run_directory / "summary.json").write_text(
        json.dumps(summary, indent=2, ensure_ascii=False, allow_nan=False),
        encoding="utf-8",
    )

    incorrect_fields = [
        "evaluation_source",
        "image_file",
        "actual_class",
        "actual_crop",
        "actual_disease",
        "predicted_crop",
        "predicted_disease",
        "confidence",
        "prediction_id",
        "model_version",
        "image_asset_id",
        "idempotency_key",
    ]
    with (run_directory / "incorrect_predictions.csv").open(
        "w", encoding="utf-8-sig", newline=""
    ) as output_file:
        writer = csv.DictWriter(output_file, fieldnames=incorrect_fields)
        writer.writeheader()
        writer.writerows(
            {field: row.get(field) for field in incorrect_fields}
            for row in records
            if row["status"] == "INCORRECT"
        )


def parse_timeout(value):
    try:
        timeout = float(value)
    except (TypeError, ValueError) as exc:
        raise argparse.ArgumentTypeError("timeout must be a positive number") from exc
    if not math.isfinite(timeout) or timeout <= 0:
        raise argparse.ArgumentTypeError("timeout must be a positive number")
    return timeout


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description=(
            "Evaluate independent real leaf images using the curated_23 model "
            "through the existing Flask upload and prediction APIs."
        )
    )
    parser.add_argument(
        "--api-base-url",
        default=os.getenv("PLANT_TEST_API_BASE_URL", DEFAULT_API_BASE_URL),
        help=f"API root URL (default: {DEFAULT_API_BASE_URL})",
    )
    parser.add_argument(
        "--image-root",
        default=os.getenv("PLANT_TEST_IMAGE_ROOT", str(DEFAULT_IMAGE_ROOT)),
        help="Image folder root (default: model_real_image_test)",
    )
    parser.add_argument(
        "--timeout",
        type=parse_timeout,
        default=parse_timeout(os.getenv("PLANT_TEST_REQUEST_TIMEOUT", str(DEFAULT_TIMEOUT))),
        help="Per-request timeout in seconds (default: 60)",
    )
    parser.add_argument(
        "--prepare-only",
        action="store_true",
        help="Create the checkpoint-driven image folders and exit without API calls",
    )
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--sample-dataset",
        action="store_true",
        help="Copy a reproducible sample from manifest TEST rows into dataset_sampled/",
    )
    mode.add_argument(
        "--evaluate-sampled-dataset",
        action="store_true",
        help="Evaluate the newest isolated dataset sample; never scans real-image folders",
    )
    return parser.parse_args(argv)


def mark_pending_not_processed(records, status, error):
    for record in records:
        if record["status"] == "PENDING":
            record["status"] = status
            record["error"] = error


def run(argv=None):
    args = parse_args(argv)
    if args.prepare_only and (args.sample_dataset or args.evaluate_sampled_dataset):
        print("--prepare-only cannot be combined with dataset sampling/evaluation", file=sys.stderr)
        return 2
    try:
        image_root = resolve_image_root(args.image_root)
        classes, class_mapping, crops = load_supported_mapping()
        if args.sample_dataset:
            sample_root, sample_summary = sample_test_dataset(
                image_root, classes, class_mapping, crops
            )
            print("Evaluation source: existing_test_dataset_sample")
            print("Source split: TEST only (manifest Split == test)")
            print("Sample directory:", sample_root)
            print("Sample manifest:", sample_root / "sample_manifest.csv")
            print("Selected images:", sample_summary["selected_images"])
            print("Random seed: 42")
            return 0

        evaluation_source = (
            "existing_test_dataset_sample"
            if args.evaluate_sampled_dataset
            else "real_world_test"
        )
        if args.evaluate_sampled_dataset:
            sampled_root = image_root / "dataset_sampled"
            sample_runs = sorted(
                (
                    path for path in sampled_root.glob("sample_*")
                    if path.is_dir() and (path / "sample_manifest.csv").is_file()
                ),
                key=lambda path: path.name,
                reverse=True,
            )
            if not sample_runs:
                raise EvaluationError(
                    "No generated sample found; run with --sample-dataset first"
                )
            image_root = sample_runs[0]
        else:
            create_image_directories(image_root, classes)

        base_url = validate_api_base_url(args.api_base_url)
    except (EvaluationError, OSError, ValueError, json.JSONDecodeError) as exc:
        print(f"Evaluation setup failed: {exc}", file=sys.stderr)
        return 2

    print(f"Evaluation source: {evaluation_source}")
    print(f"Image root: {image_root}")
    if evaluation_source == "real_world_test":
        print("Place independent leaf images under exact crop/class folders.")
    if args.prepare_only:
        print("Checkpoint-driven image folders and results/ are ready; no API calls made.")
        return 0

    if evaluation_source == "existing_test_dataset_sample":
        manifest_paths, dataset_hashes = set(), set()
    else:
        manifest_paths, dataset_hashes = load_dataset_exclusions()
    records, invalid_directories = discover_images(
        image_root,
        classes,
        class_mapping,
        manifest_paths,
        dataset_hashes,
    )
    for record in records:
        record["evaluation_source"] = evaluation_source
    run_directory, timestamp = create_run_directory(image_root)
    started_at = datetime.now(timezone.utc).isoformat()
    abort_reason = None
    pending = [row for row in records if row["status"] == "PENDING"]

    print(f"Images discovered: {len(records)}")
    print(f"Unique supported images queued: {len(pending)}")
    print(f"Reports for this run: {run_directory}")
    for directory in invalid_directories:
        print(
            f"Invalid directory (not used): {directory['directory']} "
            f"â€” {directory['reason']}"
        )
    for record in records:
        if record["status"] not in {"PENDING", "DUPLICATE_SKIPPED"}:
            print(
                f"[local] {record['image_file']}: {record['status']}"
                + (f" â€” {record['error']}" if record["error"] else "")
            )

    if pending:
        email = os.getenv("PLANT_TEST_EMAIL", "")
        password = os.getenv("PLANT_TEST_PASSWORD", "")
        if not email or not password:
            abort_reason = "Set PLANT_TEST_EMAIL and PLANT_TEST_PASSWORD before evaluation"
            mark_pending_not_processed(records, "NOT_PROCESSED_AUTH", abort_reason)
        else:
            client = BackendClient(base_url, args.timeout, email, password)
            try:
                client.login()
            except AuthenticationError as exc:
                abort_reason = str(exc)
                mark_pending_not_processed(records, "NOT_PROCESSED_AUTH", abort_reason)
            else:
                try:
                    for index, record in enumerate(pending, start=1):
                        print(
                            f"[{index}/{len(pending)}] {record['image_file']} "
                            f"(actual {record['actual_class']})",
                            flush=True,
                        )
                        try:
                            mismatch = _process_record(
                                client,
                                record,
                                image_root,
                                set(classes),
                            )
                        except AuthenticationError as exc:
                            abort_reason = str(exc)
                            record["status"] = (
                                "PREDICTION_FAILED"
                                if record["image_asset_id"] is not None
                                else "UPLOAD_FAILED"
                            )
                            record["error"] = abort_reason
                            for remaining in pending[index:]:
                                remaining["status"] = "NOT_PROCESSED_AUTH"
                                remaining["error"] = abort_reason
                            break

                        print(
                            f"    {record['status']}"
                            + (
                                f" â€” predicted {record['predicted_crop']}__"
                                f"{record['predicted_disease']} "
                                f"({record['confidence']}%)"
                                if record["predicted_crop"]
                                else f" â€” {record['error']}"
                            ),
                            flush=True,
                        )
                        if mismatch == "MODEL_VERSION_MISMATCH":
                            abort_reason = record["error"]
                            for remaining in pending[index:]:
                                remaining["status"] = "NOT_PROCESSED_MODEL_VERSION"
                                remaining["error"] = abort_reason
                            print(abort_reason, file=sys.stderr)
                            break
                finally:
                    client.session.close()

    finished_at = datetime.now(timezone.utc).isoformat()
    summary = build_summary(
        records,
        classes,
        crops,
        run_directory,
        image_root,
        base_url,
        args.timeout,
        started_at,
        finished_at,
        invalid_directories,
        abort_reason,
        evaluation_source,
    )
    write_outputs(run_directory, records, summary)

    print(f"\n========== {evaluation_source.upper()} EVALUATION SUMMARY ==========")
    print("Expected model version:", EXPECTED_MODEL_VERSION)
    print("Images discovered:", summary["images_discovered"])
    print("Images attempted/uploaded:", summary["total_images_attempted"])
    print("Successful predictions:", summary["successful_predictions"])
    print("Failed uploads:", summary["failed_uploads"])
    print("Failed predictions:", summary["failed_predictions"])
    print("Incorrect predictions:", summary["incorrect_predictions"])
    print("Duplicate images skipped:", summary["duplicate_files_skipped"])
    print("Overall accuracy:", summary["overall_accuracy"])
    print(
        "Average confidence, correct (%):",
        summary["average_confidence_correct_percent"],
    )
    print(
        "Average confidence, incorrect (%):",
        summary["average_confidence_incorrect_percent"],
    )
    print("Crop-wise accuracy (completed predictions, expected version only):")
    for crop_code, stats in summary["crop_wise"].items():
        accuracy = f"{stats['accuracy']:.2%}" if stats["accuracy"] is not None else "N/A"
        print(
            f"  {crop_code}: {stats['correct']}/{stats['successful_predictions']} "
            f"correct ({accuracy}); failed upload={stats['failed_uploads']}, "
            f"failed prediction={stats['failed_predictions']}"
        )
        if stats["images_discovered"] < TARGET_IMAGES_PER_CROP:
            print(
                f"    NOTE: {stats['images_discovered']} images found; "
                f"target is {TARGET_IMAGES_PER_CROP} per crop"
            )
    print("Saved results:", run_directory)
    if abort_reason:
        print("Evaluation stopped:", abort_reason, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(run())

