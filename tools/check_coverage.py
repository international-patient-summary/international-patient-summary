#!/usr/bin/env python3
"""Fail when a coverage report's line coverage is below a minimum.

    python3 tools/check_coverage.py REPORT MINIMUM [ONLY]

REPORT is one of:
  - JaCoCo XML (Android: ./gradlew createDebugUnitTestCoverageReport)
  - llvm-cov JSON (IPSKit: swift test --show-codecov-path); ONLY keeps the
    files whose path contains it, such as /Sources/IPSKit/
  - xccov JSON (the iOS app: xcrun xccov view --report --json X.xcresult);
    ONLY is the target's name, such as IPSApp.app

A report with no lines to count is an error, never a pass. The service, the
viewer and the website use their own test runner's limits instead.
"""

import json
import sys
import xml.etree.ElementTree as ET


def lines(path, only=""):
    """(covered, total) lines in the report."""
    with open(path, encoding="utf-8") as f:
        text = f.read()
    if text.lstrip().startswith("<"):
        counters = [c for c in ET.fromstring(text).findall("counter") if c.get("type") == "LINE"]
        covered = sum(int(c.get("covered")) for c in counters)
        return covered, covered + sum(int(c.get("missed")) for c in counters)
    report = json.loads(text)
    if "targets" in report:
        targets = [t for t in report["targets"] if not only or t["name"] == only]
        return sum(t["coveredLines"] for t in targets), sum(t["executableLines"] for t in targets)
    counts = [f["summary"]["lines"] for d in report["data"] for f in d["files"] if only in f["filename"]]
    return sum(c["covered"] for c in counts), sum(c["count"] for c in counts)


def main(argv):
    if len(argv) not in (3, 4):
        sys.exit(__doc__)
    covered, total = lines(argv[1], argv[3] if len(argv) == 4 else "")
    if not total:
        print(f"{argv[1]}: no lines to count")
        return 1
    percent = 100 * covered / total
    enough = percent >= float(argv[2])
    print(f"{percent:.2f}% of {total} lines covered; the minimum is {argv[2]}%: {'OK' if enough else 'TOO LOW'}")
    return 0 if enough else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
