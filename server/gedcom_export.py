"""Intercambio genealógico GEDCOM 5.5.1 y FamilySearch GEDCOM 7.

Standards: https://gedcom.io/specs/
NOTICE: This work comprises, is based on, or is derived from the FAMILYSEARCH
GEDCOM™ Specification, © 1984-2026 Intellectual Reserve, Inc. All rights reserved.
“FAMILYSEARCH GEDCOM™” and “FAMILYSEARCH®” are trademarks of Intellectual Reserve,
Inc. and may not be used except as allowed by the Apache 2.0 license that governs
this work or as expressly authorized in writing and in advance by Intellectual
Reserve, Inc. https://www.apache.org/licenses/LICENSE-2.0
"""
import calendar
import mimetypes
import re
import tempfile
from pathlib import Path
from urllib.parse import unquote
from zipfile import ZIP_DEFLATED, ZipFile

try:
    from .export_common import select_graph, collect_media
except ImportError:
    from export_common import select_graph, collect_media

MONTHS = ('JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC')


class Writer:
    """El texto nunca se interpreta como puntero ni como una nueva estructura."""
    def __init__(self, version):
        self.v7 = version == '7.0'
        self.lines = []

    def raw(self, level, tag, value=''):
        self.lines.append(f'{level} {tag}' + (f' {value}' if value else ''))

    def escape(self, value):
        if self.v7:
            return '@' + value if value.startswith('@') else value
        return value.replace('@', '@@')

    def text(self, level, tag, value):
        # CR and CRLF denote line breaks; strip control characters forbidden by GEDCOM.
        value = str(value).replace('\r\n', '\n').replace('\r', '\n')
        value = ''.join(c for c in value if c in '\n\t' or ord(c) >= 32 and ord(c) != 127)
        for index, line in enumerate(value.split('\n')):
            line_level, line_tag = (level + 1, 'CONT') if index else (level, tag)
            if self.v7:
                self.raw(line_level, line_tag, self.escape(line))
                continue
            # 5.5.1 limits physical lines to 255 characters (including the terminator).
            # Split UTF-8 conservatively by bytes; never cut an escaped @@ pair.
            chunks = []
            limit = 248 - max(len(f'{line_level} {line_tag} '), len(f'{level + 1} CONC '))
            while line:
                end, used = 0, 0
                for char in line:
                    count = len(self.escape(char).encode('utf-8'))
                    if used + count > limit:
                        break
                    used += count
                    end += 1
                if end < len(line):
                    # CONC joins in the middle of a word, preserving its spaces.
                    boundary = end
                    while boundary > 0 and (line[boundary - 1].isspace() or line[boundary].isspace()):
                        boundary -= 1
                    end = boundary or end
                chunks.append(self.escape(line[:end]))
                line = line[end:]
            if not chunks:
                chunks.append('')
            self.raw(line_level, line_tag, chunks[0])
            for extra in chunks[1:]:
                self.raw(level + 1, 'CONC', extra)

    def bytes(self):
        return ('\r\n'.join(self.lines) + '\r\n').encode('utf-8')


def gedcom_date(value):
    """Solo fechas canónicas válidas: no inventa día, mes ni aproximación."""
    match = re.fullmatch(r'(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?', str(value))
    if not match:
        return None
    year, month, day = (int(part) if part else None for part in match.groups())
    if not year or month is not None and not 1 <= month <= 12:
        return None
    if day is not None and not 1 <= day <= calendar.monthrange(year, month)[1]:
        return None
    return ' '.join(str(part) for part in (day, MONTHS[month - 1] if month else None, year) if part is not None)


def family_links(graph):
    nodes = {n['id']: n for n in graph['nodes']}
    families = {id: {'node': n, 'parents': [], 'children': {}} for id, n in nodes.items() if n['type'] == 'union'}
    for edge in graph['edges']:
        source, target = nodes[edge['source']], nodes[edge['target']]
        family, parent = None, None
        if source['type'] == 'union' and target['type'] == 'person':
            family = families[source['id']]
            if edge.get('sourceHandle') == 'kids' and edge.get('targetHandle') == 't':
                family['children'][target['id']] = edge.get('data', {}).get('kind', 'bio')
            elif edge.get('sourceHandle') == 's2' and edge.get('targetHandle') == 'l':
                parent = target['id']
        elif source['type'] == 'person' and target['type'] == 'union' and edge.get('targetHandle') in ('sl', 's2'):
            family, parent = families[target['id']], source['id']
        if parent is not None and parent not in family['parents']:
            family['parents'].append(parent)
    if any(len(family['parents']) > 2 for family in families.values()):
        raise ValueError('GEDCOM admite como máximo dos progenitores por unión. Revisa las uniones con más de dos tarjetas conectadas.')
    return nodes, families


def serialize(graph, version, labels=None):
    labels = labels or {}
    label = lambda key: labels.get(key, key)
    writer = Writer(version)
    v7 = writer.v7
    nodes, families = family_links(graph)
    people = {id: node for id, node in nodes.items() if node['type'] == 'person'}
    person_ids = {id: f'@I{i}@' for i, id in enumerate(people, 1)}
    family_ids = {id: f'@F{i}@' for i, id in enumerate(families, 1)}
    spouse_families, child_families = {}, {}
    for id, family in families.items():
        for parent in family['parents']:
            spouse_families.setdefault(parent, []).append(family_ids[id])
        for child, kind in family['children'].items():
            child_families.setdefault(child, []).append((family_ids[id], kind))
    media_ids = {}
    for node in nodes.values():
        for slot in ('images', 'docs'):
            for path in node.get('data', {}).get(slot, []):
                media_ids.setdefault(path, f'@O{len(media_ids) + 1}@')

    writer.raw(0, 'HEAD')
    writer.raw(1, 'GEDC')
    writer.raw(2, 'VERS', version)
    if not v7:
        writer.raw(2, 'FORM', 'LINEAGE-LINKED')
    writer.raw(1, 'SOUR', 'Genealogik')
    if not v7:
        writer.raw(1, 'CHAR', 'UTF-8')
        writer.raw(1, 'SUBM', '@S1@')
    writer.text(1, 'NOTE', graph.get('name') or 'Genealogik')
    if not v7:
        # A 5.5.1 submitter record is mandatory; no personal identity is invented.
        writer.raw(0, '@S1@ SUBM')
        writer.text(1, 'NAME', 'Genealogik')

    def date_event(tag, raw, doubtful=False, happened=False):
        if not raw and not doubtful and not happened:
            return
        date = gedcom_date(raw) if raw else None
        writer.raw(1, tag, 'Y' if happened and not raw else '')
        if date:
            writer.raw(2, 'DATE', date)
        elif raw:
            writer.text(2, 'NOTE', f'{label("Fecha")}: {raw}')
        if doubtful:
            writer.text(2, 'NOTE', label('Fecha dudosa'))

    def attachments(data):
        for path in dict.fromkeys(data.get('images', []) + data.get('docs', [])):
            writer.raw(1, 'OBJE', media_ids[path])

    for id, node in people.items():
        data = node.get('data', {})
        writer.raw(0, person_ids[id] + ' INDI')
        if data.get('name'):
            name = ' '.join(str(data['name']).replace('/', ' ').split())
            if not v7:
                name = name[:120]
            if name:
                writer.text(1, 'NAME', name)
            if name != data['name']:
                writer.text(1, 'NOTE', f'{label("Nombre original")}: {data["name"]}')
        writer.raw(1, 'SEX', {'m': 'M', 'f': 'F'}.get(data.get('gender'), 'U'))
        if data.get('subtitle'):
            writer.text(1, 'NOTE', f'{label("Subtítulo")}: {data["subtitle"]}')
        if data.get('oficio'):
            occupation = str(data['oficio'])
            writer.text(1, 'OCCU', occupation if v7 else occupation[:90])
            if not v7 and len(occupation) > 90:
                writer.text(1, 'NOTE', f'{label("Oficio")}: {occupation}')
        for field, tag in (('birth', 'BIRT'), ('death', 'DEAT')):
            event = data.get(field) or {}
            date_event(tag, event.get('date', ''), event.get('doubtful', False))
        for family_id, kind in child_families.get(id, []):
            writer.raw(1, 'FAMC', family_id)
            if kind in ('bio', 'adopt'):
                value = 'birth' if kind == 'bio' else 'adopted'
                writer.raw(2, 'PEDI', value.upper() if v7 else value)
            if kind == 'uncertain':
                writer.raw(2, 'STAT', 'CHALLENGED' if v7 else 'challenged')
        for family_id in spouse_families.get(id, []):
            writer.raw(1, 'FAMS', family_id)
        if data.get('notes'):
            writer.text(1, 'NOTE', data['notes'])
        attachments(data)

    for id, family in families.items():
        writer.raw(0, family_ids[id] + ' FAM')
        parents = family['parents'][:]
        if parents and nodes[parents[0]].get('data', {}).get('gender') == 'f':
            parents.reverse()
        for index, parent in enumerate(parents):
            # HUSB/WIFE are GEDCOM's two slots, not an inferred sex or gender.
            role = 'WIFE' if len(parents) == 1 and nodes[parent].get('data', {}).get('gender') == 'f' else ('HUSB', 'WIFE')[index]
            writer.raw(1, role, person_ids[parent])
        for child in family['children']:
            writer.raw(1, 'CHIL', person_ids[child])
        data = family['node'].get('data', {})
        if data.get('kind') == 'marriage':
            date_event('MARR', data.get('date', ''), happened=True)
        else:
            writer.raw(1, 'EVEN')
            writer.text(2, 'TYPE', label('Amantes' if data.get('kind') == 'lovers' else 'Otro vínculo'))
            if data.get('date'):
                date = gedcom_date(data['date'])
                if date:
                    writer.raw(2, 'DATE', date)
                else:
                    writer.text(2, 'NOTE', f'{label("Fecha")}: {data["date"]}')
        date_event('DIV', data.get('divorceDate', ''))
        if data.get('notes'):
            writer.text(1, 'NOTE', data['notes'])
        attachments(data)

    for path, id in media_ids.items():
        writer.raw(0, id + ' OBJE')
        writer.text(1, 'FILE', path)
        writer.raw(2, 'FORM', mimetypes.guess_type(unquote(path))[0] or 'application/octet-stream')
        writer.text(2, 'TITL', Path(unquote(path)).name)
    writer.raw(0, 'TRLR')
    return writer.bytes()


def create_export(graph, slug, data_dir, *, version='5.5.1', root=None, scope='all', include_notes=True, include_media=False, labels=None):
    if version not in ('5.5.1', '7.0'):
        raise ValueError('Versión GEDCOM no válida.')
    if version == '5.5.1' and include_media:
        raise ValueError('GEDCOM 5.5.1 se exporta sin adjuntos. Elige GEDCOM 7 para incluirlos.')
    selected = select_graph(graph, root, scope)
    media = collect_media(selected, slug, data_dir, include_notes=include_notes, include_media=include_media)
    document = serialize(selected, version, labels)
    output = tempfile.TemporaryFile()
    try:
        if include_media:
            with ZipFile(output, 'w', compression=ZIP_DEFLATED) as archive:
                archive.writestr('gedcom.ged', document)
                for destination, source in media.items():
                    archive.write(source, destination)
            extension, content_type = 'gdz', 'application/vnd.familysearch.gedzip'
        else:
            output.write(document)
            extension, content_type = 'ged', 'text/vnd.familysearch.gedcom'
        output.seek(0)
        return output, f'genealogik-{slug}-{scope}-{version}.{extension}', content_type
    except BaseException:
        output.close()
        raise
