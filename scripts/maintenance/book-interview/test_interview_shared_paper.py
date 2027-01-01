import tempfile
import unittest
from pathlib import Path
from interview_test_admin import Console, write


class SharedPaperTest(unittest.TestCase):
    def test_confirmed_proof_is_frozen_and_draft_needs_current_inputs(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            console = Console(root, root, True)
            book = {"revision": 1, "stories": [{"id": "a", "theme": "その他",
                    "title": "見出し", "body": "テスト", "photoLayout": {"order": ["p"]}}]}
            write(root / "test-book.json", book)
            proof = root / "proof.pdf"
            proof.write_bytes(b"archived")
            self.assertFalse(console.has_proof())
            edition = console.print_edition(book["stories"], book)
            self.assertEqual(edition["stories"][0]["photoLayout"], {"order": ["p"]})
            write(root / "proof-version.json", console.proof_version(edition, book))
            self.assertTrue(console.has_proof())
            book["stories"][0]["body"] = "changed"
            write(root / "test-book.json", book)
            self.assertFalse(console.has_proof())
            book["confirmed"] = True
            write(root / "test-book.json", book)
            console.proof(book)
            self.assertTrue(console.has_proof())
            self.assertEqual(proof.read_bytes(), b"archived")
