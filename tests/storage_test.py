"""Pruebas aisladas: nunca usan los árboles del usuario."""
import tempfile
import unittest
from zipfile import ZipFile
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

    def test_backup_includes_all_data_and_preserves_source(self):
        media = self.file.parent / 'media' / 'Familia'
        media.mkdir()
        (media / 'foto.jpg').write_bytes(b'photo')
        (storage.TRASH / 'deleted').mkdir()
        (storage.TRASH / 'deleted' / 'graph.json').write_bytes(b'old tree')
        storage.save_graph(self.slug, dict(storage.EMPTY_GRAPH, name='Nuevo'))
        original = {p.relative_to(storage.DATA_DIR).as_posix(): p.read_bytes()
                    for p in storage.DATA_DIR.rglob('*') if p.is_file()}
        with storage.create_data_backup() as archive:
            with ZipFile(archive) as backup:
                self.assertIn('data/', backup.namelist())
                self.assertIn('data/workspaces/', backup.namelist())
                for path, content in original.items():
                    self.assertEqual(backup.read('data/' + path), content)
                self.assertIsNone(backup.testzip())
        after = {p.relative_to(storage.DATA_DIR).as_posix(): p.read_bytes()
                 for p in storage.DATA_DIR.rglob('*') if p.is_file()}
        self.assertEqual(original, after)


if __name__ == '__main__':
    unittest.main()
