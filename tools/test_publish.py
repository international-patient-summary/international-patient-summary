"""bin/publish, on a repository and a site of its own: python3 -m unittest discover -s tools"""

import os
import pathlib
import shutil
import subprocess
import tempfile
import unittest

SCRIPT = pathlib.Path(__file__).resolve().parent.parent / "bin/publish"
SITE = "international-patient-summary.github.io"
PAGE = f"{SITE}/content/locales/en-001/index.md"


class Publish(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.repo = pathlib.Path(folder.name) / "repo"
        self.site = pathlib.Path(folder.name) / "site.git"
        self.env = {
            **{name: value for name, value in os.environ.items() if not name.startswith("GIT_")},
            "SITE_REMOTE": str(self.site),
            "GIT_CONFIG_GLOBAL": os.devnull,
            "GIT_CONFIG_SYSTEM": os.devnull,
            **{f"GIT_{who}_{what}": "test@example.com" for who in ("AUTHOR", "COMMITTER") for what in ("NAME", "EMAIL")},
        }
        self.git("init", "--quiet", "--bare", str(self.site), cwd=folder.name)
        self.git("init", "--quiet", "--initial-branch=main", str(self.repo), cwd=folder.name)
        self.write("bin/publish", SCRIPT.read_text(encoding="utf-8"))
        shutil.copymode(SCRIPT, self.repo / "bin/publish")
        self.write("private.md", "not for the site")
        self.write("locales/en-001/index.md", "# Hello")
        self.write(PAGE, "# Hello")
        self.commit()

    def git(self, *arguments, cwd=None):
        done = subprocess.run(
            ["git", *arguments], cwd=cwd or self.repo, env=self.env, check=True, capture_output=True, text=True
        )
        return done.stdout.strip()

    def write(self, path, text):
        path = self.repo / path
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")

    def commit(self):
        self.git("add", "--all")
        self.git("commit", "--quiet", "--message", "A change")

    def publish(self, *arguments):
        return subprocess.run(
            ["bin/publish", *arguments], cwd=self.repo, env=self.env, capture_output=True, text=True
        )

    def published(self):
        """The files on the site's main branch; none before the first publish."""
        if not self.git("branch", "--list", "main", cwd=self.site):
            return []
        return self.git("ls-tree", "-r", "--name-only", "main", cwd=self.site).splitlines()

    def refused(self, message, *arguments):
        done = self.publish(*arguments)
        self.assertNotEqual(done.returncode, 0)
        self.assertIn(message, done.stderr)
        self.assertEqual(self.published(), [])

    def test_a_draft_branch_and_detached_head_are_refused(self):
        self.git("switch", "--create", "draft")
        self.refused("publish from the main branch")
        self.git("switch", "--detach")
        self.refused("publish from the main branch")

    def test_only_the_site_folder_is_published(self):
        done = self.publish()
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual(self.published(), ["content/locales/en-001/index.md"])

    def test_a_later_publish_adds_to_the_first(self):
        self.publish()
        first = self.git("rev-parse", "main", cwd=self.site)
        self.write(f"{SITE}/about.md", "About")
        self.commit()
        self.assertEqual(self.publish().returncode, 0)
        self.assertEqual(self.git("rev-parse", "main~1", cwd=self.site), first)

    def test_a_dry_run_publishes_nothing(self):
        self.assertEqual(self.publish("--dry-run").returncode, 0)
        self.assertEqual(self.published(), [])

    def test_a_change_not_committed_is_refused(self):
        self.write(f"{SITE}/draft.md", "Draft")
        self.refused("uncommitted changes")

    def test_a_local_edit_to_a_locale_cannot_hide_a_stale_page(self):
        self.write("locales/en-001/index.md", "# Hello again")
        self.commit()
        # The page committed is stale; only the file on disk matches it.
        self.write("locales/en-001/index.md", "# Hello")
        self.refused("uncommitted changes")

    def test_a_page_that_differs_from_its_source_is_refused(self):
        self.write("locales/en-001/index.md", "# Hello again")
        self.commit()
        self.refused("is out of sync with locales/en-001/index.md")

    def test_a_locale_the_site_lacks_is_refused(self):
        self.write("locales/cy-001/index.md", "# Helo")
        self.commit()
        self.refused("is out of sync with locales/cy-001/index.md")

    def test_a_page_whose_source_is_gone_is_refused(self):
        self.write(f"{SITE}/content/locales/cy-001/index.md", "# Helo")
        self.commit()
        self.refused("has no source locales/cy-001/index.md")

    def test_a_site_with_commits_of_its_own_is_never_overwritten(self):
        self.publish()
        theirs = self.git("commit-tree", "main^{tree}", "-m", "Theirs", cwd=self.site)
        self.git("update-ref", "refs/heads/main", theirs, cwd=self.site)
        self.assertNotEqual(self.publish().returncode, 0)
        self.assertEqual(self.git("rev-parse", "main", cwd=self.site), theirs)

    def test_an_unknown_argument_is_refused(self):
        self.refused("Usage", "--force")
        self.refused("Usage", "--dry-run", "--force")


if __name__ == "__main__":
    unittest.main()
