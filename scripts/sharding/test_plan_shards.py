import unittest

from plan_shards import plan_shards


class PlanShardsTests(unittest.TestCase):
    def test_assigns_every_test_once(self):
        tests = ["a", "b", "c", "d", "e"]
        shards = plan_shards(tests, 3, {})
        assigned = [test for shard in shards for test in shard["tests"]]
        self.assertCountEqual(assigned, tests)

    def test_balances_known_durations(self):
        shards = plan_shards(["slow", "medium", "fast"], 2, {
            "slow": 10, "medium": 6, "fast": 4,
        })
        totals = [shard["estimated_seconds"] for shard in shards]
        self.assertLessEqual(max(totals) - min(totals), 4)

    def test_unknown_duration_uses_median(self):
        shards = plan_shards(["known-a", "known-b", "unknown"], 2, {
            "known-a": 2, "known-b": 8,
        })
        assigned = [test for shard in shards for test in shard["tests"]]
        self.assertCountEqual(assigned, ["known-a", "known-b", "unknown"])

    def test_empty_suite_still_emits_requested_shards(self):
        self.assertEqual(len(plan_shards([], 4, {})), 4)

    def test_rejects_duplicate_targets(self):
        with self.assertRaises(ValueError):
            plan_shards(["same", "same"], 2, {})

    def test_rejects_invalid_shard_count(self):
        with self.assertRaises(ValueError):
            plan_shards(["a"], 0, {})


if __name__ == "__main__":
    unittest.main()
