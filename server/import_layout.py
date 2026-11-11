"""Posiciones iniciales por generaciones para los árboles sin lienzo propio."""
from collections import defaultdict, deque


def arrange(graph):
    people = {n['id']: n for n in graph['nodes'] if n['type'] == 'person'}
    parents, children = defaultdict(set), defaultdict(set)
    for edge in graph['edges']:
        if edge['target'] not in people:
            parents[edge['target']].add(edge['source'])
        elif edge.get('sourceHandle') == 'kids':
            children[edge['source']].add(edge['target'])
        else:
            parents[edge['source']].add(edge['target'])
    incoming, outgoing = defaultdict(set), defaultdict(set)
    for union, offspring in children.items():
        for child in offspring:
            incoming[child].update(parents[union])
            for parent in parents[union]:
                outgoing[parent].add(child)
    counts = {id: len(incoming[id]) for id in people}
    queue = deque(id for id in people if not counts[id])
    generation = {id: 0 for id in people}
    processed = 0
    while queue:
        parent = queue.popleft()
        processed += 1
        for child in sorted(outgoing[parent]):
            generation[child] = max(generation[child], generation[parent] + 1)
            counts[child] -= 1
            if not counts[child]:
                queue.append(child)
    if processed != len(people):
        raise ValueError('El árbol contiene un ciclo de ascendencia.')
    rows = defaultdict(list)
    for id in people:
        rows[generation[id]].append(id)
    for level in sorted(rows):
        row = rows[level]
        def center(id):
            upstream = incoming[id]
            return sum(people[p]['position']['x'] for p in upstream) / len(upstream) if upstream else 0
        row.sort(key=center)
        for column, id in enumerate(row):
            people[id]['position'] = {'x': column * 320 - (len(row) - 1) * 160, 'y': level * 280}
    occupied = defaultdict(int)
    for node in graph['nodes']:
        if node['type'] != 'union':
            continue
        positions = [people[p]['position'] for p in sorted(parents[node['id']])]
        if positions:
            x = sum(p['x'] + 110 for p in positions) / len(positions) - 14
            if len(positions) == 1:
                x = positions[0]['x'] + 260
            y = max(p['y'] for p in positions) + 40
        else:
            x, y = 0, -160
        slot = occupied[(x, y)]
        occupied[(x, y)] += 1
        node['position'] = {'x': x + slot * 40, 'y': y + slot * 36}
