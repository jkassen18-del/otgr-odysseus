#!/usr/bin/env python3
"""Create a deterministic, duration-balanced GitHub Actions shard matrix.

Input test targets are opaque strings; the consuming test runner decides how to
interpret them. Durations are optional JSON: {"tests/example.py": 12.5, ...}.
Unknown durations are assigned a conservative default of the median known
duration (or 1 second when no history exists).
"""
from __future__ import annotations

import argparse
import json
import statistics
import sys
from pathlib import Path


def plan_shards(tests: list[str], count: int, durations: dict[str, float]) -> list[dict]:
    if count < 1:
        raise ValueError("shard count must be at least 1")
    if len(set(tests)) != len(tests):
        raise ValueError("test targets must be unique")
    if not tests:
        return [{"shard": number, "tests": []} for number in range(1, count + 1)]

    known = [float(value) for value in durations.values() if float(value) > 0]
    default_duration = statistics.median(known) if known else 1.0
    weights = {test: max(0.001, float(durations.get(test, default_duration))) for test in tests}
    buckets: list[list[str]] = [[] for _ in range(count)]
    totals = [0.0] * count

    # Longest-processing-time-first gives a useful deterministic approximation
    # without requiring a service or historical database.
    for test in sorted(tests, key=lambda item: (-weights[item], item)):
        target = min(range(count), key=lambda index: (totals[index], index))
        buckets[target].append(test)
        totals[target] += weights[test]

    return [
        {"shard": index + 1, "tests": sorted(bucket), "estimated_seconds": round(totals[index], 3)}
        for index, bucket in enumerate(buckets)
    ]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--shards", type=int, required=True)
    parser.add_argument("--tests-json", default="[]", help="JSON array of test target strings")
    parser.add_argument("--durations", help="Optional JSON object mapping test target to seconds")
    args = parser.parse_args()

    try:
        tests = json.loads(args.tests_json)
        if not isinstance(tests, list) or not all(isinstance(item, str) and item for item in tests):
            raise ValueError("--tests-json must be a JSON array of non-empty strings")
        durations = json.loads(Path(args.durations).read_text(encoding="utf-8")) if args.durations else {}
        if not isinstance(durations, dict):
            raise ValueError("durations file must contain a JSON object")
        matrix = plan_shards(tests, args.shards, durations)
    except (OSError, json.JSONDecodeError, TypeError, ValueError) as error:
        print(f"Shard planning failed: {error}", file=sys.stderr)
        return 2

    print(f"matrix={json.dumps(matrix, separators=(',', ':'))}")
    print(f"shard_count={args.shards}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
