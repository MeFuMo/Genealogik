"""Exportación con datos ficticios, sin acceder a data/."""
import copy
import json
import re
import tempfile
import unittest
import asyncio
from pathlib import Path
from zipfile import ZipFile
from unittest.mock import patch
from server.html_export import create_export, select_graph


def fixture():
    def person(id, x, y):
        return dict(id=id, type='person', position=dict(x=x, y=y), data=dict(
            name=id, oficio='Carpintero' if id == 'root' else '', notes='Nota privada',
            birth=dict(date='1900', doubtful=True), death=dict(date='1980'), images=[], docs=[]))
    def union(id, x, y):
        return dict(id=id, type='union', position=dict(x=x, y=y), data=dict(kind='marriage', date='1920', divorceDate='1930'))
    def edge(s, t, sh, th):
        return dict(id=s+'-'+t, source=s, target=t, sourceHandle=sh, targetHandle=th)
    return dict(name='Prueba <segura>', version=1, nodes=[
        person('father', 0, 0), person('mother', 500, 0), union('parents', 350, 40),
        person('root', 0, 250), person('sibling', 500, 250), union('family', 350, 290), person('child', 0, 500)
    ], edges=[edge('father', 'parents', 'r', 'sl'), edge('parents', 'mother', 's2', 'l'),
        edge('parents', 'root', 'kids', 't'), edge('parents', 'sibling', 'kids', 't'),
        edge('root', 'family', 'r', 'sl'), edge('family', 'child', 'kids', 't')])


def embedded(document):
    return json.loads(re.search(r'<script id="graph-data" type="application/json">(.*?)</script>', document, re.S)[1])


class HtmlExportTests(unittest.TestCase):
    def test_api_download_and_invalid_branch(self):
        from server import storage
        # Import main only after redirecting storage: even its static mount is isolated.
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)
            with patch.multiple(storage, DATA_DIR=path, WORKSPACES=path / 'workspaces', TRASH=path / '_trash'):
                from server.main import api_export_html, HtmlExportIn
                from fastapi import HTTPException
                workspace = storage.create_workspace('Fixture')
                storage.save_graph(workspace['slug'], fixture())
                response = api_export_html(workspace['slug'], HtmlExportIn(scope='ancestors', root='root'))
                async def read():
                    return b''.join([chunk async for chunk in response.body_iterator])
                document = asyncio.run(read()).decode('utf-8')
                self.assertIn('attachment;', response.headers['content-disposition'])
                self.assertEqual({n['id'] for n in embedded(document)['nodes']}, {'root', 'father', 'mother', 'parents'})
                with self.assertRaises(HTTPException) as error:
                    api_export_html(workspace['slug'], HtmlExportIn(scope='ancestors', root='missing'))
                self.assertEqual(error.exception.status_code, 400)

    def test_scope_and_cycles(self):
        graph = fixture()
        expected = {'ancestors': {'root', 'father', 'mother', 'parents'},
            'descendants': {'root', 'family', 'child'},
            'both': {'root', 'father', 'mother', 'parents', 'family', 'child'}}
        for scope, ids in expected.items():
            selected = select_graph(graph, 'root', scope)
            self.assertEqual({n['id'] for n in selected['nodes']}, ids)
            self.assertTrue(all(e['source'] in ids and e['target'] in ids for e in selected['edges']))
        # A cycle is finite and never loops forever.
        graph['edges'].append(dict(id='cycle', source='family', target='root', sourceHandle='kids', targetHandle='t'))
        self.assertEqual({n['id'] for n in select_graph(graph, 'root', 'descendants')['nodes']}, expected['descendants'])
        with self.assertRaises(ValueError):
            select_graph(graph, 'absent', 'ancestors')
        self.assertEqual(len(select_graph(dict(name='Empty', nodes=[], edges=[]), None, 'all')['nodes']), 0)

    def test_html_is_standalone_safe_and_does_not_mutate(self):
        graph = fixture()
        graph['nodes'][0]['data']['name'] = '</script><img src=x onerror=alert(1)>'
        graph['nodes'][0]['data']['images'] = ['/data/workspaces/test/media/photo.png']
        original = copy.deepcopy(graph)
        file, name, mime = create_export(graph, 'test', '.', include_notes=False)
        with file:
            document = file.read().decode('utf-8')
        self.assertTrue(name.endswith('.html'))
        self.assertIn('text/html', mime)
        self.assertNotIn('</script><img', document)
        self.assertNotIn('<script src=', document)
        self.assertNotIn('/api/', document)
        selected = embedded(document)
        self.assertEqual(selected['nodes'][0]['data']['name'], original['nodes'][0]['data']['name'])
        self.assertTrue(all(not n['data'].get('notes') for n in selected['nodes']))
        self.assertEqual(selected['nodes'][0]['data']['images'], [])
        self.assertEqual(graph, original)

    def test_zip_contains_only_branch_attachments(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            media = root / 'workspaces/test/media'
            media.mkdir(parents=True)
            (media / 'fóto.png').write_bytes(b'photo')
            (media / 'private.txt').write_text('not exported')
            graph = fixture()
            graph['nodes'][3]['data']['images'] = ['/data/workspaces/test/media/f%C3%B3to.png']
            graph['nodes'][4]['data']['docs'] = ['/data/workspaces/test/media/private.txt']
            file, name, _ = create_export(graph, 'test', root, root='root', scope='ancestors', include_media=True)
            with file, ZipFile(file) as archive:
                self.assertEqual(set(archive.namelist()), {'index.html', 'media/fóto.png'})
                self.assertEqual(archive.read('media/fóto.png'), b'photo')
                self.assertEqual(archive.testzip(), None)
                exported = embedded(archive.read('index.html').decode('utf-8'))
                self.assertIn('media/f%C3%B3to.png', next(n for n in exported['nodes'] if n['id'] == 'root')['data']['images'])
            self.assertTrue(name.endswith('.zip'))
            self.assertEqual((media / 'private.txt').read_text(), 'not exported')
            for invalid in ['../../../../outside.txt', '%2e%2e/%2e%2e/outside.txt', 'missing.png']:
                graph['nodes'][3]['data']['images'] = ['/data/workspaces/test/media/' + invalid]
                with self.assertRaises(ValueError):
                    create_export(graph, 'test', root, root='root', scope='ancestors', include_media=True)


if __name__ == '__main__':
    unittest.main()
