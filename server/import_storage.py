"""Publicación atómica de una importación nueva o añadida a un árbol existente."""
import copy
import json
import os
import shutil
import tempfile
import uuid
from pathlib import Path

try:
    from . import storage
except ImportError:
    import storage


def commit(prepared, *, target='', name=''):
    incoming = copy.deepcopy(prepared['graph'])
    name = (name or incoming['name']).strip()
    if not target and (not name or len(name) > 200):
        raise ValueError('El nombre del árbol debe tener entre 1 y 200 caracteres.')
    token = uuid.uuid4().hex
    ids = {node['id']: f'{node["type"][0]}_import_{token}_{i}' for i, node in enumerate(incoming['nodes'])}
    for node in incoming['nodes']:
        node['id'] = ids[node['id']]
    for index, edge in enumerate(incoming['edges']):
        edge.update(id=f'e_import_{token}_{index}', source=ids[edge['source']], target=ids[edge['target']])
    storage.ensure_dirs()
    data_root = storage.DATA_DIR.resolve()
    staging = Path(tempfile.mkdtemp(prefix='.import-', dir=data_root)).resolve()
    assert staging.is_relative_to(data_root) and staging.name.startswith('.import-')
    published_media = None
    try:
        tree = staging / 'tree'
        media = tree / 'media' / f'import-{token}'
        media.mkdir(parents=True)
        filenames = {}
        for reference, content in prepared['files'].items():
            destination = storage._safe_dest(media, Path(reference).name)
            destination.write_bytes(content)
            filenames[reference] = f'import-{token}/{destination.name}'
        with storage.GRAPH_LOCK:
            if target:
                directory = storage.ws_dir(target)
                # Refuse damaged workspaces rather than recovering or replacing them here.
                existing = storage._read_graph(directory / 'graph.json')
                slug = target
                if existing['nodes']:
                    offset = max(n['position']['x'] + (220 if n['type'] == 'person' else 28) for n in existing['nodes']) + 320 - min(n['position']['x'] for n in incoming['nodes'])
                    for node in incoming['nodes']:
                        node['position']['x'] += offset
                graph = dict(existing, nodes=existing['nodes'] + incoming['nodes'], edges=existing['edges'] + incoming['edges'])
            else:
                slug, index = storage.slugify(name), 2
                initial = slug
                while (storage.WORKSPACES / slug).exists():
                    slug, index = f'{initial}-{index}', index + 1
                directory = storage.ws_dir(slug)
                graph = dict(incoming, name=name)
            for node in incoming['nodes']:
                for slot in ('images', 'docs'):
                    node['data'][slot] = [f'/data/workspaces/{slug}/media/{filenames[p]}' for p in node['data'][slot]]
            content = json.dumps(graph, ensure_ascii=False, allow_nan=False, indent=2).encode('utf-8')
            if target:
                if filenames:
                    (directory / 'media').mkdir(exist_ok=True)
                    published_media = directory / 'media' / f'import-{token}'
                    os.rename(media, published_media)
                # Back up before replacing the graph. A failed write leaves the original intact.
                storage._atomic_write(directory / 'graph.json.bak', (directory / 'graph.json').read_bytes())
                storage._atomic_write(directory / 'graph.json', content)
            else:
                storage._atomic_write(tree / 'graph.json', content)
                os.rename(tree, directory)
            published_media = None
            return {'slug': slug, 'name': graph['name']}
    finally:
        if published_media and published_media.exists():
            resolved = published_media.resolve()
            assert resolved.is_relative_to(storage.ws_dir(target).resolve() / 'media') and resolved.name == f'import-{token}'
            shutil.rmtree(resolved)
        if staging.exists():
            assert staging.is_relative_to(data_root) and staging.name.startswith('.import-')
            shutil.rmtree(staging)
