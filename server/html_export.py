"""Exportación independiente de Genealogik: HTML offline y ZIP con adjuntos."""
import html
import json
import sys
import tempfile
from pathlib import Path
from string import Template
from zipfile import ZIP_DEFLATED, ZipFile


try:
    from .export_common import select_graph, collect_media
except ImportError:
    from export_common import select_graph, collect_media


def safe_json(value):
    return json.dumps(value, ensure_ascii=False).replace('<', '\\u003c').replace('>', '\\u003e').replace('&', '\\u0026')


def create_export(graph, slug, data_dir, *, root=None, scope='all', include_notes=True, include_media=False, labels=None):
    selected = select_graph(graph, root, scope)
    media = collect_media(selected, slug, data_dir, include_notes=include_notes, include_media=include_media)
    assets = Path(getattr(sys, '_MEIPASS', Path(__file__).parent)) / 'export_assets'
    template = Template((assets / 'viewer.html').read_text(encoding='utf-8'))
    document = template.substitute(
        TITLE=html.escape(str(selected.get('name') or 'Genealogik')),
        GRAPH=safe_json(selected), LABELS=safe_json(labels or {}),
        VIEWER=(assets / 'viewer.js').read_text(encoding='utf-8'))
    output = tempfile.TemporaryFile()
    try:
        if include_media:
            with ZipFile(output, 'w', compression=ZIP_DEFLATED) as archive:
                archive.writestr('index.html', document.encode('utf-8'))
                for destination, source in media.items():
                    archive.write(source, destination)
            filename, content_type = f'genealogik-{slug}-{scope}.zip', 'application/zip'
        else:
            output.write(document.encode('utf-8'))
            filename, content_type = f'genealogik-{slug}-{scope}.html', 'text/html; charset=utf-8'
        output.seek(0)
        return output, filename, content_type
    except BaseException:
        output.close()
        raise
