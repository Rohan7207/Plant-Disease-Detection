
import os
from pathlib import Path

import torch
import torch.nn.functional as F
from flask import current_app, has_app_context
from PIL import Image, ImageOps

from .model import PlantDiseaseModel
from .dataset import eval_transform, PROJECT_ROOT
from .image_quality import check_image_quality


DEFAULT_MODEL_VARIANT = "phase2"
LEGACY_MODEL_VERSION = "mobilenetv2_phase2_epoch3"
CHECKPOINT_PATHS = {
    "phase2": PROJECT_ROOT / "server" / "ai" / "mobilenetv2_phase2_best.pth",
    "curated_23": PROJECT_ROOT / "server" / "ai" / "mobilenetv2_curated_23_best.pth",
}

# Retain the old module constant for callers that imported the default path.
CHECKPOINT_PATH = CHECKPOINT_PATHS[DEFAULT_MODEL_VARIANT]

DEVICE = torch.device("cpu")


class PlantDiseasePredictor:

    def __init__(self, model_variant=None):
        if model_variant is None:
            if has_app_context():
                model_variant = current_app.config.get(
                    "PLANT_DISEASE_MODEL_VARIANT",
                    DEFAULT_MODEL_VARIANT,
                )
            else:
                model_variant = os.getenv(
                    "PLANT_DISEASE_MODEL_VARIANT",
                    DEFAULT_MODEL_VARIANT,
                )

        if not isinstance(model_variant, str):
            raise ValueError("Model variant must be a string")

        self.model_variant = model_variant.strip()
        if self.model_variant not in CHECKPOINT_PATHS:
            allowed_variants = ", ".join(sorted(CHECKPOINT_PATHS))
            raise ValueError(
                f"Unknown plant disease model variant {self.model_variant!r}; "
                f"expected one of: {allowed_variants}"
            )

        checkpoint_path = CHECKPOINT_PATHS[self.model_variant]
        if not checkpoint_path.is_file():
            raise FileNotFoundError(
                f"Checkpoint for model variant {self.model_variant!r} "
                f"not found: {checkpoint_path}"
            )

        checkpoint = torch.load(
            checkpoint_path,
            map_location=DEVICE,
            weights_only=True
        )

        required_keys = {"classes", "model_state_dict"}

        if not required_keys.issubset(checkpoint):
            raise ValueError("Invalid model checkpoint structure")

        self.classes = checkpoint["classes"]
        
        if not isinstance(self.classes, list) or not self.classes:
            raise ValueError("Invalid class mapping in checkpoint")

        if len(set(self.classes)) != len(self.classes):
            raise ValueError("Duplicate classes found in checkpoint")
        
        self.crop_to_indices = {}
        
        for index, class_name in enumerate(self.classes):
            if "__" not in class_name:
                raise ValueError(
                    f"Invalid class name in checkpoint: {class_name}"
                )

            crop, disease = class_name.split("__", 1)

            self.crop_to_indices.setdefault(crop, []).append(index)
        

        model_version = checkpoint.get("model_version")
        if isinstance(model_version, str) and model_version.strip():
            self.model_version = model_version
        elif self.model_variant == "phase2":
            self.model_version = LEGACY_MODEL_VERSION
        else:
            raise ValueError(
                f"Checkpoint for model variant {self.model_variant!r} "
                "is missing a valid model_version"
            )

        self.model = PlantDiseaseModel(
            num_classes=len(self.classes),
            pretrained=False
        )

        self.model.load_state_dict(
            checkpoint["model_state_dict"],
            strict=True
        )

        self.model.to(DEVICE)
        self.model.eval()

        self.transform = eval_transform

    
    def predict(self, image_path, crop_code=None, top_k=3):

        image_path = Path(image_path)

        if not image_path.is_absolute():
            image_path = PROJECT_ROOT / image_path

        quality = check_image_quality(image_path)

        if not quality["valid"]:
            return {
                "success": False,
                "error": "Image failed technical quality checks.",
                "quality": quality
            }

        with Image.open(image_path) as original:
            image = ImageOps.exif_transpose(original).convert("RGB")
            image_tensor = self.transform(image).unsqueeze(0)

        with torch.inference_mode():
            logits = self.model(image_tensor.to(DEVICE))
            probabilities = F.softmax(logits, dim=1)[0]

            # Aggregate unrestricted class probabilities by crop.
            crop_probabilities = {}

            for crop, indices in self.crop_to_indices.items():
                total_probability = probabilities[indices].sum().item()
                crop_probabilities[crop] = round(
                    total_probability * 100, 2
                )

            # Preserve existing crop-specific prediction behaviour.
            if crop_code is not None:
                if not isinstance(crop_code, str):
                    raise ValueError("Invalid crop code.")

                crop_code = crop_code.strip().lower()
                allowed_indices = self.crop_to_indices.get(crop_code)

                if not allowed_indices:
                    raise ValueError(
                        f"Crop {crop_code!r} is not supported by this model."
                    )

                allowed_indices = torch.tensor(
                    allowed_indices,
                    dtype=torch.long,
                    device=probabilities.device
                )

                selected_probabilities = probabilities[allowed_indices]

                scores, local_indices = torch.topk(
                    selected_probabilities,
                    min(max(1, int(top_k)), len(allowed_indices))
                )

                indices = allowed_indices[local_indices]

                scores = scores / selected_probabilities.sum().clamp_min(1e-12)

            else:
                top_k = max(1, min(int(top_k), len(self.classes)))

                scores, indices = torch.topk(
                    probabilities,
                    top_k
                )

        predictions = []

        for score, index in zip(scores.tolist(), indices.tolist()):

            class_name = self.classes[index]

            if "__" not in class_name:
                raise ValueError(
                    f"Invalid class name in checkpoint: {class_name}"
                )

            crop, disease = class_name.split("__", 1)

            predictions.append({
                "crop": crop,
                "disease": disease,
                "class": class_name,
                "confidence": round(score * 100, 2)
            })

        best = predictions[0]

        return {
            "success": True,
            "crop": best["crop"],
            "disease": best["disease"],
            "confidence": best["confidence"],
            "top_predictions": predictions,
            "crop_probabilities": crop_probabilities,
            "quality": quality
        }

