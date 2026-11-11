(() => {
  'use strict';
  const graph = JSON.parse(document.getElementById('graph-data').textContent);
  const labels = JSON.parse(document.getElementById('labels-data').textContent);
  const t = key => labels[key] || key;
  document.documentElement.lang = labels.locale || 'es';
  const svg = document.getElementById('canvas');
  const ns = 'http://www.w3.org/2000/svg';
  const nodeMap = new Map(graph.nodes.map(node => [node.id, node]));
  const elements = new Map();
  const size = node => node.type === 'person' ? { w: 220, h: 110 } : { w: 28, h: 28 };
  const position = node => ({ x: Number(node.position?.x) || 0, y: Number(node.position?.y) || 0 });
  const make = (tag, attrs, text) => {
    const element = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs || {})) element.setAttribute(key, value);
    if (text !== undefined) element.textContent = String(text);
    return element;
  };
  const parents = new Map(), children = new Map();
  const add = (map, key, value) => { if (!map.has(key)) map.set(key, []); map.get(key).push(value); };
  for (const edge of graph.edges) {
    const source = nodeMap.get(edge.source), target = nodeMap.get(edge.target);
    if (!source || !target) continue;
    if (source.type === 'union' && edge.sourceHandle === 'kids') add(children, source.id, target.id);
    else if (source.type === 'union') add(parents, source.id, target.id);
    else if (target.type === 'union') add(parents, target.id, source.id);
    const anchor = (node, handle) => {
      const p = position(node), s = size(node);
      if (handle === 'r' || handle === 's2' && node.type === 'union') return [p.x + s.w, p.y + s.h / 2];
      if (handle === 'l' || handle === 'sl' || handle === 's2') return [p.x, p.y + s.h / 2];
      return [p.x + s.w / 2, p.y + (handle === 'kids' ? s.h : 0)];
    };
    const [x1, y1] = anchor(source, edge.sourceHandle), [x2, y2] = anchor(target, edge.targetHandle);
    const vertical = edge.sourceHandle === 'kids', middle = vertical ? (y1 + y2) / 2 : (x1 + x2) / 2;
    const d = vertical ? `M${x1} ${y1} C${x1} ${middle},${x2} ${middle},${x2} ${y2}` : `M${x1} ${y1} C${middle} ${y1},${middle} ${y2},${x2} ${y2}`;
    const kind = edge.data?.kind;
    const union = source.type === 'union' ? source : target;
    const dash = vertical ? kind === 'adopt' ? '7 5' : kind === 'uncertain' ? '2 5' : '' : union.data?.kind === 'lovers' ? '7 5' : '';
    const path = make('path', { d, class: 'edge', 'stroke-dasharray': dash });
    path.append(make('title', {}, vertical ? t(({ adopt: 'Adoptivo', uncertain: 'Incierto' })[kind] || 'Biológico') : unionLabelForEdge(union)));
    document.getElementById('edges').append(path);
  }
  function textLine(group, text, y, small = false) {
    const value = String(text || '');
    group.append(make('text', { x: 12, y, ...(small ? { class: 'small' } : {}) }, value.length > 29 ? value.slice(0, 28) + '…' : value));
  }
  function unionLabelForEdge(node) { return t(({ marriage: 'Matrimonio', lovers: 'Amantes', other: 'Otro vínculo' })[node.data?.kind] || 'Otro vínculo'); }
  const unionLabel = node => t(({ marriage: 'Matrimonio', lovers: 'Amantes', other: 'Otro vínculo' })[node.data?.kind] || 'Otro vínculo');
  for (const node of graph.nodes) {
    const p = position(node), s = size(node), data = node.data || {};
    const group = make('g', { transform: `translate(${p.x} ${p.y})`, class: node.type === 'person' ? 'person' : 'union', tabindex: 0, role: 'button', 'aria-label': node.type === 'person' ? data.name || t('Sin nombre') : unionLabel(node) });
    if (node.type === 'person') {
      group.append(make('rect', { width: s.w, height: s.h, rx: 9 }));
      textLine(group, data.name || t('Sin nombre'), 26);
      textLine(group, data.subtitle, 46, true);
      textLine(group, data.oficio, 65, true);
      textLine(group, `${data.birth?.date || '?'} – ${data.death?.date || '?'}`, 88, true);
    } else {
      group.append(make('circle', { cx: 14, cy: 14, r: 13 }));
      group.append(make('text', { x: 14, y: 19, 'text-anchor': 'middle' }, '⚭'));
      if (data.date) group.append(make('text', { x: 14, y: 44, 'text-anchor': 'middle', class: 'small' }, data.date));
    }
    group.addEventListener('pointerdown', event => event.stopPropagation());
    group.addEventListener('click', () => showInfo(node.id));
    group.addEventListener('keydown', event => { if (['Enter', ' '].includes(event.key)) { event.preventDefault(); showInfo(node.id); } });
    elements.set(node.id, group);
    document.getElementById('nodes').append(group);
  }
  let view = { x: 0, y: 0, w: 1000, h: 700 };
  const render = () => svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
  function fit() {
    if (!graph.nodes.length) { render(); return; }
    const minX = Math.min(...graph.nodes.map(n => position(n).x)), minY = Math.min(...graph.nodes.map(n => position(n).y));
    const maxX = Math.max(...graph.nodes.map(n => position(n).x + size(n).w)), maxY = Math.max(...graph.nodes.map(n => position(n).y + size(n).h));
    const bounds = svg.getBoundingClientRect(), ratio = bounds.width / Math.max(1, bounds.height);
    const w = Math.max(maxX - minX + 100, (maxY - minY + 100) * ratio), h = w / ratio;
    view = { x: (minX + maxX - w) / 2, y: (minY + maxY - h) / 2, w, h }; render();
  }
  function zoom(factor) {
    if (view.w * factor < 80 || view.w * factor > 1000000) return;
    view.x += view.w * (1 - factor) / 2; view.y += view.h * (1 - factor) / 2; view.w *= factor; view.h *= factor; render();
  }
  function field(container, label, value) {
    if (!value) return;
    const title = document.createElement('h3'); title.textContent = t(label);
    const body = document.createElement('p'); body.textContent = String(value);
    container.append(title, body);
  }
  function relatives(container, label, ids) {
    const unique = [...new Set(ids)].filter(id => nodeMap.get(id)?.type === 'person');
    if (!unique.length) return;
    const title = document.createElement('h3'); title.textContent = t(label); container.append(title);
    for (const id of unique) { const button = document.createElement('button'); button.className = 'relative'; button.textContent = nodeMap.get(id).data.name || t('Sin nombre'); button.onclick = () => showInfo(id, true); container.append(button); }
  }
  function showInfo(id, center = false) {
    const node = nodeMap.get(id); if (!node) return;
    const info = document.getElementById('info'); info.replaceChildren();
    for (const [key, element] of elements) element.classList.toggle('selected', key === id);
    const data = node.data || {}, title = document.createElement('h2'); title.textContent = node.type === 'person' ? data.name || t('Sin nombre') : unionLabel(node); info.append(title);
    field(info, 'Subtítulo', data.subtitle); field(info, 'Oficio', data.oficio);
    if (node.type === 'person') field(info, 'Sexo', t(({ m: 'Hombre', f: 'Mujer' })[data.gender] || 'Sin especificar'));
    field(info, 'Nacimiento', data.birth?.date ? data.birth.date + (data.birth.doubtful ? ' ?' : '') : '');
    field(info, 'Fallecimiento', data.death?.date ? data.death.date + (data.death.doubtful ? ' ?' : '') : '');
    field(info, 'Fecha', data.date); field(info, 'Divorcio', data.divorceDate); field(info, 'Notas', data.notes);
    if (node.type === 'union') { relatives(info, 'Progenitores', parents.get(id) || []); relatives(info, 'Descendientes', children.get(id) || []); }
    else {
      const up = [], down = [], partners = [];
      for (const [union, ids] of children) if (ids.includes(id)) up.push(...(parents.get(union) || []));
      for (const [union, ids] of parents) if (ids.includes(id)) { down.push(...(children.get(union) || [])); partners.push(...ids.filter(person => person !== id)); }
      relatives(info, 'Progenitores', up); relatives(info, 'Parejas', partners); relatives(info, 'Descendientes', down);
    }
    for (const slot of ['images', 'docs']) {
      if (!data[slot]?.length) continue;
      const title = document.createElement('h3'); title.textContent = t(slot === 'images' ? 'Galería' : 'Documentación escaneada'); info.append(title);
      const list = document.createElement('div'); list.className = 'photos';
      for (const path of data[slot]) {
        const link = document.createElement('a'); link.href = path; link.target = '_blank'; link.rel = 'noopener';
        if (slot === 'images') { const image = document.createElement('img'); image.src = path; image.alt = decodeURIComponent(path.split('/').pop()); link.append(image); }
        else link.textContent = decodeURIComponent(path.split('/').pop());
        list.append(link);
      }
      info.append(list);
    }
    if (center) { const p = position(node), s = size(node); view.x = p.x + s.w / 2 - view.w / 2; view.y = p.y + s.h / 2 - view.h / 2; render(); }
  }
  const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function search() {
    const words = normalize(document.getElementById('search').value).trim().split(/\s+/).filter(Boolean);
    const matches = document.getElementById('matches'); matches.replaceChildren();
    if (!words.length) return;
    for (const node of graph.nodes) {
      if (node.type !== 'person' || !words.every(word => normalize([node.data.name, node.data.subtitle, node.data.oficio].join(' ')).includes(word))) continue;
      const button = document.createElement('button'); button.textContent = node.data.name || t('Sin nombre'); button.onclick = () => showInfo(node.id, true); matches.append(button);
    }
    if (!matches.childElementCount) matches.textContent = t('No hay coincidencias.');
  }
  document.getElementById('search-label').textContent = t('Buscar personas');
  document.getElementById('search').placeholder = t('Nombre, apodo u oficio');
  document.getElementById('search').addEventListener('input', search);
  document.getElementById('zoom-in').title = t('Acercar'); document.getElementById('zoom-in').onclick = () => zoom(.8);
  document.getElementById('zoom-out').title = t('Alejar'); document.getElementById('zoom-out').onclick = () => zoom(1.25);
  document.getElementById('fit').textContent = t('Ajustar vista'); document.getElementById('fit').onclick = fit;
  document.getElementById('theme').textContent = t('Cambiar tema'); document.getElementById('theme').onclick = () => document.documentElement.classList.toggle('dark');
  document.getElementById('canvas-title').textContent = graph.name || 'Genealogik';
  document.getElementById('notice').textContent = t('Vista de consulta sin edición.');
  svg.addEventListener('wheel', event => { event.preventDefault(); zoom(event.deltaY > 0 ? 1.1 : 1 / 1.1); }, { passive: false });
  let drag = null;
  svg.addEventListener('pointerdown', event => { if (event.button !== 0) return; const matrix = svg.getScreenCTM(); drag = { x: event.clientX, y: event.clientY, view: { ...view }, scale: matrix?.a || 1 }; svg.setPointerCapture(event.pointerId); svg.classList.add('dragging'); });
  svg.addEventListener('pointermove', event => { if (drag) { view.x = drag.view.x - (event.clientX - drag.x) / drag.scale; view.y = drag.view.y - (event.clientY - drag.y) / drag.scale; render(); } });
  const end = () => { drag = null; svg.classList.remove('dragging'); };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  new ResizeObserver(fit).observe(svg);
  fit();
})();
