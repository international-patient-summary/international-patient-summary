"""A changed English string sends its iOS translations back to review (M-I18N-2).

    python3 -m unittest discover -s international-patient-summary-app-translations
"""

import json
import os
import tempfile
import unittest

import translations


def unit(value, state="translated"):
    return {"stringUnit": {"state": state, "value": value}}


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


if __name__ == "__main__":
    unittest.main()
