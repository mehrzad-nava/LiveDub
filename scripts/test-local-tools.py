import hashlib
import importlib.util
import io
import tempfile
import unittest
import urllib.request
import zipfile
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("download_models", Path(__file__).with_name("download-models.py"))
models = importlib.util.module_from_spec(spec)
spec.loader.exec_module(models)

class Response(io.BytesIO):
    url = "https://example.test/model"
    headers = {}

class InstallSafetyTests(unittest.TestCase):
    def test_no_download_without_explicit_opt_in(self):
        with patch("sys.argv", ["setup", "--whisper", "base"]), patch.object(urllib.request, "urlopen") as network:
            with self.assertRaises(SystemExit):
                models.main()
            network.assert_not_called()

    def test_argos_requires_separate_metadata_opt_in(self):
        with patch("sys.argv", ["setup", "--argos", "--accept-downloads"]), patch.object(urllib.request, "urlopen") as network:
            with self.assertRaises(SystemExit):
                models.main()
            network.assert_not_called()

    def test_pinned_assets_have_integrity_metadata(self):
        for revision, files in models.WHISPER.values():
            self.assertEqual(len(revision), 40)
            self.assertEqual(set(files), {"config.json", "model.bin", "tokenizer.json", "vocabulary.txt"})
            for size, digest in files.values():
                self.assertGreater(size, 0)
                self.assertEqual(len(digest), 64)

    def test_mismatch_is_not_installed(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(urllib.request, "urlopen", return_value=Response(b"wrong")):
            destination = Path(directory) / "model.bin"
            with self.assertRaises(ValueError):
                models.download("https://example.test/model", destination, 5, "0" * 64)
            self.assertFalse(destination.exists())

    def test_verified_download_is_atomic_and_reusable(self):
        data = b"actual test model bytes"
        with tempfile.TemporaryDirectory() as directory:
            destination = Path(directory) / "model.bin"
            digest = hashlib.sha256(data).hexdigest()
            with patch.object(urllib.request, "urlopen", return_value=Response(data)):
                models.download("https://example.test/model", destination, len(data), digest)
            self.assertEqual(destination.read_bytes(), data)
            with patch.object(urllib.request, "urlopen") as network:
                models.download("https://example.test/model", destination, len(data), digest)
                network.assert_not_called()

    def test_zip_traversal_is_rejected_before_package_install(self):
        with tempfile.TemporaryDirectory() as directory:
            archive = Path(directory) / "malicious.argosmodel"
            with zipfile.ZipFile(archive, "w") as output:
                output.writestr("../../outside.txt", "bad")
            with self.assertRaises(ValueError):
                models.validate_archive(archive)

    def test_valid_zip_crc_and_paths_pass(self):
        with tempfile.TemporaryDirectory() as directory:
            archive = Path(directory) / "valid.argosmodel"
            with zipfile.ZipFile(archive, "w") as output:
                output.writestr("translate-en_fa-1_5/metadata.json", "{}")
            models.validate_archive(archive)

if __name__ == "__main__":
    unittest.main()
