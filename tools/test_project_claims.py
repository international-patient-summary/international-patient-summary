"""What the documents say about the toolchain: python3 -m unittest discover -s tools"""

import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
VIEWER = "international-patient-summary-ui-with-svelte"
SITE = "international-patient-summary.github.io"


def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


def package(project):
    return json.loads(read(f"{project}/package.json"))


def pnpm_major(project):
    return re.match(r"pnpm@(\d+)\.", package(project)["packageManager"]).group(1)


class ProjectClaims(unittest.TestCase):
    def test_documents_name_the_pinned_pnpm(self):
        viewer, site = pnpm_major(VIEWER), pnpm_major(SITE)
        for path, expected in (
            ("AGENTS.md", {viewer, site}),
            ("skills/international-patient-summary-maintainer-skill/SKILL.md", {viewer, site}),
            ("skills/international-patient-summary-skill/SKILL.md", {viewer}),
            (f"{VIEWER}/README.md", {viewer}),
            (f"{SITE}/README.md", {site}),
        ):
            with self.subTest(path):
                self.assertEqual(set(re.findall(r"\bpnpm (\d+)", read(path))), expected)

    def test_typescript_7_is_installed_only_if_a_script_runs_it(self):
        for project in (VIEWER, SITE):
            with self.subTest(project):
                manifest = package(project)
                installed = {
                    name
                    for name, version in {**manifest.get("dependencies", {}), **manifest["devDependencies"]}.items()
                    if name == "@sveltejs/ts-content-mapper" or re.search(r"(^|typescript@)[\^~]?7\.", version)
                    and name in ("typescript", "@typescript/native")
                }
                if not any("--tsgo" in script for script in manifest["scripts"].values()):
                    self.assertEqual(installed, set())


if __name__ == "__main__":
    unittest.main()
