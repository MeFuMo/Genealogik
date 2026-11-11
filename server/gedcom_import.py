"""Conversión de GEDCOM al modelo de tarjetas y uniones de Genealogik."""
import calendar
import re
from collections import defaultdict

try:
    from .gedcom_reader import read, INVALID
    from .import_layout import arrange
except ImportError:
    from gedcom_reader import read, INVALID
    from import_layout import arrange

MONTHS = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split()
META = {
    'subtitle': ('Subtítulo', 'Subtitle', 'Subtítol', 'Azpititulua', 'Sous-titre', 'Sottotitolo', 'Untertitel'),
    'name': ('Nombre original', 'Original name', 'Nom original', 'Nome orixinal', 'Jatorrizko izena', 'Nom d’origine', 'Nome originale', 'Ursprünglicher Name'),
    'oficio': ('Oficio', 'Occupation', 'Ofici', 'Lanbidea', 'Profession', 'Professione', 'Beruf'),
}
DOUBTFUL = {'Fecha dudosa', 'Uncertain date', 'Data dubtosa', 'Data dubidosa', 'Zalantzazko data', 'Date incertaine', 'Data incerta', 'Unsicheres Datum'}
LOVERS = {'amantes', 'lovers', 'amants', 'maitaleak', 'amanti', 'liebesbeziehung'}


class Notes(list):
    """Limita la expansión de referencias compartidas antes de reservar memoria."""
    def __init__(self, values=(), limit=2_000_000):
        super().__init__()
        self.size, self.limit = 0, limit
        self.extend(values)

    def append(self, value):
        self.size += len(value)
        if self.size > self.limit:
            raise ValueError('El archivo supera el límite de importación.')
        super().append(value)

    def extend(self, values):
        for value in values:
            self.append(value)


def date_value(text):
    raw = text.strip().upper()
    doubtful = bool(re.match(r'^(ABT|CAL|EST) ', raw))
    raw = re.sub(r'^(ABT|CAL|EST) ', '', raw)
    match = re.fullmatch(r'(?:(?:(\d{1,2}) )?([A-Z]{3}) )?(\d{1,4})', raw)
    if not match:
        return '', doubtful
    day, month, year = match.groups()
    if not int(year) or month and month not in MONTHS:
        return '', doubtful
    result = f'{int(year):04}'
    if month:
        index = MONTHS.index(month) + 1
        result += f'-{index:02}'
        if day:
            if not 1 <= int(day) <= calendar.monthrange(int(year), index)[1]:
                return '', doubtful
            result += f'-{int(day):02}'
    return result, doubtful


def convert(payload, filename):
    records, refs, version = read(payload)
    head = records[0]
    own = head.text('SOUR').casefold() == 'genealogik'
    void = '@VOID@' if version.startswith('7.') else None
    people = [r for r in records if r.tag == 'INDI']
    families = [r for r in records if r.tag == 'FAM']
    if len(people) + len(families) > 50000:
        raise ValueError('El archivo supera el límite de importación.')
    if not people or any(not r.xref for r in people + families):
        raise ValueError(INVALID)
    nodes, edges, warnings = [], [], set()
    person_ids = {r.xref: f'p_{i}' for i, r in enumerate(people)}
    family_ids = {r.xref: f'u_{i}' for i, r in enumerate(families)}
    union_ids = set(family_ids.values())
    note_size = 0
    child_families = defaultdict(dict)
    for record in people:
        for famc in record.all('FAMC'):
            if famc.pointer != void:
                child_families[famc.pointer][record.xref] = famc
        for adoption in record.all('ADOP'):
            famc = adoption.first('FAMC')
            if famc and famc.pointer != void:
                child_families[famc.pointer].setdefault(record.xref, None)
    if any(id not in family_ids for id in child_families):
        raise ValueError('Faltan personas o familias referenciadas en el GEDCOM.')

    def resolve(record, seen=None, depth=0):
        if depth > 99:
            raise ValueError(INVALID)
        seen = set() if seen is None else seen
        if record.pointer:
            if record.pointer not in refs or record.pointer in seen:
                return record.pointer
            if refs[record.pointer].tag in ('INDI', 'FAM'):
                return record.pointer
            return resolve(refs[record.pointer], seen | {record.pointer}, depth + 1)
        parts = Notes([record.value] if record.value else [])
        for child in record.children:
            parts.append(f'{child.tag}: {resolve(child, seen, depth + 1)}')
        result = '\n'.join(parts)
        if len(result) > 2_000_000:
            raise ValueError('El archivo supera el límite de importación.')
        return result

    def extra(record, handled):
        values = Notes()
        for child in record.children:
            if child.tag not in handled:
                values.append(f'GEDCOM {child.tag}: {resolve(child)}')
        if values:
            warnings.add('Se ha guardado información adicional de GEDCOM en las notas.')
        return values

    def notes(data, values):
        nonlocal note_size
        data['notes'] = '\n\n'.join(value for value in values if value)
        note_size += len(data['notes'])
        if note_size > 40_000_000:
            raise ValueError('El archivo supera el límite de importación.')

    def media(record, data):
        for obj in record.all('OBJE'):
            obj = refs.get(obj.pointer) if obj.pointer else obj
            if obj is None:
                warnings.add('Hay adjuntos que no se han podido recuperar; no se han descargado archivos externos.')
                continue
            for file in obj.all('FILE'):
                form = file.first('FORM')
                fmt = (form.value if form else '').lower()
                image = fmt.startswith('image/') or fmt in ('jpg', 'jpeg', 'gif', 'png', 'bmp', 'tif', 'webp') or bool(re.search(r'\.(?:jpg|jpeg|png|gif|webp|bmp|tiff?)(?:$|[?#])', file.value, re.I))
                data['images' if image else 'docs'].append(file.value)

    def event(record, tag):
        item = record.first(tag)
        if item is None:
            return {'date': '', 'doubtful': False}, []
        raw = item.text('DATE')
        date, doubtful = date_value(raw)
        event_notes = Notes()
        for note in item.all('NOTE'):
            text = resolve(note)
            if own and text in DOUBTFUL:
                doubtful = True
            else:
                event_notes.append(f'GEDCOM {tag}: {text}')
        if raw and (not date or doubtful):
            event_notes.append(f'GEDCOM {tag} DATE: {raw}')
        event_notes.extend(extra(item, {'DATE', 'NOTE'}))
        date_record = item.first('DATE')
        if date_record:
            event_notes.extend(extra(date_record, set()))
        if not raw and not event_notes and item.value == 'Y':
            event_notes.append(f'GEDCOM {tag}: Y')
        return {'date': date, 'doubtful': doubtful}, event_notes

    for record in people:
        name = record.first('NAME')
        full_name = name.value if name else ''
        if name and not full_name:
            full_name = ' '.join(name.text(key) for key in ('NPFX', 'GIVN', 'SPFX', 'SURN', 'NSFX'))
        data = dict(name=' '.join(full_name.replace('/', ' ').split()), subtitle='', oficio=record.text('OCCU'),
            gender={'M': 'm', 'F': 'f'}.get(record.text('SEX').upper(), 'x'), images=[], docs=[])
        values = Notes()
        if record.text('SEX').upper() not in ('', 'M', 'F', 'U'):
            values.append(f'GEDCOM SEX: {record.text("SEX")}')
        for note in record.all('NOTE') + record.all('SNOTE'):
            text = resolve(note)
            found = False
            if own:
                for field, aliases in META.items():
                    for alias in aliases:
                        if text.startswith(alias + ': '):
                            data[field] = text[len(alias) + 2:]
                            found = True
                            break
            if not found:
                values.append(text)
        for field, tag in (('birth', 'BIRT'), ('death', 'DEAT')):
            data[field], detail = event(record, tag)
            values.extend(detail)
        # Name pieces other than the plain name, and repeated events, stay available.
        if name:
            values.extend(extra(name, set()))
        for duplicate in record.all('NAME')[1:] + record.all('BIRT')[1:] + record.all('DEAT')[1:] + record.all('OCCU')[1:]:
            values.append(f'GEDCOM {duplicate.tag}: {resolve(duplicate)}')
        values.extend(extra(record, {'NAME', 'SEX', 'OCCU', 'BIRT', 'DEAT', 'FAMS', 'FAMC', 'OBJE', 'NOTE', 'SNOTE'}))
        for famc in record.all('FAMC'):
            if famc.text('PEDI').upper() not in ('', 'BIRTH', 'ADOPTED') or famc.text('STAT').upper() not in ('', 'CHALLENGED', 'PROVEN') or famc.all('NOTE'):
                values.append(f'GEDCOM FAMC {famc.pointer}:\n' + '\n'.join(f'{c.tag}: {resolve(c)}' for c in famc.children))
        media(record, data)
        notes(data, values)
        nodes.append(dict(id=person_ids[record.xref], type='person', position={'x': 0, 'y': 0}, data=data))

    def person(ref):
        if ref not in person_ids:
            raise ValueError('Faltan personas o familias referenciadas en el GEDCOM.')
        return person_ids[ref]

    edge_keys, linked_parents = set(), defaultdict(set)

    def link(source, target, source_handle, target_handle, kind=None):
        key = (source, target, source_handle)
        if key in edge_keys:
            return
        edge_keys.add(key)
        edge = dict(id=f'e_{len(edges)}', source=source, target=target, sourceHandle=source_handle, targetHandle=target_handle)
        if kind:
            edge['data'] = {'kind': kind}
        else:
            union, parent = (source, target) if source in union_ids else (target, source)
            linked_parents[union].add(parent)
        edges.append(edge)

    for family in families:
        id = family_ids[family.xref]
        if len(family.all('HUSB')) > 1 or len(family.all('WIFE')) > 1:
            raise ValueError(INVALID)
        marriage = family.first('MARR')
        types = [e.text('TYPE').casefold() for e in family.all('EVEN')]
        kind = 'marriage' if marriage else 'lovers' if any(t in LOVERS for t in types) else 'other'
        marriage_date, detail = event(family, 'MARR' if marriage else 'EVEN')
        divorce, divorce_notes = event(family, 'DIV')
        data = dict(kind=kind, date=marriage_date['date'], divorceDate=divorce['date'], images=[], docs=[])
        values = Notes(resolve(n) for n in family.all('NOTE') + family.all('SNOTE'))
        values.extend(detail)
        values.extend(divorce_notes)
        values.extend(extra(family, {'HUSB', 'WIFE', 'CHIL', 'MARR', 'EVEN', 'DIV', 'OBJE', 'NOTE', 'SNOTE'}))
        for duplicate in family.all('MARR')[1:] + family.all('EVEN')[1:] + family.all('DIV')[1:]:
            values.append(f'GEDCOM {duplicate.tag}: {resolve(duplicate)}')
        media(family, data)
        notes(data, values)
        nodes.append(dict(id=id, type='union', position={'x': 0, 'y': 0}, data=data))
        husband, wife = family.first('HUSB'), family.first('WIFE')
        if husband and husband.pointer != void:
            link(person(husband.pointer), id, 'r', 'sl')
        if wife and wife.pointer != void:
            link(id, person(wife.pointer), 's2', 'l')
        child_refs = {child.pointer for child in family.all('CHIL') if child.pointer != void}
        child_refs.update(child_families[family.xref])
        for child_ref in sorted(child_refs, key=str):
            child = person(child_ref)
            record = refs[child_ref]
            famc = child_families[family.xref].get(child_ref)
            pedigree = famc.text('PEDI').upper() if famc else ''
            status = famc.text('STAT').upper() if famc else ''
            adopted = any(e.first('FAMC') and e.first('FAMC').pointer == family.xref for e in record.all('ADOP'))
            descent = 'adopt' if pedigree == 'ADOPTED' or adopted else 'bio' if pedigree == 'BIRTH' else 'uncertain'
            if status in ('CHALLENGED', 'DISPROVEN'):
                descent = 'uncertain'
            link(id, child, 'kids', 't', descent)
    # A FAMS link may be the only place an external file declares a partner.
    for record in people:
        for fam in record.all('FAMS') + record.all('FAMC'):
            if fam.pointer != void and fam.pointer not in family_ids:
                raise ValueError('Faltan personas o familias referenciadas en el GEDCOM.')
        for fam in record.all('FAMS'):
            if fam.pointer == void:
                continue
            union_id = family_ids[fam.pointer]
            if person_ids[record.xref] not in linked_parents[union_id]:
                occupied = len(linked_parents[union_id])
                if occupied >= 2:
                    raise ValueError(INVALID)
                link(person_ids[record.xref], union_id, 'r', 'sl' if not occupied else 's2')
    additional = Notes((f'GEDCOM {r.tag} {r.xref or ""}:\n{resolve(r)}' for r in records if r.tag not in ('HEAD', 'TRLR', 'INDI', 'FAM', 'OBJE') and not (own and r.tag == 'SUBM')), limit=40_000_000)
    if additional:
        warnings.add('Se ha guardado información adicional de GEDCOM en las notas.')
        first = nodes[0]['data']
        notes(first, [first['notes'], *additional])
    graph = dict(version=1, name=(head.text('NOTE') if own else '') or filename, nodes=nodes, edges=edges)
    arrange(graph)
    return graph, warnings, f'GEDCOM {version}'
