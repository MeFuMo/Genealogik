"""Importación de archivos no fiables y publicación aislada, sin usar data/."""
import asyncio
import copy
import io
import json
import stat
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile, ZipInfo

from server import storage, html_export, gedcom_export, tree_import, import_storage, gedcom_import
from tests.gedcom_export_test import sample_graph


def minimal(body, version='5.5.1', charset='UTF-8'):
    return f'0 HEAD\n1 SOUR OtherApp\n1 GEDC\n2 VERS {version}\n1 CHAR {charset}\n{body}\n0 TRLR\n'


def exported(exporter, graph, root, **options):
    file, filename, _ = exporter.create_export(graph, 'fixture', root, **options)
    with file:
        return file.read(), filename


def zip_bytes(entries):
    buffer = io.BytesIO()
    with ZipFile(buffer, 'w') as archive:
        for path, content in entries.items():
            archive.writestr(path, content)
    return buffer.getvalue()


class TreeImportTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        patched = patch.multiple(storage, DATA_DIR=self.root, WORKSPACES=self.root / 'workspaces', TRASH=self.root / '_trash')
        patched.start()
        self.addCleanup(patched.stop)
        self.graph = sample_graph()

    def prepare(self, exporter=html_export, **options):
        payload, filename = exported(exporter, self.graph, self.root, **options)
        return tree_import.prepare(payload, filename)

    def test_html_round_trip_positions_data_and_no_script_execution(self):
        self.graph['nodes'][0]['data']['notes'] = '</script><script>alert(1)</script>'
        imported = self.prepare()
        self.assertEqual(tree_import.summary(imported)['people'], 5)
        for old, new in zip(self.graph['nodes'], imported['graph']['nodes']):
            self.assertEqual(new['position'], old['position'])
            for key, value in old['data'].items():
                if key in ('birth', 'death'):
                    self.assertEqual(new['data'][key], {'date': '', 'doubtful': False, **value})
                else:
                    self.assertEqual(new['data'][key], value)
        for old, new in zip(self.graph['edges'], imported['graph']['edges']):
            self.assertEqual({k: new[k] for k in old}, old)
            if old.get('sourceHandle') == 'kids':
                self.assertEqual(new['data']['kind'], old.get('data', {}).get('kind', 'bio'))
        self.assertFalse((self.root / 'workspaces').exists(), 'Preview never creates a workspace')

    def test_both_gedcom_versions_keep_names_dates_relationships_and_notes(self):
        for version in ('5.5.1', '7.0'):
            with self.subTest(version=version):
                imported = self.prepare(gedcom_export, version=version)
                graph = imported['graph']
                people = {n['data']['name']: n for n in graph['nodes'] if n['type'] == 'person'}
                self.assertEqual(set(people), {n['data']['name'] for n in self.graph['nodes'] if n['type'] == 'person'})
                maria = people['María García']
                self.assertEqual(maria['data']['birth'], {'date': '1924-02-29', 'doubtful': True})
                self.assertEqual(maria['data']['death']['date'], '1999-07')
                self.assertIn('@I1@ no es un puntero', maria['data']['notes'])
                self.assertIn('Correo: a@b.es', maria['data']['notes'])
                self.assertEqual(people['José García López']['data']['subtitle'], 'el carpintero')
                self.assertEqual(sum(n['type'] == 'union' for n in graph['nodes']), 2)
                self.assertEqual({e['data']['kind'] for e in graph['edges'] if e.get('sourceHandle') == 'kids'}, {'bio', 'adopt', 'uncertain'})
                self.assertTrue(all(n['data']['divorceDate'] == '1930' for n in graph['nodes'] if n['type'] == 'union'))
                # Generations are readable and preserve the source genealogy.
                self.assertGreater(maria['position']['y'], people['José García López']['position']['y'])

    def test_gedzip_and_html_zip_restore_only_referenced_media(self):
        media = self.root / 'workspaces/fixture/media'
        media.mkdir(parents=True)
        (media / 'fóto.png').write_bytes(b'photo')
        (media / 'doc.pdf').write_bytes(b'document')
        (media / 'private.txt').write_text('not exported')
        self.graph['nodes'][3]['data']['images'] = ['/data/workspaces/fixture/media/f%C3%B3to.png']
        self.graph['nodes'][3]['data']['docs'] = ['/data/workspaces/fixture/media/doc.pdf']
        for exporter, options in [(html_export, {}), (gedcom_export, {'version': '7.0'})]:
            prepared = self.prepare(exporter, include_media=True, **options)
            self.assertEqual(set(prepared['files'].values()), {b'photo', b'document'})
            workspace = import_storage.commit(prepared)
            graph = storage.load_graph(workspace['slug'])
            root = next(n for n in graph['nodes'] if n['data'].get('name') == 'María García')
            self.assertEqual(len(root['data']['images']), 1)
            self.assertEqual(len(root['data']['docs']), 1)
            for path, expected in [(root['data']['images'][0], b'photo'), (root['data']['docs'][0], b'document')]:
                self.assertTrue(path.startswith(f'/data/workspaces/{workspace["slug"]}/media/import-'))
                self.assertEqual((self.root / path.removeprefix('/data/')).read_bytes(), expected)

    def test_new_workspace_and_existing_merge_do_not_replace_anything(self):
        existing = storage.create_workspace('Existing')
        original = copy.deepcopy(self.graph)
        original['name'] = 'Existing'
        storage.save_graph(existing['slug'], original)
        other = storage.create_workspace('Other')
        before_other = (storage.ws_dir(other['slug']) / 'graph.json').read_bytes()
        prepared = self.prepare()
        first = import_storage.commit(prepared, name='New')
        second = import_storage.commit(prepared, name='New')
        self.assertNotEqual(first['slug'], second['slug'])
        self.assertEqual(storage.load_graph(first['slug'])['nodes'][0]['position'], original['nodes'][0]['position'])
        result = import_storage.commit(prepared, target=existing['slug'])
        self.assertEqual(result['name'], 'Existing')
        merged = storage.load_graph(existing['slug'])
        self.assertEqual(merged['nodes'][:len(original['nodes'])], original['nodes'])
        self.assertEqual(merged['edges'][:len(original['edges'])], original['edges'])
        self.assertEqual(len(merged['nodes']), len(original['nodes']) * 2)
        self.assertEqual(len({n['id'] for n in merged['nodes']}), len(merged['nodes']))
        self.assertGreater(min(n['position']['x'] for n in merged['nodes'][len(original['nodes']):]), max(n['position']['x'] + 220 for n in original['nodes']))
        self.assertEqual((storage.ws_dir(other['slug']) / 'graph.json').read_bytes(), before_other)
        self.assertEqual(json.loads((storage.ws_dir(existing['slug']) / 'graph.json.bak').read_text(encoding='utf8')), original)
        self.assertEqual(list(self.root.glob('.import-*')), [])

    def test_failed_write_rolls_back_only_new_attachments(self):
        workspace = storage.create_workspace('Existing')
        directory = storage.ws_dir(workspace['slug'])
        (directory / 'media/original.txt').write_text('Keep')
        before = (directory / 'graph.json').read_bytes()
        prepared = self.prepare()
        prepared['files'] = {'media/new.pdf': b'new'}
        prepared['graph']['nodes'][0]['data']['docs'] = ['media/new.pdf']
        real_write = storage._atomic_write
        def fail(path, content):
            if path == directory / 'graph.json':
                raise OSError('Disk failure')
            real_write(path, content)
        with patch.object(storage, '_atomic_write', side_effect=fail):
            with self.assertRaises(OSError):
                import_storage.commit(prepared, target=workspace['slug'])
        self.assertEqual((directory / 'graph.json').read_bytes(), before)
        self.assertEqual((directory / 'media/original.txt').read_text(), 'Keep')
        self.assertEqual(list((directory / 'media').iterdir()), [directory / 'media/original.txt'])
        self.assertEqual(list(self.root.glob('.import-*')), [])

    def test_malformed_archive_paths_symlinks_and_limits(self):
        payload, _ = exported(html_export, self.graph, self.root)
        for path in ('../outside.txt', '/absolute.txt', 'C:outside.txt', 'media/../../outside.txt'):
            with self.subTest(path=path), self.assertRaises(ValueError):
                tree_import.prepare(zip_bytes({'index.html': payload, path: b'bad'}), 'tree.zip')
        # ZipInfo on Windows normalizes backslashes while constructing test data.
        raw = zip_bytes({'index.html': payload, 'media/outside.txt': b'bad'}).replace(b'media/outside.txt', b'media\\outside.txt')
        with self.assertRaises(ValueError):
            tree_import.prepare(raw, 'tree.zip')
        buffer = io.BytesIO()
        with ZipFile(buffer, 'w') as archive:
            archive.writestr('index.html', payload)
            link = ZipInfo('media/link.pdf')
            link.create_system = 3
            link.external_attr = (stat.S_IFLNK | 0o777) << 16
            archive.writestr(link, '../outside')
        with self.assertRaises(ValueError):
            tree_import.prepare(buffer.getvalue(), 'tree.zip')
        with patch.object(tree_import, 'MAX_EXPANDED', 1), self.assertRaises(ValueError):
            tree_import.prepare(zip_bytes({'index.html': payload}), 'tree.zip')
        for content, filename in [(b'<html>not a tree</html>', 'tree.html'), (b'broken', 'tree.gdz'), (b'{}', 'tree.json')]:
            with self.assertRaises(ValueError):
                tree_import.prepare(content, filename)
        self.assertFalse((self.root / 'workspaces').exists())

    def test_legacy_encodings_shared_notes_and_extra_information(self):
        import ansel
        ansel.register()
        body = '0 @I1@ INDI\n1 NAME José /García/\n1 NOTE @N1@\n1 RESI\n2 PLAC València\n0 @N1@ NOTE Una nota\n1 CONT compartida'
        for encoding, charset in [('utf-8-sig', 'UTF-8'), ('utf-16', 'UNICODE'), ('gedcom', 'ANSEL')]:
            with self.subTest(encoding=encoding):
                prepared = tree_import.prepare(minimal(body, charset=charset).encode(encoding), 'legacy.ged')
                data = prepared['graph']['nodes'][0]['data']
                self.assertEqual(data['name'], 'José García')
                self.assertIn('Una nota\ncompartida', data['notes'])
                self.assertIn('València', data['notes'])
                self.assertTrue(prepared['warnings'])

    def test_dangling_references_cycles_and_complex_dates(self):
        invalid = [
            '0 @I1@ INDI\n1 FAMC @absent@',
            '0 @I1@ INDI\n0 @I1@ INDI',
            '0 @I1@ INDI\n3 NAME Invalid',
            '0 @I1@ INDI\n0 @F1@ FAM\n1 HUSB @I1@\n1 CHIL @I1@',
        ]
        for body in invalid:
            with self.assertRaises(ValueError):
                tree_import.prepare(minimal(body).encode(), 'invalid.ged')
        body = '0 @I1@ INDI\n1 NAME Ana\n1 BIRT\n2 DATE ABT 1900\n1 DEAT\n2 DATE BET 1950 AND 1960'
        graph = tree_import.prepare(minimal(body).encode(), 'dates.ged')['graph']
        data = graph['nodes'][0]['data']
        self.assertEqual(data['birth'], {'date': '1900', 'doubtful': True})
        self.assertEqual(data['death']['date'], '')
        self.assertIn('BET 1950 AND 1960', data['notes'])
        self.assertEqual(gedcom_import.date_value('29 FEB 1900')[0], '')

    def test_missing_external_media_is_not_fetched(self):
        body = '0 @I1@ INDI\n1 OBJE @O1@\n0 @O1@ OBJE\n1 FILE https://example.invalid/photo.jpg\n2 FORM image/jpeg'
        prepared = tree_import.prepare(minimal(body).encode(), 'external.ged')
        self.assertEqual(prepared['files'], {})
        self.assertEqual(prepared['graph']['nodes'][0]['data']['images'], [])
        self.assertIn(tree_import.MISSING_MEDIA, prepared['warnings'])

    def test_preview_and_commit_endpoints(self):
        # Main's static mount is initialized with the redirected storage from setUp.
        from server.main import app
        from server.import_routes import preview_import, import_tree
        from starlette.datastructures import UploadFile
        self.assertIn('/api/import', app.openapi()['paths'])
        payload, filename = exported(html_export, self.graph, self.root)
        preview = asyncio.run(preview_import(UploadFile(io.BytesIO(payload), filename=filename)))
        self.assertEqual(preview['people'], 5)
        self.assertFalse(storage.WORKSPACES.exists() and list(storage.WORKSPACES.iterdir()))
        result = asyncio.run(import_tree(UploadFile(io.BytesIO(payload), filename=filename), target='', name='Imported'))
        self.assertEqual(result['workspace']['name'], 'Imported')
        self.assertEqual(len(storage.load_graph(result['workspace']['slug'])['nodes']), 7)


if __name__ == '__main__':
    unittest.main()
