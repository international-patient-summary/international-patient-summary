"""The translation script (spec M-I18N-2), run on two small apps of its own.

    python3 -m unittest discover -s international-patient-summary-app-translations
"""

import contextlib
import io
import json
import os
import tempfile
import unittest
import xml.etree.ElementTree as ET
from unittest import mock

import translations


def unit(value, state="translated"):
    return {"stringUnit": {"state": state, "value": value}}


class DistinctLabels(unittest.TestCase):
    def test_permission_and_denial_must_be_distinct_even_in_pending_languages(self):
        draft = {"ios": {"detail.permit": "Yes", "detail.deny": " YES "},
                 "android": {"strings": {"detail_permit": "Yes", "detail_deny": "Yes"}}}
        self.assertEqual([pending for pending, _ in translations.label_collisions("ja", draft)], [False, False])

    def test_collisions_on_both_platforms_fail_even_with_case_or_spacing_changes(self):
        strings = {"ios": {"state.noneKnown": "None", "state.unavailable": " NONE "},
                   "android": {"strings": {"code_stopped": "Stopped", "code_cancelled": "Stopped"},
                               "plurals": {}}}
        found = translations.problems(strings, "cy", strings)
        self.assertEqual(len(found), 2)
        self.assertIn("state.noneKnown", found[0])
        self.assertIn("code_cancelled", found[1])

    def test_known_draft_does_not_exempt_another_pair_or_language(self):
        draft = {"ios": {"state.noneKnown": "Không có thông tin", "state.unavailable": "Không có thông tin",
                         "state.omitted": "Không có thông tin"}}
        self.assertEqual([p for p, _ in translations.label_collisions("vi", draft)], [True, False])
        self.assertEqual([p for p, _ in translations.label_collisions("cy", draft)], [False, False])


class ChangedEnglish(unittest.TestCase):
    def test_source_marks_the_old_translations_for_review(self):
        with tempfile.TemporaryDirectory() as folder:
            catalog = os.path.join(folder, "Localizable.xcstrings")
            source = os.path.join(folder, "source.json")
            entry = lambda en: {"localizations": {"en": unit(en), "fr": unit("Bonjour")}}
            translations.write_catalog(
                catalog, {"strings": {"changed": entry("Hello there"), "same": entry("Hello")}}
            )
            with open(source, "w", encoding="utf-8") as f:
                json.dump({"ios": {"changed": "Hello", "same": "Hello"}}, f)

            translations.mark_changed_english(source, catalog, {"changed": "Hello there", "same": "Hello"})

            with open(catalog, encoding="utf-8") as f:
                strings = json.load(f)["strings"]
            self.assertEqual(strings["changed"]["localizations"]["fr"]["stringUnit"]["state"], "needs_review")
            self.assertEqual(strings["changed"]["localizations"]["en"]["stringUnit"]["state"], "translated")
            self.assertEqual(strings["same"]["localizations"]["fr"]["stringUnit"]["state"], "translated")


IOS = "international-patient-summary-app-with-swift"
ENGLISH_XML = """<resources>
    <string name="hello">Hello, %1$s</string>
    <string name="ask">Don\\'t know?</string>
    <plurals name="count"><item quantity="one">%d summary</item><item quantity="other">%d summaries</item></plurals>
</resources>
"""
PROJECT = "a = 1;\n\t\t\tknownRegions = (\n\t\t\t\ten,\n\t\t\t\tBase,\n\t\t\t);\nb = 2;\n"


def forms(word):
    return {category: f"%d {word}" for category in translations.CATEGORIES}


class TwoSmallApps(unittest.TestCase):
    """An iOS and an Android app with three strings, in Welsh and Hebrew."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.repo = folder.name
        app = os.path.join(self.repo, IOS, "App")
        paths = {
            "REPO": self.repo,
            "CATALOG": os.path.join(app, "Localizable.xcstrings"),
            "INFO_PLIST_CATALOG": os.path.join(app, "InfoPlist.xcstrings"),
            "RES": os.path.join(self.repo, "res"),
            "SOURCE": os.path.join(self.repo, "source.json"),
            "LANGUAGES": os.path.join(self.repo, "languages"),
        }
        for name, path in paths.items():
            patch = mock.patch.object(translations, name, path)
            patch.start()
            self.addCleanup(patch.stop)
        self.write(f"{IOS}/IPSApp.xcodeproj/project.pbxproj", PROJECT)
        self.write("res/values/strings.xml", ENGLISH_XML)
        english = {"app.name": "Summary", "hello": "Hello, %@"}
        self.write(
            f"{IOS}/App/Localizable.xcstrings",
            json.dumps({"strings": {k: {"localizations": {"en": unit(v)}} for k, v in english.items()}}),
        )
        self.language("cy", "Crynodeb", "Helo, %@", "Helo, %1$s", "Ddim yn gwybod?", "crynodeb")
        self.language("he", "סיכום", "שלום, %@", "שלום, %1$s", "@לא יודעים?", "סיכומים")
        self.assertEqual(self.run_command("source")[0], 0)

    def write(self, path, text):
        path = os.path.join(self.repo, path)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)

    def read(self, path):
        with open(os.path.join(self.repo, path), encoding="utf-8") as f:
            return f.read()

    def language(self, code, name, ios, hello, ask, word):
        strings = {"ios": {"app.name": name, "hello": ios}}
        strings["android"] = {"strings": {"hello": hello, "ask": ask}, "plurals": {"count": forms(word)}}
        self.write(f"languages/{code}.json", json.dumps(strings))

    def run_command(self, name):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            return getattr(translations, name)(), out.getvalue()

    def test_complete_languages_pass_and_need_nothing(self):
        self.assertEqual(self.run_command("check"), (0, "OK: 2 languages\n"))
        self.assertEqual(self.run_command("missing"), (0, "nothing missing\n"))

    def test_check_names_each_fault(self):
        for ios, fault in (
            ("", "missing"),
            ("Helo", "placeholders"),
            ("Helo, %@ 5%", "stray unescaped %"),
            ("Helo, %@...", "use … not ..."),
        ):
            with self.subTest(fault=fault):
                self.language("cy", "Crynodeb", ios, "Helo, %1$s", "Ddim?", "crynodeb")
                code, out = self.run_command("check")
                self.assertEqual(code, 1)
                self.assertIn("cy ios hello: " + fault, out)

    def test_a_string_english_no_longer_has_is_a_fault(self):
        language = json.loads(self.read("languages/cy.json"))
        language["ios"]["old"] = language["android"]["strings"]["old"] = "Hen"
        self.write("languages/cy.json", json.dumps(language))
        _, out = self.run_command("check")
        self.assertIn("cy ios old: no longer in English", out)
        self.assertIn("cy android old: no longer in English", out)

    def test_missing_lists_strings_and_plural_forms(self):
        language = json.loads(self.read("languages/cy.json"))
        del language["ios"]["hello"], language["android"]["strings"]["ask"]
        del language["android"]["plurals"]["count"]["two"]
        self.write("languages/cy.json", json.dumps(language))
        self.assertEqual(json.loads(self.run_command("missing")[1]), {"cy": ["hello", "ask", "plural:count[two]"]})

    def test_nothing_is_written_when_english_has_moved_on(self):
        self.write("res/values/strings.xml", ENGLISH_XML.replace("know", "say"))
        code, out = self.run_command("generate")
        self.assertEqual(code, 1)
        self.assertIn("source.json is out of date", out)
        self.assertFalse(os.path.exists(os.path.join(self.repo, "res/values-cy")))

    def test_generate_writes_both_apps(self):
        self.assertEqual(self.run_command("generate")[0], 0)
        # Android: Hebrew's old code, its own plural forms, and characters Android reads as syntax.
        welsh = ET.fromstring(self.read("res/values-cy/strings.xml").encode())
        hebrew = ET.fromstring(self.read("res/values-iw/strings.xml").encode())
        quantities = lambda root: [item.get("quantity") for item in root.find("plurals")]
        self.assertEqual(quantities(welsh), ["zero", "one", "two", "few", "many", "other"])
        self.assertEqual(quantities(hebrew), ["one", "two", "other"])
        self.assertEqual(hebrew.find("string[@name='ask']").text, "\\@לא יודעים?")
        # iOS: the strings, the name on the home screen, and the project's languages.
        strings = json.loads(self.read(f"{IOS}/App/Localizable.xcstrings"))["strings"]
        self.assertEqual(strings["hello"]["localizations"]["cy"], unit("Helo, %@", "needs_review"))
        names = json.loads(self.read(f"{IOS}/App/InfoPlist.xcstrings"))["strings"]["CFBundleDisplayName"]
        self.assertEqual(names["localizations"]["he"], unit("סיכום", "needs_review"))
        self.assertEqual(names["localizations"]["en"], unit("Summary"))
        project = self.read(f"{IOS}/IPSApp.xcodeproj/project.pbxproj")
        self.assertEqual(project, PROJECT.replace("\t\t\t\ten,\n", "\t\t\t\tcy,\n\t\t\t\ten,\n\t\t\t\the,\n"))

    def test_generate_removes_a_removed_language_from_android(self):
        self.write("res/values-night/strings.xml", "<resources/>")
        self.run_command("generate")
        os.remove(os.path.join(self.repo, "languages/he.json"))
        self.assertEqual(self.run_command("generate")[0], 0)
        self.assertFalse(os.path.exists(os.path.join(self.repo, "res/values-iw")))
        # Only what this script wrote is its to remove.
        self.assertTrue(os.path.exists(os.path.join(self.repo, "res/values-night/strings.xml")))
        self.assertTrue(os.path.exists(os.path.join(self.repo, "res/values-cy/strings.xml")))

    def test_a_review_lasts_until_the_translation_changes(self):
        self.run_command("generate")
        path = f"{IOS}/App/Localizable.xcstrings"
        self.write(path, self.read(path).replace("needs_review", "translated"))
        self.language("he", "סיכום", "היי, %@", "שלום, %1$s", "לא יודעים?", "סיכומים")
        self.run_command("generate")
        hello = json.loads(self.read(path))["strings"]["hello"]["localizations"]
        self.assertEqual(hello["cy"]["stringUnit"]["state"], "translated")
        self.assertEqual(hello["he"]["stringUnit"]["state"], "needs_review")


class AndroidEscape(unittest.TestCase):
    def test_what_android_reads_as_syntax_is_escaped(self):
        for text, escaped in (
            ("it's", "it\\'s"),
            ('a "b"', 'a \\"b\\"'),
            ("a & b < c", "a &amp; b &lt; c"),
            ("?attr", "\\?attr"),
            ("why?", "why?"),
            ("back\\slash", "back\\\\slash"),
        ):
            self.assertEqual(translations.android_escape(text), escaped)


if __name__ == "__main__":
    unittest.main()
