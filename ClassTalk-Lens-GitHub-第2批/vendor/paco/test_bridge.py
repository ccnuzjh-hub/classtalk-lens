import io
import json
import unittest
from unittest.mock import patch

from bridge import main


class BridgeTest(unittest.TestCase):
    def test_classify_batches_and_preserves_ids_without_network(self):
        request = {
            "mode": "classify", "model": "test-model", "batchSize": 2,
            "groups": [{
                "groupId": "bloom", "promptTemplate": "Choose a label.",
                "labels": ["remember", "analyze"],
                "items": [{"id": "1", "text": "A"}, {"id": "2", "text": "B"}, {"id": "3", "text": "C"}],
            }],
        }
        output = io.StringIO()
        with patch("src.llm_client.LLMClient") as client, \
             patch("sys.stdin", io.StringIO(json.dumps(request))), \
             patch("sys.stdout", output):
            client.return_value.classify_batch.side_effect = [
                ([{"id": "1", "labels": ["remember"]}, {"id": "2", "labels": ["n/a"]}], ""),
                ([{"id": "3", "labels": ["analyze"]}], ""),
            ]
            main()
        result = json.loads(output.getvalue())
        self.assertEqual(result["engine"], "paco_native_batch_v1")
        self.assertEqual([item["id"] for item in result["groups"][0]["predictions"]], ["1", "2", "3"])
        self.assertEqual(client.return_value.classify_batch.call_count, 2)
        self.assertIn("n/a", client.return_value.classify_batch.call_args.kwargs["label_universe"])


if __name__ == "__main__":
    unittest.main()
