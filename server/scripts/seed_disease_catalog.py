
import json
import re
import sys
from pathlib import Path

from sqlalchemy import select

# Add project root to Python path.
PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from server.app import app
from server.extensions import db
from server.models.crop import Crop
from server.models.disease import Disease



CROPS_DATA_PATH = PROJECT_ROOT / "server" / "data" / "crops.json"
DISEASES_DATA_PATH = PROJECT_ROOT / "server" / "data" / "diseases.json"


def to_display_name(value: str) -> str:
    """Convert a checkpoint code into a readable display name."""
    return re.sub(r"\s+", " ", value.replace("_", " ")).title()


def load_json(path: Path):
    if not path.is_file():
        raise FileNotFoundError(f"Catalog file not found: {path}")

    with path.open("r", encoding="utf-8") as file:
        return json.load(file)


def load_catalog_classes(diseases_data):
    if not isinstance(diseases_data, dict) or not diseases_data:
        raise ValueError("Invalid disease catalog.")

    classes = []

    for crop_code, diseases in diseases_data.items():
        if not isinstance(diseases, dict):
            raise ValueError(f"Invalid disease entries for crop: {crop_code}")

        for disease_code in diseases:
            classes.append(f"{crop_code}__{disease_code}")

    if not classes:
        raise ValueError("No disease classes found in catalog.")

    if len(classes) != len(set(classes)):
        raise ValueError("Duplicate class names found in catalog.")

    return sorted(classes)


def validate_catalogs(classes, crops_data, diseases_data):
    checkpoint_pairs = {
        tuple(class_name.split("__", 1))
        for class_name in classes
    }

    if not isinstance(crops_data, dict) or not isinstance(diseases_data, dict):
        raise ValueError("Crop and disease catalogs must contain JSON objects.")

    checkpoint_crops = {crop for crop, _ in checkpoint_pairs}

    missing_crops = checkpoint_crops - crops_data.keys()
    if missing_crops:
        raise ValueError(f"Missing crops in crops.json: {sorted(missing_crops)}")

    missing_diseases = [
        f"{crop}/{disease}"
        for crop, disease in checkpoint_pairs
        if crop not in diseases_data
        or disease not in diseases_data[crop]
    ]

    if missing_diseases:
        raise ValueError(
            f"Missing checkpoint classes in diseases.json: {missing_diseases}"
        )

    for crop in checkpoint_crops:
        if not crops_data[crop]:
            raise ValueError(f"Missing scientific name for crop: {crop}")

    for crop, disease in checkpoint_pairs:
        scientific_name = diseases_data[crop][disease].get("scientific_name")
        if not scientific_name:
            raise ValueError(
                f"Missing scientific name for disease: {crop}/{disease}"
            )


def seed_catalog():
    crops_data = load_json(CROPS_DATA_PATH)
    diseases_data = load_json(DISEASES_DATA_PATH)
    classes = load_catalog_classes(diseases_data)

    validate_catalogs(classes, crops_data, diseases_data)

    crop_codes = sorted({
        class_name.split("__", 1)[0]
        for class_name in classes
    })

    with app.app_context():
        try:
            crop_map = {}
            crops_inserted = 0
            crops_updated = 0

            # Insert missing crops and synchronize scientific names.
            for crop_code in crop_codes:
                crop = db.session.execute(
                    select(Crop).where(Crop.code == crop_code)
                ).scalar_one_or_none()

                if crop is None:
                    crop = Crop(
                        code=crop_code,
                        display_name=to_display_name(crop_code),
                        scientific_name=crops_data[crop_code],
                        is_active=True
                    )
                    db.session.add(crop)
                    crops_inserted += 1
                elif crop.scientific_name != crops_data[crop_code]:
                    crop.scientific_name = crops_data[crop_code]
                    crops_updated += 1

                crop_map[crop_code] = crop
                db.session.flush()

            diseases_inserted = 0
            diseases_updated = 0
            diseases_unchanged = 0

            # Insert missing diseases and synchronize scientific names.
            for class_name in classes:
                crop_code, disease_code = class_name.split("__", 1)
                crop = crop_map[crop_code]

                disease_info = diseases_data[crop_code][disease_code]
                scientific_name = disease_info["scientific_name"]

                disease = db.session.execute(
                    select(Disease).where(
                        Disease.crop_id == crop.id,
                        Disease.code == disease_code
                    )
                ).scalar_one_or_none()

                if disease is None:
                    disease = Disease(
                        crop_id=crop.id,
                        code=disease_code,
                        display_name=to_display_name(disease_code),
                        scientific_name=scientific_name,
                        is_healthy=disease_code.endswith("healthy_leaf"),
                        is_active=True
                    )
                    db.session.add(disease)
                    diseases_inserted += 1
                elif disease.scientific_name != scientific_name:
                    disease.scientific_name = scientific_name
                    diseases_updated += 1
                else:
                    diseases_unchanged += 1

            db.session.commit()

            print("Catalog seeding completed successfully.")
            print(f"Checkpoint classes: {len(classes)}")
            print(f"Checkpoint crops: {len(crop_codes)}")
            print(f"New crops inserted: {crops_inserted}")
            print(f"Existing crops updated: {crops_updated}")
            print(f"New diseases inserted: {diseases_inserted}")
            print(f"Existing diseases updated: {diseases_updated}")
            print(f"Unchanged diseases: {diseases_unchanged}")

        except Exception:
            db.session.rollback()
            raise


if __name__ == "__main__":
    seed_catalog()
