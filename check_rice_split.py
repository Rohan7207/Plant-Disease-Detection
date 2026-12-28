
import csv
from collections import Counter

manifest = "datasets/metadata/master_image_manifest.csv"

with open(manifest, "r", encoding="utf-8-sig", newline="") as file:
    rows = list(csv.DictReader(file))

test_rows = [
    row for row in rows
    if row["Dataset"] == "RiceSeg"
    and row["Split"].lower() == "test"
    and row["Classification_Action"] == "KEEP"
]

counts = Counter(row["Disease"] for row in test_rows)

print("RiceSeg independent test images:")
for disease, count in sorted(counts.items()):
    print(f"{disease}: {count}")

print("Total:", len(test_rows))
