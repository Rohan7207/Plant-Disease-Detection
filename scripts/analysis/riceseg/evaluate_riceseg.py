
import csv
from collections import defaultdict
from pathlib import Path

from server.ai.predict import PlantDiseasePredictor

MANIFEST = Path("datasets/metadata/master_image_manifest.csv")
OUTPUT = Path("datasets/metadata/riceseg_test_predictions.csv")

predictor = PlantDiseasePredictor()

with MANIFEST.open("r", encoding="utf-8-sig", newline="") as file:
    rows = list(csv.DictReader(file))

test_rows = [
    row for row in rows
    if row["Dataset"] == "RiceSeg"
    and row["Split"].lower() == "test"
    and row["Classification_Action"] == "KEEP"
]

results = []
stats = defaultdict(lambda: {"correct": 0, "total": 0})
confusion = defaultdict(int)
failed = 0

for i, row in enumerate(test_rows, 1):
    image_path = Path(row["Image"])
    expected = row["Class"]

    result = predictor.predict(image_path)

    if not result["success"]:
        failed += 1
        print(f"FAILED: {image_path.name} - {result['error']}")
        continue

    predicted = result["top_predictions"][0]["class"]
    correct = expected == predicted

    stats[expected]["total"] += 1
    stats[expected]["correct"] += int(correct)
    confusion[(expected, predicted)] += 1

    results.append({
        "image": str(image_path),
        "expected": expected,
        "predicted": predicted,
        "confidence": result["confidence"],
        "correct": correct
    })

    if i % 50 == 0:
        print(f"Processed {i}/{len(test_rows)} images")

OUTPUT.parent.mkdir(parents=True, exist_ok=True)

with OUTPUT.open("w", encoding="utf-8", newline="") as file:
    writer = csv.DictWriter(
        file,
        fieldnames=[
            "image", "expected", "predicted",
            "confidence", "correct"
        ]
    )
    writer.writeheader()
    writer.writerows(results)

correct_total = sum(v["correct"] for v in stats.values())
evaluated_total = sum(v["total"] for v in stats.values())

print("\n========== RICESEG TEST RESULTS ==========")

for disease, values in sorted(stats.items()):
    accuracy = values["correct"] / values["total"] * 100
    print(
        f"{disease}: {values['correct']}/{values['total']} "
        f"({accuracy:.2f}%)"
    )

print(f"\nOverall: {correct_total}/{evaluated_total}")

if evaluated_total:
    print(f"Accuracy: {correct_total / evaluated_total * 100:.2f}%")

print(f"Failed images: {failed}")

print("\n========== MISCLASSIFICATIONS ==========")

for (expected, predicted), count in sorted(confusion.items()):
    if expected != predicted:
        print(f"{expected} -> {predicted}: {count}")

print(f"\nSaved predictions to: {OUTPUT}")
