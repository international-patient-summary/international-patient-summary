"""python3 -m unittest discover -s tools"""

import contextlib
import io
import json
import os
import tempfile
import unittest

from check_coverage import main

JACOCO = """<?xml version="1.0"?><!DOCTYPE report PUBLIC "-//JACOCO//DTD Report 1.1//EN" "report.dtd">
<report name="r"><package name="p"><counter type="LINE" missed="50" covered="0"/></package>
<counter type="BRANCH" missed="9" covered="1"/><counter type="LINE" missed="1" covered="99"/></report>"""
LLVM = {"data": [{"files": [
    {"filename": "/x/Sources/IPSKit/A.swift", "summary": {"lines": {"count": 10, "covered": 9}}},
    {"filename": "/x/Tests/B.swift", "summary": {"lines": {"count": 90, "covered": 0}}},
]}]}
XCCOV = {"targets": [
    {"name": "IPSApp.app", "coveredLines": 92, "executableLines": 100},
    {"name": "Other.framework", "coveredLines": 0, "executableLines": 100},
]}


class CheckCoverage(unittest.TestCase):
    def run_on(self, report, *arguments):
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, "report")
            with open(path, "w", encoding="utf-8") as f:
                f.write(report if isinstance(report, str) else json.dumps(report))
            with contextlib.redirect_stdout(io.StringIO()):
                return main(["check_coverage.py", path, *arguments])

    def test_each_report_passes_at_its_figure_and_fails_above_it(self):
        for report, only, figure in ((JACOCO, "", 99), (LLVM, "/Sources/IPSKit/", 90), (XCCOV, "IPSApp.app", 92)):
            with self.subTest(figure=figure):
                self.assertEqual(self.run_on(report, str(figure), only), 0)
                self.assertEqual(self.run_on(report, str(figure + 0.5), only), 1)

    def test_a_report_with_nothing_to_count_fails(self):
        self.assertEqual(self.run_on(LLVM, "0", "/Nowhere/"), 1)
        self.assertEqual(self.run_on({"targets": []}, "0"), 1)


if __name__ == "__main__":
    unittest.main()
