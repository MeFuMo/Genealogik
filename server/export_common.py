"""Selección de ramas y adjuntos compartida por las exportaciones."""
import copy
from pathlib import Path
from urllib.parse import quote, unquote


def select_graph(graph, root, scope):
    nodes = {node['id']: node for node in graph['nodes']}
    edges = [edge for edge in graph['edges'] if edge['source'] in nodes and edge['target'] in nodes]
    if scope == 'all':
        return copy.deepcopy(dict(graph, edges=edges))
    if scope not in ('ancestors', 'descendants', 'both') or nodes.get(root, {}).get('type') != 'person':
        raise ValueError('Selecciona una persona para exportar su rama.')
    parents, children, parent_unions, child_unions = {}, {}, {}, {}

    def add(mapping, key, value):
        mapping.setdefault(key, []).append(value)

    for edge in edges:
        source, target = nodes[edge['source']]['type'], nodes[edge['target']]['type']
        if source == 'union' and target == 'person' and edge.get('sourceHandle') == 'kids' and edge.get('targetHandle') == 't':
            link = (edge['source'], edge['target'], edge['id'])
            add(children, link[0], link)
            add(child_unions, link[1], link)
        else:
            if source == 'person' and target == 'union' and edge.get('targetHandle') in ('sl', 's2'):
                union, person = edge['target'], edge['source']
            elif source == 'union' and target == 'person' and edge.get('sourceHandle') == 's2' and edge.get('targetHandle') == 'l':
                union, person = edge['source'], edge['target']
            else:
                continue
            link = (union, person, edge['id'])
            add(parents, union, link)
            add(parent_unions, person, link)
    included_nodes, included_edges = {root}, set()

    def walk(up):
        visited, queue = {root}, [root]
        for person in queue:
            for union, _, edge_id in (child_unions if up else parent_unions).get(person, []):
                for _, relative, relative_edge in (parents if up else children).get(union, []):
                    included_nodes.update((union, relative))
                    included_edges.update((edge_id, relative_edge))
                    if relative not in visited:
                        visited.add(relative)
                        queue.append(relative)

    if scope != 'descendants':
        walk(True)
    if scope != 'ancestors':
        walk(False)
    return copy.deepcopy(dict(graph,
        nodes=[node for node in graph['nodes'] if node['id'] in included_nodes],
        edges=[edge for edge in edges if edge['id'] in included_edges]))


def collect_media(selected, slug, data_dir, *, include_notes=True, include_media=False):
    media = {}
    media_root = (Path(data_dir) / 'workspaces' / slug / 'media').resolve() if include_media else None
    prefix = f'/data/workspaces/{slug}/media/'
    for node in selected['nodes']:
        data = node.get('data', {})
        if not include_notes:
            data['notes'] = ''
        for slot in ('images', 'docs'):
            paths = []
            if include_media:
                for value in data.get(slot, []):
                    if not isinstance(value, str) or not value.startswith(prefix):
                        raise ValueError('Ruta de adjunto no válida.')
                    relative = unquote(value[len(prefix):])
                    source = (media_root / relative).resolve()
                    if not source.is_relative_to(media_root):
                        raise ValueError('Ruta de adjunto no válida.')
                    if not source.is_file():
                        raise ValueError('No se encontró uno de los archivos adjuntos.')
                    destination = 'media/' + source.relative_to(media_root).as_posix()
                    media[destination] = source
                    paths.append(quote(destination, safe='/'))
            if slot in data:
                data[slot] = paths
    return media
