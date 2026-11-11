"""Lectura de la estructura GEDCOM, sin ejecutar ni seguir recursos externos."""
import re
import unicodedata
from dataclasses import dataclass, field

INVALID = 'El archivo no es un árbol válido o está dañado.'
ENCODING = 'El archivo usa una codificación no compatible.'


@dataclass
class Record:
    tag: str
    value: str = ''
    xref: str | None = None
    pointer: str | None = None
    children: list = field(default_factory=list)

    def all(self, tag):
        return [child for child in self.children if child.tag == tag]

    def first(self, tag):
        return next((child for child in self.children if child.tag == tag), None)

    def text(self, tag, default=''):
        record = self.first(tag)
        return record.value if record else default


def decode(data):
    try:
        if data.startswith((b'\xff\xfe', b'\xfe\xff')):
            return data.decode('utf-16')
        if data.startswith(b'0\x00 \x00'):
            return data.decode('utf-16-le')
        if data.startswith(b'\x000\x00 '):
            return data.decode('utf-16-be')
        # The declaration is ASCII-compatible even in ANSEL; do not guess on errors.
        header = re.search(rb'(?:^|[\r\n])1 CHAR ([^\r\n]+)', data[:65536])
        charset = header[1].strip().upper() if header else b'UTF-8'
        codecs = {b'UTF-8': 'utf-8-sig', b'ASCII': 'ascii', b'ANSI': 'cp1252', b'ANSEL': 'gedcom'}
        if charset not in codecs:
            raise ValueError(ENCODING)
        if charset == b'ANSEL':
            import ansel
            ansel.register()
        return unicodedata.normalize('NFC', data.decode(codecs[charset]))
    except (UnicodeError, LookupError) as error:
        raise ValueError(ENCODING) from error


def read(data):
    records, stack, identifiers = [], [], {}
    lines = decode(data).splitlines()
    if len(lines) > 1_000_000:
        raise ValueError('El archivo supera el límite de importación.')
    for line in lines:
        if '\x00' in line:
            raise ValueError(INVALID)
        if not line.strip():
            continue
        match = re.fullmatch(r'(\d{1,2}) (?:(@[^@\s]+@) )?([A-Za-z_][A-Za-z0-9_]*)(?: (.*))?', line)
        if not match:
            raise ValueError(INVALID)
        level, xref, tag, value = match.groups()
        level, tag, value = int(level), tag.upper(), value or ''
        if level > len(stack) or xref and level != 0:
            raise ValueError(INVALID)
        if tag in ('CONT', 'CONC'):
            if not level or xref or stack[level - 1].children or re.fullmatch(r'@[^@\s]+@', stack[level - 1].value):
                raise ValueError(INVALID)
            stack[level - 1].value += ('\n' if tag == 'CONT' else '\x00') + value
            continue
        record = Record(tag, value, xref)
        if xref:
            if xref in identifiers:
                raise ValueError(INVALID)
            identifiers[xref] = record
        if level:
            stack[level - 1].children.append(record)
        else:
            records.append(record)
        stack[level:] = [record]
    if len(records) < 2 or records[0].tag != 'HEAD' or records[-1].tag != 'TRLR' or any(r.tag in ('HEAD', 'TRLR') for r in records[1:-1]):
        raise ValueError(INVALID)
    gedc = records[0].first('GEDC')
    version = gedc.text('VERS') if gedc else ''
    if version not in ('5.5', '5.5.1') and not re.fullmatch(r'7\.0(?:\.\d+)?', version):
        raise ValueError('La versión GEDCOM no es compatible.')
    v7 = version.startswith('7.')
    todo = records[:]
    while todo:
        record = todo.pop()
        todo.extend(record.children)
        if re.fullmatch(r'@[^@\s]+@', record.value):
            record.pointer = record.value
            record.value = ''
        else:
            parts = re.split('(\n|\x00)', record.value)
            if v7 and '\x00' in parts:
                raise ValueError(INVALID)
            record.value = ''.join(part if part in ('\n', '\x00') else
                (part[1:] if v7 and part.startswith('@@') else part if v7 else part.replace('@@', '@')) for part in parts).replace('\x00', '')
    return records, identifiers, version
