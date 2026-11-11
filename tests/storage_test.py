"""Pruebas aisladas: nunca usan los árboles del usuario."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from server import storage


class StorageTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        for name, path in [('DATA_DIR', root), ('WORKSPACES', root / 'workspaces'), ('TRASH', root / '_trash')]:
            p = patch.object(storage, name, path)
            p.start()
            self.addCleanup(p.stop)
        self.slug = storage.create_workspace('Prueba')['slug']
        self.file = storage.ws_dir(self.slug) / 'graph.json'

    def test_failed_replace_keeps_original(self):
        original = self.file.read_bytes()
        replace = storage.os.replace
        def fail_graph(src, dest):
            if dest == self.file:
                raise OSError('Disco no disponible')
            return replace(src, dest)
        with patch.object(storage.os, 'replace', side_effect=fail_graph):
            with self.assertRaises(OSError):
                storage.save_graph(self.slug, dict(storage.EMPTY_GRAPH, name='Nuevo'))
        self.assertEqual(self.file.read_bytes(), original)
        self.assertFalse(list(self.file.parent.glob('*.tmp')))

    def test_recover_corrupt_graph(self):
        original = storage.load_graph(self.slug)
        storage.save_graph(self.slug, dict(original, name='Nuevo'))
        self.file.write_text('{roto', encoding='utf-8')
        self.assertEqual(storage.load_graph(self.slug), original)
        self.assertEqual(len(list(self.file.parent.glob('graph.corrupt-*.json'))), 1)

    def test_invalid_save_preserves_graph(self):
        original = self.file.read_bytes()
        with self.assertRaises(ValueError):
            storage.save_graph(self.slug, {'nodes': None, 'edges': []})
        self.assertEqual(self.file.read_bytes(), original)


if __name__ == '__main__':
    unittest.main()
