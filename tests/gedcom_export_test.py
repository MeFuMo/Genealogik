"""Conversión y privacidad GEDCOM con datos ficticios; nunca usa data/."""
import asyncio
import copy
import re
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import unquote
from zipfile import ZipFile

from server.gedcom_export import create_export, gedcom_date
from tests.html_export_test import fixture


def sample_graph():
    graph = fixture()
    people = {n['id']: n for n in graph['nodes'] if n['type'] == 'person'}
    people['father']['data'].update(name='José García López', gender='m', subtitle='el carpintero')
    people['mother']['data'].update(name='Françoise Müller', gender='f')
    people['root']['data'].update(name='María García', gender='x', notes='Primera línea\n@I1@ no es un puntero\nCorreo: a@b.es\n\n' + 'Árbol 漢字 🧬 @ ' * 90)
    people['root']['data']['birth']['date'] = '1924-02-29'
    people['root']['data']['death']['date'] = '1999-07'
    graph['edges'][3]['data'] = {'kind': 'uncertain'}
    graph['edges'][-1]['data'] = {'kind': 'adopt'}
    return graph


def parse(document):
    """Pequeño lector para comprobar enlaces y valores, no para validar el estándar."""
    records, stack = [], []
    for line in document.splitlines():
        match = re.fullmatch(r'(\d+) (?:(@[^@]+@) )?([A-Z0-9_]+)(?: (.*))?', line)
        if not match:
            raise AssertionError(f'Invalid line: {line!r}')
        level, id, tag, value = match.groups()
        level = int(level)
        node = dict(id=id, tag=tag, value=value or '', sub=[])
        if tag in ('CONT', 'CONC'):
            stack[level - 1]['value'] += ('\n' if tag == 'CONT' else '') + (value or '')
            continue
        if level == 0:
            records.append(node)
        else:
            stack[level - 1]['sub'].append(node)
        stack[level:] = [node]
    return records


def children(node, tag):
    return [n for n in node['sub'] if n['tag'] == tag]


class GedcomExportTests(unittest.TestCase):
    def export(self, version, graph=None, **options):
        file, name, mime = create_export(graph or sample_graph(), 'fixture', '.', version=version, **options)
        with file:
            return file.read().decode('utf-8'), name, mime

    def test_versions_and_reciprocal_family_links(self):
        for version in ('5.5.1', '7.0'):
            with self.subTest(version=version):
                graph = sample_graph()
                original = copy.deepcopy(graph)
                document, name, _ = self.export(version, graph)
                self.assertTrue(name.endswith(f'{version}.ged'))
                self.assertIn(f'2 VERS {version}\r\n', document)
                records = parse(document)
                self.assertEqual(records[0]['tag'], 'HEAD')
                self.assertEqual(records[-1]['tag'], 'TRLR')
                people = {n['id']: n for n in records if n['tag'] == 'INDI'}
                families = {n['id']: n for n in records if n['tag'] == 'FAM'}
                self.assertEqual((len(people), len(families)), (5, 2))
                for person_id, person in people.items():
                    for link in children(person, 'FAMS'):
                        family = families[link['value']]
                        self.assertIn(person_id, [n['value'] for n in family['sub'] if n['tag'] in ('HUSB', 'WIFE')])
                    for link in children(person, 'FAMC'):
                        self.assertIn(person_id, [n['value'] for n in children(families[link['value']], 'CHIL')])
                self.assertIn('1 NAME José García López', document)
                self.assertNotIn(' SURN ', document)  # No guessing surname boundaries.
                self.assertIn('2 DATE 29 FEB 1924', document)
                self.assertIn('2 DATE JUL 1999', document)
                self.assertIn('2 NOTE Fecha dudosa', document)
                self.assertIn('1 DIV\r\n2 DATE 1930', document)
                self.assertIn('2 PEDI ' + ('ADOPTED' if version == '7.0' else 'adopted'), document)
                self.assertIn('2 STAT ' + ('CHALLENGED' if version == '7.0' else 'challenged'), document)
                self.assertIn('1 SEX U', document)
                self.assertNotIn(' ABT ', document)
                self.assertEqual(graph, original)

    def test_text_escaping_and_long_multiline_notes(self):
        for version in ('5.5.1', '7.0'):
            document, _, _ = self.export(version)
            self.assertIn('2 CONT @@I1@', document) if version == '7.0' else self.assertIn('2 CONT @@I1@@', document)
            self.assertIn('a@b.es' if version == '7.0' else 'a@@b.es', document)
            records = parse(document)
            root = next(n for n in records if n['id'] == '@I3@')
            note = next(n['value'] for n in children(root, 'NOTE') if n['value'].startswith('Primera línea'))
            if version != '7.0':
                note = note.replace('@@', '@')
                self.assertTrue(all(len(line.encode('utf-8')) + 2 <= 255 for line in document.splitlines()))
                self.assertIn('\r\n2 CONC ', document)
            else:
                note = '\n'.join(line[1:] if line.startswith('@@') else line for line in note.split('\n'))
                self.assertNotIn('\r\n2 CONC', document)
            self.assertEqual(note, sample_graph()['nodes'][3]['data']['notes'])

    def test_branches_notes_and_no_media_references(self):
        graph = sample_graph()
        graph['nodes'][3]['data']['docs'] = ['/data/workspaces/fixture/media/private.pdf']
        expected = {'all': 5, 'ancestors': 3, 'descendants': 2, 'both': 4}
        for version in ('5.5.1', '7.0'):
            for scope, count in expected.items():
                document, _, _ = self.export(version, graph, scope=scope, root='root', include_notes=False)
                self.assertEqual(sum(n['tag'] == 'INDI' for n in parse(document)), count)
                self.assertNotIn('Primera línea', document)
                self.assertNotIn('Nota privada', document)
                self.assertNotIn('private.pdf', document)
                self.assertNotIn(' OBJE', document)
                self.assertNotIn('/data/', document)
                if scope != 'all':
                    self.assertNotIn('1 NAME sibling', document)
        with self.assertRaises(ValueError):
            self.export('5.5.1', graph, include_media=True)

    def test_monoparental_same_sex_and_nonmarital_relationships(self):
        graph = sample_graph()
        graph['nodes'][0]['data']['gender'] = 'f'
        graph['nodes'][2]['data']['kind'] = 'lovers'
        graph['nodes'][5]['data'].update(kind='other', date='', divorceDate='')
        graph['nodes'][3]['data']['gender'] = 'f'
        for version in ('5.5.1', '7.0'):
            document, _, _ = self.export(version, graph)
            families = [n for n in parse(document) if n['tag'] == 'FAM']
            self.assertEqual(len(children(families[0], 'HUSB')), 1)
            self.assertEqual(len(children(families[0], 'WIFE')), 1)
            self.assertEqual(children(families[1], 'HUSB'), [])
            self.assertEqual(children(families[1], 'WIFE')[0]['value'], '@I3@')
            self.assertNotIn('1 MARR', document)
            self.assertIn('2 TYPE Amantes', document)
        graph['edges'].append(dict(id='third', source='child', target='parents', sourceHandle='r', targetHandle='s2'))
        with self.assertRaisesRegex(ValueError, 'dos progenitores'):
            self.export('7.0', graph)

    def test_dates_and_noncanonical_values_are_not_invented(self):
        for raw, expected in [('1900', '1900'), ('1900-01', 'JAN 1900'), ('2000-02-29', '29 FEB 2000'),
                ('1900-02-29', None), ('0000', None), ('1900-00', None), ('1900-01-00', None), ('antes de 1900', None)]:
            self.assertEqual(gedcom_date(raw), expected)
        graph = sample_graph()
        graph['nodes'][3]['data']['birth']['date'] = 'antes de 1900'
        for version in ('5.5.1', '7.0'):
            document, _, _ = self.export(version, graph)
            self.assertIn('antes de 1900', document)
            self.assertNotIn('DATE antes', document)

    def test_gedzip_safe_paths_deduplication_and_subset(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            media = root / 'workspaces/fixture/media'
            media.mkdir(parents=True)
            (media / 'fóto #1.png').write_bytes(b'photo')
            (media / 'private.pdf').write_bytes(b'not selected')
            graph = sample_graph()
            graph['nodes'][3]['data']['images'] = ['/data/workspaces/fixture/media/f%C3%B3to%20%231.png'] * 2
            graph['nodes'][4]['data']['docs'] = ['/data/workspaces/fixture/media/private.pdf']
            file, filename, _ = create_export(graph, 'fixture', root, version='7.0', root='root', scope='ancestors', include_media=True)
            with file, ZipFile(file) as archive:
                self.assertEqual(set(archive.namelist()), {'gedcom.ged', 'media/fóto #1.png'})
                self.assertIsNone(archive.testzip())
                document = archive.read('gedcom.ged').decode('utf-8')
                self.assertEqual(document.count('0 @O1@ OBJE'), 1)
                self.assertEqual(document.count('1 OBJE @O1@'), 1)
                self.assertIn('2 FORM image/png', document)
                for path in re.findall(r'^1 FILE (.*)$', document.replace('\r', ''), re.M):
                    self.assertIn(unquote(path), archive.namelist())
            self.assertTrue(filename.endswith('.gdz'))
            for path in ['../../../../outside', '%2e%2e/%2e%2e/outside', 'missing.pdf']:
                graph['nodes'][3]['data']['images'] = ['/data/workspaces/fixture/media/' + path]
                with self.assertRaises(ValueError):
                    create_export(graph, 'fixture', root, version='7.0', include_media=True)

    def test_api_stream_and_validation(self):
        from server import storage
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)
            with patch.multiple(storage, DATA_DIR=path, WORKSPACES=path / 'workspaces', TRASH=path / '_trash'):
                from server.main import api_export_gedcom, GedcomExportIn
                from fastapi import HTTPException
                from pydantic import ValidationError
                slug = storage.create_workspace('Fixture')['slug']
                storage.save_graph(slug, sample_graph())
                original = (storage.WORKSPACES / slug / 'graph.json').read_bytes()
                for version in ('5.5.1', '7.0'):
                    response = api_export_gedcom(slug, GedcomExportIn(version=version, scope='ancestors', root='root'))
                    async def read():
                        return b''.join([chunk async for chunk in response.body_iterator])
                    content = asyncio.run(read()).decode('utf-8')
                    self.assertIn(f'2 VERS {version}', content)
                    self.assertIn('.ged"', response.headers['content-disposition'])
                self.assertEqual((storage.WORKSPACES / slug / 'graph.json').read_bytes(), original)
                with self.assertRaises(HTTPException) as error:
                    api_export_gedcom(slug, GedcomExportIn(include_media=True))
                self.assertEqual(error.exception.status_code, 400)
                with self.assertRaises(ValidationError):
                    GedcomExportIn(version='invalid')


if __name__ == '__main__':
    unittest.main()
