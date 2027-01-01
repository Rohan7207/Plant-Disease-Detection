import csv
from collections import Counter
from pathlib import Path

import torch
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
)
from torch.utils.data import DataLoader

try:
    from .dataset import PROJECT_ROOT, PlantDiseaseDataset, eval_transform
    from .model import PlantDiseaseModel
except ImportError:
    # Support direct execution: python server/ai/evaluate_curated_23.py
    from dataset import PROJECT_ROOT, PlantDiseaseDataset, eval_transform
    from model import PlantDiseaseModel


CHECKPOINT_PATH = (
    PROJECT_ROOT / "server" / "ai" / "mobilenetv2_curated_23_best.pth"
)
CLASSIFICATION_REPORT_PATH = (
    PROJECT_ROOT / "datasets" / "metadata" / "curated_23_test_classification_report.csv"
)
CONFUSION_MATRIX_PATH = (
    PROJECT_ROOT / "datasets" / "metadata" / "curated_23_test_confusion_matrix.csv"
)

NUM_CLASSES = 23
BATCH_SIZE = 16
DEVICE = torch.device("cpu")


def load_checkpoint():
    if not CHECKPOINT_PATH.is_file():
        raise FileNotFoundError(f"Demo checkpoint not found: {CHECKPOINT_PATH}")

    checkpoint = torch.load(
        CHECKPOINT_PATH,
        map_location=DEVICE,
        weights_only=True,
    )
    classes = checkpoint.get("classes")
    if not isinstance(classes, list) or len(classes) != NUM_CLASSES:
        raise ValueError(
            f"Checkpoint must contain exactly {NUM_CLASSES} ordered classes"
        )
    if len(set(classes)) != NUM_CLASSES:
        raise ValueError("Checkpoint class list contains duplicate entries")

    expected_mapping = {
        class_name: index for index, class_name in enumerate(classes)
    }
    if checkpoint.get("class_to_idx") != expected_mapping:
        raise ValueError("Checkpoint class_to_idx does not match its ordered classes")

    model_version = checkpoint.get("model_version")
    if not isinstance(model_version, str) or not model_version:
        raise ValueError("Checkpoint is missing its model_version")

    return checkpoint, classes, model_version


def make_report_rows(
    classes,
    report,
    sample_count,
    accuracy,
    correct,
    incorrect,
    model_version,
):
    rows = []
    for class_name in classes:
        metrics = report[class_name]
        rows.append({
            "Metric": "per_class",
            "Class": class_name,
            "Precision": metrics["precision"],
            "Recall": metrics["recall"],
            "F1": metrics["f1-score"],
            "Support": int(metrics["support"]),
            "Value": "",
        })

    for key, label in (("macro avg", "macro_avg"), ("weighted avg", "weighted_avg")):
        metrics = report[key]
        rows.append({
            "Metric": label,
            "Class": "",
            "Precision": metrics["precision"],
            "Recall": metrics["recall"],
            "F1": metrics["f1-score"],
            "Support": int(metrics["support"]),
            "Value": "",
        })

    rows.extend([
        {
            "Metric": "overall_accuracy",
            "Class": "",
            "Precision": "",
            "Recall": "",
            "F1": "",
            "Support": sample_count,
            "Value": accuracy,
        },
        {
            "Metric": "correct_predictions",
            "Class": "",
            "Precision": "",
            "Recall": "",
            "F1": "",
            "Support": "",
            "Value": correct,
        },
        {
            "Metric": "incorrect_predictions",
            "Class": "",
            "Precision": "",
            "Recall": "",
            "F1": "",
            "Support": "",
            "Value": incorrect,
        },
        {
            "Metric": "test_sample_count",
            "Class": "",
            "Precision": "",
            "Recall": "",
            "F1": "",
            "Support": "",
            "Value": sample_count,
        },
        {
            "Metric": "checkpoint_version",
            "Class": "",
            "Precision": "",
            "Recall": "",
            "F1": "",
            "Support": "",
            "Value": model_version,
        },
    ])
    return rows


def save_classification_report(rows):
    CLASSIFICATION_REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with CLASSIFICATION_REPORT_PATH.open(
        "w", encoding="utf-8", newline=""
    ) as report_file:
        writer = csv.DictWriter(
            report_file,
            fieldnames=[
                "Metric",
                "Class",
                "Precision",
                "Recall",
                "F1",
                "Support",
                "Value",
            ],
        )
        writer.writeheader()
        writer.writerows(rows)


def save_confusion_matrix(classes, matrix):
    CONFUSION_MATRIX_PATH.parent.mkdir(parents=True, exist_ok=True)
    with CONFUSION_MATRIX_PATH.open(
        "w", encoding="utf-8", newline=""
    ) as matrix_file:
        writer = csv.writer(matrix_file)
        writer.writerow(["True \\ Predicted", *classes])
        for class_name, row in zip(classes, matrix):
            writer.writerow([class_name, *row.tolist()])


def main():
    checkpoint, classes, model_version = load_checkpoint()
    dataset = PlantDiseaseDataset(
        split="test",
        transform=eval_transform,
        class_names=classes,
    )

    expected_mapping = {
        class_name: index for index, class_name in enumerate(classes)
    }
    if dataset.classes != classes or dataset.class_to_idx != expected_mapping:
        raise RuntimeError("Test dataset class mapping differs from checkpoint order")

    test_counts = Counter(row["Class"] for row in dataset.samples)
    missing_classes = [class_name for class_name in classes if test_counts[class_name] == 0]
    if missing_classes:
        raise RuntimeError(
            f"Test split is missing checkpoint classes: {missing_classes}"
        )

    loader = DataLoader(
        dataset,
        batch_size=BATCH_SIZE,
        shuffle=False,
        num_workers=0,
    )

    model = PlantDiseaseModel(num_classes=NUM_CLASSES, pretrained=False)
    model.load_state_dict(checkpoint["model_state_dict"], strict=True)
    if model.model.classifier[1].out_features != NUM_CLASSES:
        raise RuntimeError("Checkpoint model classifier does not have 23 outputs")
    model.to(DEVICE)
    model.eval()

    y_true = []
    y_pred = []
    print("Evaluating the demo checkpoint on the test split exactly once...")
    print("Checkpoint version:", model_version)
    print("Test samples:", len(dataset))

    with torch.inference_mode():
        for batch_index, (images, labels) in enumerate(loader, start=1):
            outputs = model(images.to(DEVICE))
            predictions = outputs.argmax(dim=1)
            y_true.extend(labels.tolist())
            y_pred.extend(predictions.tolist())

            if batch_index % 25 == 0 or batch_index == len(loader):
                processed = min(batch_index * BATCH_SIZE, len(dataset))
                print(f"Processed {processed}/{len(dataset)} test samples")

    sample_count = len(dataset)
    if len(y_true) != sample_count or len(y_pred) != sample_count:
        raise RuntimeError(
            f"Expected exactly {sample_count} predictions; got "
            f"{len(y_true)} labels and {len(y_pred)} predictions"
        )

    support = Counter(y_true)
    missing_label_indices = [
        index for index in range(NUM_CLASSES) if support[index] == 0
    ]
    if missing_label_indices:
        missing_names = [classes[index] for index in missing_label_indices]
        raise RuntimeError(
            f"Evaluated test data is missing checkpoint classes: {missing_names}"
        )

    accuracy = accuracy_score(y_true, y_pred)
    report = classification_report(
        y_true,
        y_pred,
        labels=list(range(NUM_CLASSES)),
        target_names=classes,
        output_dict=True,
        zero_division=0,
    )
    correct = sum(actual == predicted for actual, predicted in zip(y_true, y_pred))
    incorrect = sample_count - correct
    matrix = confusion_matrix(
        y_true,
        y_pred,
        labels=list(range(NUM_CLASSES)),
    )

    report_rows = make_report_rows(
        classes,
        report,
        sample_count,
        accuracy,
        correct,
        incorrect,
        model_version,
    )
    save_classification_report(report_rows)
    save_confusion_matrix(classes, matrix)

    print("\n========== DEMO 23-CLASS TEST RESULTS ==========")
    print("Checkpoint version:", model_version)
    print("Test sample count:", sample_count)
    print(f"Accuracy: {accuracy:.4%}")
    print(
        "Macro precision/recall/F1: "
        f"{report['macro avg']['precision']:.4f} / "
        f"{report['macro avg']['recall']:.4f} / "
        f"{report['macro avg']['f1-score']:.4f}"
    )
    print(
        "Weighted precision/recall/F1: "
        f"{report['weighted avg']['precision']:.4f} / "
        f"{report['weighted avg']['recall']:.4f} / "
        f"{report['weighted avg']['f1-score']:.4f}"
    )
    print("Correct predictions:", correct)
    print("Incorrect predictions:", incorrect)
    print("\nPer-class metrics:")
    print(classification_report(
        y_true,
        y_pred,
        labels=list(range(NUM_CLASSES)),
        target_names=classes,
        digits=4,
        zero_division=0,
    ))
    print("Classification report saved to:", CLASSIFICATION_REPORT_PATH)
    print("Confusion matrix saved to:", CONFUSION_MATRIX_PATH)
    print("Test metrics were not used for checkpoint selection.")


if __name__ == "__main__":
    main()
