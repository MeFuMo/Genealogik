"""Análisis de archivos de importación. Esta fase nunca escribe en data/."""
import io
import json
import math
import re
import stat
from html.parser import HTMLParser
from pathlib import PurePosixPath
from urllib.parse import unquote, urlsplit
from zipfile import BadZipFile, ZipFile

try:
    from . import storage, gedcom_import
    from .gedcom_reader import INVALID
except ImportError:
    import storage, gedcom_import
    from gedcom_reader import INVALID

MAX_UPLOAD = 100 * 1024 * 1024
MAX_DOCUMENT = 20 * 1024 * 1024
MAX_EXPANDED = 250 * 1024 * 1024
LIMIT = 'El archivo supera el límite de importación.'
MISSING_MEDIA = 'Hay adjuntos que no se han podido recuperar; no se han descargado archivos externos.'


class GraphScript(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.inside = False
        self.parts = []
        self.count = 0

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'script' and attrs.get('id') == 'graph-data' and attrs.get('type') == 'application/json':
            self.inside = True
            self.count += 1

    def handle_endtag(self, tag):
        if tag == 'script':
            self.inside = False

    def handle_data(self, data):
        if self.inside:
            self.parts.append(data)


def string(value):
    if not isinstance(value, str):
        raise ValueError(INVALID)
    return value


def clean_graph(graph):
    if not isinstance(graph, dict) or not isinstance(graph.get('nodes'), list) or not isinstance(graph.get('edges'), list):
        raise ValueError(INVALID)
    if len(graph['nodes']) > 50000 or len(graph['edges']) > 150000:
        raise ValueError(LIMIT)
    nodes, edges, ids = [], [], {}
    for raw in graph['nodes']:
        if not isinstance(raw, dict) or raw.get('type') not in ('person', 'union'):
            raise ValueError(INVALID)
        id = string(raw.get('id'))
        if not id or id in ids:
            raise ValueError(INVALID)
        position = raw.get('position')
        if not isinstance(position, dict) or any(isinstance(position.get(k), bool) or not isinstance(position.get(k), (int, float)) or not math.isfinite(position[k]) or abs(position[k]) > 100_000_000 for k in ('x', 'y')):
            raise ValueError(INVALID)
        source = raw.get('data')
        if not isinstance(source, dict):
            raise ValueError(INVALID)
        data = {key: string(source.get(key, '')) for key in ('notes', 'subtitle', 'oficio')}
        if raw['type'] == 'person':
            data['name'] = string(source.get('name', ''))
            data['gender'] = source.get('gender', 'x')
            if data['gender'] not in ('m', 'f', 'x'):
                raise ValueError(INVALID)
            for key in ('birth', 'death'):
                event = source.get(key, {})
                if not isinstance(event, dict) or not isinstance(event.get('doubtful', False), bool):
                    raise ValueError(INVALID)
                data[key] = {'date': string(event.get('date', '')), 'doubtful': event.get('doubtful', False)}
        else:
            data.update(kind=source.get('kind', 'other'), date=string(source.get('date', '')), divorceDate=string(source.get('divorceDate', '')))
            if data['kind'] not in ('marriage', 'lovers', 'other'):
                raise ValueError(INVALID)
        for slot in ('images', 'docs'):
            paths = source.get(slot, [])
            if not isinstance(paths, list) or any(not isinstance(p, str) for p in paths):
                raise ValueError(INVALID)
            data[slot] = list(dict.fromkeys(paths))
        node = dict(id=id, type=raw['type'], position={k: position[k] for k in ('x', 'y')}, data=data)
        nodes.append(node)
        ids[id] = node
    if not any(n['type'] == 'person' for n in nodes):
        raise ValueError(INVALID)
    edge_ids = set()
    for raw in graph['edges']:
        if not isinstance(raw, dict):
            raise ValueError(INVALID)
        source, target = ids.get(raw.get('source')), ids.get(raw.get('target'))
        if not source or not target or source is target:
            raise ValueError(INVALID)
        sh, th = raw.get('sourceHandle'), raw.get('targetHandle')
        descent = source['type'] == 'union' and target['type'] == 'person' and sh == 'kids' and th == 't'
        spouse = source['type'] == 'person' and target['type'] == 'union' and sh in ('l', 'r') and th in ('sl', 's2') or source['type'] == 'union' and target['type'] == 'person' and sh == 's2' and th == 'l'
        if not descent and not spouse:
            raise ValueError(INVALID)
        id = string(raw.get('id'))
        if not id or id in edge_ids:
            raise ValueError(INVALID)
        edge_ids.add(id)
        edge = dict(id=id, source=source['id'], target=target['id'], sourceHandle=sh, targetHandle=th)
        if descent:
            kind = raw.get('data', {}).get('kind', 'bio')
            if kind not in ('bio', 'adopt', 'uncertain'):
                raise ValueError(INVALID)
            edge['data'] = {'kind': kind}
        edges.append(edge)
    return dict(version=1, name=string(graph.get('name', '')), nodes=nodes, edges=edges)


def archive_path(value):
    path = PurePosixPath(value)
    if not value or value.startswith('/') or '\\' in value or ':' in value or any(part in ('.', '..') for part in value.split('/')) or any(ord(c) < 32 for c in value):
        raise ValueError('El ZIP contiene rutas o archivos no permitidos.')
    return path.as_posix()


def prepare(payload, filename):
    if len(payload) > MAX_UPLOAD:
        raise ValueError(LIMIT)
    extension = PurePosixPath(filename.replace('\\', '/')).suffix.lower()
    if extension not in ('.ged', '.html', '.htm', '.zip', '.gdz'):
        raise ValueError('Formato de importación no compatible.')
    archive, entries, document, prefix = None, {}, payload, ''
    warnings = set()
    try:
        if extension in ('.zip', '.gdz'):
            archive = ZipFile(io.BytesIO(payload))
            infos = archive.infolist()
            if len(infos) > 10000 or sum(info.file_size for info in infos) > MAX_EXPANDED:
                raise ValueError(LIMIT)
            for info in infos:
                archive_path(info.orig_filename.rstrip('/'))
                name = archive_path(info.filename.rstrip('/'))
                if name in entries or info.flag_bits & 1 or stat.S_ISLNK(info.external_attr >> 16):
                    raise ValueError('El ZIP contiene rutas o archivos no permitidos.')
                if not info.is_dir():
                    entries[name] = info
            mains = [name for name in entries if name == 'gedcom.ged']
            if not mains:
                mains = [name for name in entries if PurePosixPath(name).name.lower() == 'index.html']
            if not mains:
                mains = [name for name in entries if name.lower().endswith('.ged')]
            if len(mains) != 1:
                raise ValueError('El ZIP debe contener un único árbol HTML o GEDCOM.')
            main = mains[0]
            if entries[main].file_size > MAX_DOCUMENT:
                raise ValueError(LIMIT)
            document = archive.read(entries[main])
            extension = PurePosixPath(main).suffix.lower()
            prefix = str(PurePosixPath(main).parent)
            prefix = '' if prefix == '.' else prefix + '/'
        if len(document) > MAX_DOCUMENT:
            raise ValueError(LIMIT)
        stem = PurePosixPath(filename.replace('\\', '/')).stem
        if extension == '.ged':
            graph, notices, format = gedcom_import.convert(document, stem)
            warnings.update(notices)
        else:
            parser = GraphScript()
            parser.feed(document.decode('utf-8-sig'))
            if parser.count != 1 or parser.inside:
                raise ValueError(INVALID)
            graph = json.loads(''.join(parser.parts))
            format = 'HTML Genealogik'
        graph = clean_graph(graph)
        if not graph['name'].strip():
            graph['name'] = stem or 'Genealogik'
        files = {}
        for node in graph['nodes']:
            for slot in ('images', 'docs'):
                paths = []
                for reference in node['data'][slot]:
                    url = urlsplit(reference)
                    if url.scheme or url.netloc or not archive:
                        warnings.add(MISSING_MEDIA)
                        continue
                    name = archive_path(prefix + unquote(url.path))
                    if name not in entries or PurePosixPath(name).suffix.lower() not in storage.MEDIA_EXTS:
                        warnings.add(MISSING_MEDIA)
                        continue
                    if name not in files:
                        if entries[name].file_size > MAX_UPLOAD:
                            raise ValueError(LIMIT)
                        files[name] = archive.read(entries[name])
                    paths.append(name)
                node['data'][slot] = paths
        return {'graph': graph, 'files': files, 'warnings': sorted(warnings), 'format': format}
    except (BadZipFile, UnicodeError, json.JSONDecodeError, RecursionError, KeyError, TypeError, AttributeError, OverflowError, NotImplementedError) as error:
        raise ValueError(INVALID) from error
    finally:
        if archive:
            archive.close()


def summary(prepared):
    graph = prepared['graph']
    return {'name': graph['name'], 'format': prepared['format'], 'warnings': prepared['warnings'],
        'people': sum(n['type'] == 'person' for n in graph['nodes']),
        'unions': sum(n['type'] == 'union' for n in graph['nodes']), 'files': len(prepared['files'])}
