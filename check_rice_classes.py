
import csv
from collections import Counter

manifest = "datasets/metadata/master_image_manifest.csv"

with open(manifest, "r", encoding="utf-8-sig", newline="") as file:
    rows = list(csv.DictReader(file))

rice_rows = [
    row for row in rows
    if row["Crop"].lower() == "rice"
    and row["Classification_Action"] == "KEEP"
]

counts = Counter(
    (row["Dataset"], row["Class"], row["Split"])
    for row in rice_rows
)

classes = sorted({row["Class"] for row in rice_rows})

print("RICE CLASSES:")
for class_name in classes:
    print(f"\n{class_name}")

    for (dataset, cls, split), count in sorted(counts.items()):
        if cls == class_name:
            print(f"  {dataset} | {split}: {count}")
