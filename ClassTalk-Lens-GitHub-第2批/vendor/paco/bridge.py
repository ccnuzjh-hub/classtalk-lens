"""Evaluate ClassTalk label pairs with the original PACO single-label evaluator.

Input and output are JSON over stdin/stdout. No transcript text or API key is used.
PACO source: src/evaluator.py, MIT copyright 2026 MMendikow.
"""
import json
import sys

import pandas as pd
from src.evaluator import compute_metrics_singlelabel


def main():
    request = json.load(sys.stdin)
    if request.get("mode") == "classify":
        from src.llm_client import LLMClient

        model = request["model"]
        batch_size = int(request.get("batchSize", 3))
        if batch_size < 1 or batch_size > 20:
            raise ValueError("batchSize must be between 1 and 20")
        client = LLMClient(model=model, temperature=0.0, model_role="You are a careful classroom discourse coder.")
        groups = []
        for group in request["groups"]:
            predictions = []
            for start in range(0, len(group["items"]), batch_size):
                batch = group["items"][start:start + batch_size]
                result, _ = client.classify_batch(
                    group["promptTemplate"], batch,
                    allow_multilabel=False,
                    label_universe=[*group["labels"], "n/a"],
                    include_explanation=True,
                )
                predictions.extend(result)
            groups.append({"groupId": group["groupId"], "predictions": predictions})
        json.dump({"engine": "paco_native_batch_v1", "groups": groups}, sys.stdout, ensure_ascii=False)
        return
    results = []
    for dimension in request["dimensions"]:
        pairs = dimension["pairs"]
        labels = dimension["labels"]
        gold = pd.DataFrame(
            [{"id": item["id"], "labels": [item["gold"]]} for item in pairs]
        )
        pred = pd.DataFrame(
            [{"id": item["id"], "labels": [item["predicted"]]} for item in pairs]
        )
        metrics = compute_metrics_singlelabel(gold, pred, labels) if pairs else None
        results.append({"dimensionId": dimension["dimensionId"], "metrics": metrics})
    json.dump({"engine": "paco_native_singlelabel_v1", "dimensions": results}, sys.stdout)


if __name__ == "__main__":
    main()
