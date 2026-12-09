
import csv
import random
from pathlib import Path
from collections import defaultdict

from server.ai.predict import PlantDiseasePredictor


# Project root
ROOT = Path(__file__).resolve().parents[2]

MANIFEST_PATH = (
    ROOT / "datasets" / "metadata" / "master_image_manifest.csv"
)

OUTPUT_PATH = (
    ROOT / "datasets" / "metadata"
    / "phase2_live_sample_evaluation.csv"
)

DATASETS = ["PlantSeg", "RiceSeg", "Cotton", "Chilli"]

IMAGES_PER_DATASET = 4
RANDOM_SEED = 42


def load_test_records():

    records = []

    with MANIFEST_PATH.open(
        "r",
        encoding="utf-8-sig",
        newline=""
    ) as file:

        reader = csv.DictReader(file)

        for row in reader:

            if (
                row["Split"] == "test"
                and row["Dedup_Action"] == "KEEP"
                and row["Classification_Action"] == "KEEP"
            ):

                image_path = ROOT / row["Image"]

                if image_path.exists():
                    row["absolute_image_path"] = image_path
                    records.append(row)

    return records


def select_sample(records):

    random.seed(RANDOM_SEED)

    grouped = defaultdict(list)

    for row in records:
        grouped[row["Dataset"]].append(row)

    selected = []

    for dataset in DATASETS:

        dataset_records = grouped[dataset]

        classes = sorted({
            row["Class"]
            for row in dataset_records
        })

        if len(classes) < IMAGES_PER_DATASET:
            raise RuntimeError(
                f"Not enough classes in {dataset}"
            )

        chosen_classes = random.sample(
            classes,
            IMAGES_PER_DATASET
        )

        for class_name in chosen_classes:

            candidates = [
                row for row in dataset_records
                if row["Class"] == class_name
            ]

            selected.append(random.choice(candidates))

    return selected


def main():

    print("Loading test manifest...")

    records = load_test_records()

    print(f"Eligible test images: {len(records)}")

    sample = select_sample(records)

    print(f"Selected images: {len(sample)}")

    print("\nLoading MobileNetV2 checkpoint...")

    predictor = PlantDiseasePredictor()

    results = []

    for index, row in enumerate(sample, start=1):

        image_path = row["absolute_image_path"]

        print(
            f"\n[{index}/{len(sample)}] "
            f"{row['Dataset']} | {row['Class']}"
        )

        try:

            prediction = predictor.predict(image_path)

            if prediction["success"]:

                predicted_class = (
                    prediction["top_predictions"][0]["class"]
                )

                confidence = prediction["confidence"]

                top3 = " ; ".join(
                    f"{item['class']} ({item['confidence']}%)"
                    for item in prediction["top_predictions"]
                )

                correct = predicted_class == row["Class"]

                status = "SUCCESS"

            else:

                predicted_class = ""
                confidence = ""
                top3 = ""
                correct = False
                status = "QUALITY_REJECTED"

            print(f"Actual:    {row['Class']}")
            print(f"Predicted: {predicted_class}")
            print(f"Confidence: {confidence}")
            print(f"Correct:   {correct}")

            results.append({
                "dataset": row["Dataset"],
                "actual_crop": row["Crop"],
                "actual_disease": row["Disease"],
                "actual_class": row["Class"],
                "image": row["Image"],
                "predicted_class": predicted_class,
                "confidence": confidence,
                "top3_predictions": top3,
                "correct": correct,
                "status": status
            })

        except Exception as error:

            print(f"ERROR: {error}")

            results.append({
                "dataset": row["Dataset"],
                "actual_crop": row["Crop"],
                "actual_disease": row["Disease"],
                "actual_class": row["Class"],
                "image": row["Image"],
                "predicted_class": "",
                "confidence": "",
                "top3_predictions": "",
                "correct": False,
                "status": f"ERROR: {error}"
            })

    fieldnames = [
        "dataset",
        "actual_crop",
        "actual_disease",
        "actual_class",
        "image",
        "predicted_class",
        "confidence",
        "top3_predictions",
        "correct",
        "status"
    ]

    with OUTPUT_PATH.open(
        "w",
        encoding="utf-8",
        newline=""
    ) as file:

        writer = csv.DictWriter(
            file,
            fieldnames=fieldnames
        )

        writer.writeheader()
        writer.writerows(results)

    successful = [
        row for row in results
        if row["status"] == "SUCCESS"
    ]

    correct_count = sum(
        row["correct"] for row in successful
    )

    print("\n========== EVALUATION SUMMARY ==========")

    print(f"Selected images: {len(results)}")
    print(f"Successful predictions: {len(successful)}")
    print(f"Correct predictions: {correct_count}")

    if successful:
        accuracy = correct_count / len(successful) * 100
        print(f"Sample accuracy: {accuracy:.2f}%")

    print(f"\nResults saved to:\n{OUTPUT_PATH}")


if __name__ == "__main__":
    main()
