import csv
import copy
import json
import random
import time
from collections import Counter
from pathlib import Path

import torch
import torch.nn as nn
from torch.utils.data import DataLoader

try:
    from .dataset import MANIFEST_PATH, PlantDiseaseDataset
    from .model import PlantDiseaseModel
except ImportError:
    # Support direct execution: python server/ai/train_curated_23.py
    from dataset import MANIFEST_PATH, PlantDiseaseDataset
    from model import PlantDiseaseModel


PROJECT_ROOT = Path(__file__).resolve().parents[2]
PHASE2_CHECKPOINT = PROJECT_ROOT / "server" / "ai" / "mobilenetv2_phase2_best.pth"
DEMO_CHECKPOINT = PROJECT_ROOT / "server" / "ai" / "mobilenetv2_curated_23_best.pth"
CLASS_LIST_PATH = PROJECT_ROOT / "datasets" / "metadata" / "curated_23_classes.json"
SPLIT_COUNTS_PATH = PROJECT_ROOT / "datasets" / "metadata" / "curated_23_split_counts.csv"
HISTORY_PATH = PROJECT_ROOT / "datasets" / "metadata" / "curated_23_training_history.csv"
VALIDATION_METRICS_PATH = (
    PROJECT_ROOT / "datasets" / "metadata" / "curated_23_validation_metrics.csv"
)

NUM_CLASSES = 23
MIN_TRAIN_IMAGES_PER_CLASS = 100
BATCH_SIZE = 16
WARMUP_EPOCHS = 1
FINETUNE_EPOCHS = 5
UNFREEZE_FROM = 15
WARMUP_CLASSIFIER_LR = 0.0005
FEATURES_LR = 0.00001
FINETUNE_CLASSIFIER_LR = 0.0001
DEVICE = torch.device("cpu")
MODEL_VERSION = "mobilenetv2_curated_23_v1"
SEED = 42


def select_classes_from_training_rows(
    manifest_path=MANIFEST_PATH,
    min_train_images=MIN_TRAIN_IMAGES_PER_CLASS,
):
    """Select classes using retained training rows only; return one fixed order."""
    train_counts = Counter()

    with Path(manifest_path).open(
        "r", encoding="utf-8-sig", newline=""
    ) as manifest_file:
        for row in csv.DictReader(manifest_file):
            if (
                row["Classification_Action"] == "KEEP"
                and row["Split"] == "train"
            ):
                train_counts[row["Class"]] += 1

    classes = sorted(
        class_name
        for class_name, count in train_counts.items()
        if count >= min_train_images
    )

    if len(classes) != NUM_CLASSES:
        raise RuntimeError(
            f"Expected {NUM_CLASSES} classes with at least "
            f"{min_train_images} training images; found {len(classes)}: {classes}"
        )

    return classes


def build_and_validate_datasets(classes):
    """Build every split with the same ordered classes and validate coverage."""
    datasets = {
        split: PlantDiseaseDataset(split=split, class_names=classes)
        for split in ("train", "val", "test")
    }

    reference_mapping = datasets["train"].class_to_idx
    for split, dataset in datasets.items():
        if dataset.classes != classes:
            raise RuntimeError(f"{split} class ordering differs from the allowlist")
        if dataset.class_to_idx != reference_mapping:
            raise RuntimeError(f"{split} class_to_idx differs from the train mapping")

        counts = Counter(row["Class"] for row in dataset.samples)
        missing_classes = [name for name in classes if counts[name] == 0]
        if missing_classes:
            raise RuntimeError(
                f"{split} split is missing selected classes: {missing_classes}"
            )

    train_counts = Counter(row["Class"] for row in datasets["train"].samples)
    under_threshold = {
        name: train_counts[name]
        for name in classes
        if train_counts[name] < MIN_TRAIN_IMAGES_PER_CLASS
    }
    if under_threshold:
        raise RuntimeError(
            "Selected classes do not meet the training-image threshold: "
            f"{under_threshold}"
        )

    return datasets


def get_split_counts(datasets, classes):
    return {
        class_name: {
            split: Counter(row["Class"] for row in dataset.samples)[class_name]
            for split, dataset in datasets.items()
        }
        for class_name in classes
    }


def save_class_and_split_reports(classes, class_counts):
    CLASS_LIST_PATH.parent.mkdir(parents=True, exist_ok=True)
    with CLASS_LIST_PATH.open("w", encoding="utf-8") as output_file:
        json.dump(
            {
                "minimum_training_images_per_class": MIN_TRAIN_IMAGES_PER_CLASS,
                "selection_split": "train",
                "classes": classes,
            },
            output_file,
            indent=2,
        )
        output_file.write("\n")

    with SPLIT_COUNTS_PATH.open(
        "w", encoding="utf-8", newline=""
    ) as output_file:
        writer = csv.DictWriter(
            output_file,
            fieldnames=["Class", "Train", "Val", "Test"],
        )
        writer.writeheader()
        for class_name in classes:
            writer.writerow({
                "Class": class_name,
                "Train": class_counts[class_name]["train"],
                "Val": class_counts[class_name]["val"],
                "Test": class_counts[class_name]["test"],
            })


def build_model_from_phase2(checkpoint_path, classes):
    """Load all compatible Phase 2 feature state, never its old classifier."""
    assert len(classes) == NUM_CLASSES
    assert all(left < right for left, right in zip(classes, classes[1:]))

    checkpoint = torch.load(
        checkpoint_path,
        map_location=DEVICE,
        weights_only=True,
    )
    source_state = checkpoint.get("model_state_dict")
    if not isinstance(source_state, dict):
        raise RuntimeError("Phase 2 checkpoint has no model_state_dict")

    # pretrained=False avoids unnecessary ImageNet initialization/download: the
    # complete MobileNetV2 feature state is supplied by the Phase 2 checkpoint.
    model = PlantDiseaseModel(num_classes=NUM_CLASSES, pretrained=False).to(DEVICE)
    destination_state = model.state_dict()

    expected_feature_keys = {
        key for key in destination_state if key.startswith("model.features.")
    }
    source_feature_keys = {
        key for key in source_state if key.startswith("model.features.")
    }
    missing_feature_keys = expected_feature_keys - source_feature_keys
    extra_feature_keys = source_feature_keys - expected_feature_keys
    shape_mismatches = {
        key: (tuple(source_state[key].shape), tuple(destination_state[key].shape))
        for key in expected_feature_keys & source_feature_keys
        if source_state[key].shape != destination_state[key].shape
    }
    if missing_feature_keys or extra_feature_keys or shape_mismatches:
        raise RuntimeError(
            "Phase 2 feature state is incompatible: "
            f"missing={sorted(missing_feature_keys)}, "
            f"extra={sorted(extra_feature_keys)}, "
            f"shape_mismatches={shape_mismatches}"
        )

    feature_state = {
        key: source_state[key]
        for key in expected_feature_keys
    }
    incompatible = model.load_state_dict(feature_state, strict=False)
    expected_fresh_head_keys = {
        key for key in destination_state
        if key.startswith("model.classifier.1.")
    }
    if set(incompatible.missing_keys) != expected_fresh_head_keys:
        raise RuntimeError(
            "Unexpected missing model state after feature transfer: "
            f"{incompatible.missing_keys}"
        )
    if incompatible.unexpected_keys:
        raise RuntimeError(
            f"Unexpected keys while loading feature state: "
            f"{incompatible.unexpected_keys}"
        )

    output_features = model.model.classifier[1].out_features
    assert output_features == NUM_CLASSES
    assert len(classes) == NUM_CLASSES
    if output_features != len(classes):
        raise RuntimeError(
            f"Classifier outputs {output_features} classes but allowlist has "
            f"{len(classes)}"
        )

    return model, len(feature_state)


def set_trainable_phase(model, fine_tuning):
    for parameter in model.model.features.parameters():
        parameter.requires_grad = False
    for parameter in model.model.classifier.parameters():
        parameter.requires_grad = True

    if fine_tuning:
        for block in model.model.features[UNFREEZE_FROM:]:
            for parameter in block.parameters():
                parameter.requires_grad = True


def save_csv(path, fieldnames, rows):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    with Path(path).open("w", encoding="utf-8", newline="") as output_file:
        writer = csv.DictWriter(output_file, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def set_reproducibility_seed(seed=SEED):
    random.seed(seed)
    torch.manual_seed(seed)


def run_training_preflight(model, optimizer, criterion, train_loader):
    """Exercise one warm-up update, then restore all training state and RNGs."""
    model_state = {
        name: tensor.detach().clone()
        for name, tensor in model.state_dict().items()
    }
    optimizer_state = copy.deepcopy(optimizer.state_dict())
    module_modes = [(module, module.training) for module in model.modules()]
    python_rng_state = random.getstate()
    torch_rng_state = torch.get_rng_state()
    loader_generator = train_loader.generator
    loader_rng_state = (
        loader_generator.get_state()
        if loader_generator is not None
        else None
    )

    frozen_bn_stats = []
    for block in model.model.features:
        for module in block.modules():
            if isinstance(module, nn.modules.batchnorm._BatchNorm):
                for name in ("running_mean", "running_var", "num_batches_tracked"):
                    value = getattr(module, name, None)
                    if value is not None:
                        frozen_bn_stats.append((value, value.detach().clone()))

    checks = {}
    try:
        set_trainable_phase(model, fine_tuning=False)
        model.train()
        model.model.features.eval()
        optimizer.zero_grad(set_to_none=True)

        images, labels = next(iter(train_loader))
        images = images.to(DEVICE)
        labels = labels.to(DEVICE)
        outputs = model(images)
        checks["output_shape"] = tuple(outputs.shape) == (images.size(0), NUM_CLASSES)
        if not checks["output_shape"]:
            raise RuntimeError(
                f"Preflight expected output shape {(images.size(0), NUM_CLASSES)}, "
                f"got {tuple(outputs.shape)}"
            )

        loss = criterion(outputs, labels)
        checks["finite_loss"] = bool(torch.isfinite(loss).item())
        if not checks["finite_loss"]:
            raise RuntimeError("Preflight loss is not finite")

        loss.backward()
        classifier_parameters = list(model.model.classifier.parameters())
        checks["classifier_gradients"] = bool(classifier_parameters) and all(
            parameter.grad is not None for parameter in classifier_parameters
        )
        frozen_feature_parameters = list(model.model.features.parameters())
        checks["frozen_features_have_no_gradients"] = all(
            parameter.grad is None for parameter in frozen_feature_parameters
        )
        if not checks["classifier_gradients"]:
            raise RuntimeError("Preflight did not produce classifier gradients")
        if not checks["frozen_features_have_no_gradients"]:
            raise RuntimeError("Frozen feature blocks unexpectedly received gradients")

        optimizer.step()
        checks["optimizer_step"] = True
        checks["frozen_batchnorm_stats_unchanged"] = all(
            torch.equal(value, before) for value, before in frozen_bn_stats
        )
        if not checks["frozen_batchnorm_stats_unchanged"]:
            raise RuntimeError("Frozen BatchNorm running statistics changed")
    finally:
        model.load_state_dict(model_state)
        optimizer.load_state_dict(optimizer_state)
        optimizer.zero_grad(set_to_none=True)
        for module, was_training in module_modes:
            module.training = was_training
        random.setstate(python_rng_state)
        torch.set_rng_state(torch_rng_state)
        if loader_generator is not None and loader_rng_state is not None:
            loader_generator.set_state(loader_rng_state)

    print("Preflight checks:")
    for check_name, passed in checks.items():
        print(f"  {'PASS' if passed else 'FAIL'}: {check_name}")
    if not all(checks.values()):
        raise RuntimeError(f"Training preflight failed: {checks}")
    return checks


def run_training():
    set_reproducibility_seed(SEED)
    print("Selecting demo classes from retained training rows...")
    classes = select_classes_from_training_rows()
    assert len(classes) == NUM_CLASSES
    datasets = build_and_validate_datasets(classes)
    class_counts = get_split_counts(datasets, classes)

    print("\nPer-class image counts (manifest rows):")
    print(f"{'Class':48} {'Train':>7} {'Val':>7} {'Test':>7}")
    for class_name in classes:
        counts = class_counts[class_name]
        print(
            f"{class_name:48} {counts['train']:7d} "
            f"{counts['val']:7d} {counts['test']:7d}"
        )
    print("\nDataset sizes:", {
        split: len(dataset) for split, dataset in datasets.items()
    })
    print("Verified identical ordered class mappings across all splits.")

    save_class_and_split_reports(classes, class_counts)

    train_generator = torch.Generator()
    train_generator.manual_seed(SEED)
    train_loader = DataLoader(
        datasets["train"],
        batch_size=BATCH_SIZE,
        shuffle=True,
        num_workers=0,
        generator=train_generator,
    )
    val_loader = DataLoader(
        datasets["val"],
        batch_size=BATCH_SIZE,
        shuffle=False,
        num_workers=0,
    )

    model, transferred_feature_tensors = build_model_from_phase2(
        PHASE2_CHECKPOINT,
        classes,
    )
    print(
        f"Transferred {transferred_feature_tensors} MobileNetV2 feature "
        "parameters/buffers; the classifier was freshly initialized."
    )

    train_counts = Counter(
        row["Class"] for row in datasets["train"].samples
    )
    counts_tensor = torch.tensor(
        [train_counts[class_name] for class_name in classes],
        dtype=torch.float32,
    )
    class_weights = 1.0 / torch.sqrt(counts_tensor)
    class_weights = class_weights / class_weights.mean()
    class_weights = class_weights.to(DEVICE)
    criterion = nn.CrossEntropyLoss(weight=class_weights)

    feature_parameters = list(model.model.features.parameters())
    classifier_parameters = list(model.model.classifier.parameters())
    optimizer = torch.optim.Adam([
        {"params": feature_parameters, "lr": FEATURES_LR},
        {"params": classifier_parameters, "lr": WARMUP_CLASSIFIER_LR},
    ])

    optimizer.param_groups[0]["lr"] = 0.0
    run_training_preflight(model, optimizer, criterion, train_loader)

    history = []
    validation_metrics = []
    best_validation_loss = float("inf")
    total_epochs = WARMUP_EPOCHS + FINETUNE_EPOCHS

    for epoch_index in range(total_epochs):
        epoch_started = time.perf_counter()
        fine_tuning = epoch_index >= WARMUP_EPOCHS
        set_trainable_phase(model, fine_tuning=fine_tuning)
        optimizer.param_groups[0]["lr"] = FEATURES_LR if fine_tuning else 0.0
        optimizer.param_groups[1]["lr"] = (
            FINETUNE_CLASSIFIER_LR if fine_tuning else WARMUP_CLASSIFIER_LR
        )

        model.train()
        frozen_feature_count = UNFREEZE_FROM if fine_tuning else len(
            model.model.features
        )
        model.model.features[:frozen_feature_count].eval()

        train_loss = 0.0
        train_correct = 0
        train_total = 0
        for images, labels in train_loader:
            images = images.to(DEVICE)
            labels = labels.to(DEVICE)

            optimizer.zero_grad()
            outputs = model(images)
            loss = criterion(outputs, labels)
            loss.backward()
            optimizer.step()

            train_loss += loss.item()
            train_correct += (outputs.argmax(dim=1) == labels).sum().item()
            train_total += labels.size(0)

        train_loss /= len(train_loader)
        train_accuracy = 100 * train_correct / train_total

        model.eval()
        validation_loss = 0.0
        validation_correct = 0
        validation_total = 0
        with torch.no_grad():
            for images, labels in val_loader:
                images = images.to(DEVICE)
                labels = labels.to(DEVICE)
                outputs = model(images)
                loss = criterion(outputs, labels)

                validation_loss += loss.item()
                validation_correct += (
                    outputs.argmax(dim=1) == labels
                ).sum().item()
                validation_total += labels.size(0)

        validation_loss /= len(val_loader)
        validation_accuracy = 100 * validation_correct / validation_total
        stage = "fine_tune" if fine_tuning else "head_warmup"

        history_row = {
            "Epoch": epoch_index + 1,
            "Stage": stage,
            "Train_Loss": train_loss,
            "Train_Accuracy": train_accuracy,
        }
        validation_row = {
            "Epoch": epoch_index + 1,
            "Stage": stage,
            "Validation_Loss": validation_loss,
            "Validation_Accuracy": validation_accuracy,
            "Selected_Best": False,
        }

        if validation_loss < best_validation_loss:
            best_validation_loss = validation_loss
            validation_row["Selected_Best"] = True
            training_config = {
                "minimum_training_images_per_class": MIN_TRAIN_IMAGES_PER_CLASS,
                "selection_split": "train",
                "batch_size": BATCH_SIZE,
                "warmup_epochs": WARMUP_EPOCHS,
                "warmup_classifier_lr": WARMUP_CLASSIFIER_LR,
                "fine_tuning_epochs": FINETUNE_EPOCHS,
                "unfreeze_feature_blocks_from": UNFREEZE_FROM,
                "feature_lr": FEATURES_LR,
                "fine_tuning_classifier_lr": FINETUNE_CLASSIFIER_LR,
                "seed": SEED,
                "optimizer": "Adam",
                "loss": "weighted CrossEntropyLoss",
                "checkpoint_selection": "minimum validation loss",
            }
            DEMO_CHECKPOINT.parent.mkdir(parents=True, exist_ok=True)
            torch.save({
                "model_state_dict": model.state_dict(),
                "classes": classes,
                "class_to_idx": datasets["train"].class_to_idx,
                "model_version": MODEL_VERSION,
                "epoch": epoch_index + 1,
                "validation_loss": validation_loss,
                "validation_accuracy": validation_accuracy,
                "initialization_source": str(PHASE2_CHECKPOINT),
                "training_config": training_config,
            }, DEMO_CHECKPOINT)
            print(f"Saved best demo checkpoint: {DEMO_CHECKPOINT}")

        epoch_duration = time.perf_counter() - epoch_started
        history_row["Epoch_Duration_Seconds"] = epoch_duration
        validation_row["Epoch_Duration_Seconds"] = epoch_duration
        history.append(history_row)
        validation_metrics.append(validation_row)

        print(
            f"Epoch {epoch_index + 1}/{total_epochs} ({stage}) | "
            f"train loss={train_loss:.4f}, accuracy={train_accuracy:.2f}% | "
            f"val loss={validation_loss:.4f}, "
            f"accuracy={validation_accuracy:.2f}% | "
            f"duration={epoch_duration:.1f}s"
        )

    save_csv(
        HISTORY_PATH,
        [
            "Epoch",
            "Stage",
            "Train_Loss",
            "Train_Accuracy",
            "Epoch_Duration_Seconds",
        ],
        history,
    )
    save_csv(
        VALIDATION_METRICS_PATH,
        [
            "Epoch",
            "Stage",
            "Validation_Loss",
            "Validation_Accuracy",
            "Selected_Best",
            "Epoch_Duration_Seconds",
        ],
        validation_metrics,
    )
    print("Training history:", HISTORY_PATH)
    print("Validation metrics:", VALIDATION_METRICS_PATH)
    print("Ordered classes:", CLASS_LIST_PATH)
    print("Split counts:", SPLIT_COUNTS_PATH)
    print("Test split was not evaluated or used for checkpoint selection.")


if __name__ == "__main__":
    run_training()
