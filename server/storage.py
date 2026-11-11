"""Persistencia en ficheros: workspaces = carpetas con graph.json + media/."""
import json
import os
import re
import shutil
import sys
import time
import unicodedata
import tempfile
from zipfile import ZipFile, ZIP_DEFLATED
from threading import RLock
from pathlib import Path

SLUG_RE = re.compile(r'^[a-z0-9][a-z0-9-]*$')
# Whitelist estricta: se sirve desde el mismo origen, así que html/svg/js
# quedan fuera A PROPÓSITO (serían XSS almacenado).
MEDIA_EXTS = {
    # imagen
    '.jpg', '.jpeg', '.png', '.gif', '.webp',
    # documento
    '.pdf', '.doc', '.docx', '.odt', '.rtf', '.txt',
    # hoja de cálculo
    '.xls', '.xlsx', '.csv',
    # presentación
    '.ppt', '.pptx',
    # audio / vídeo
    '.mp3', '.wav', '.ogg', '.m4a', '.mp4', '.webm', '.mov',
}
EMPTY_GRAPH = {"version": 1, "name": "", "nodes": [], "edges": []}
GRAPH_LOCK = RLock()


def create_data_backup():
    """ZIP de toda data/ en un temporal fuera de data/, sin modificar el origen."""
    ensure_dirs()
    archive = tempfile.TemporaryFile(suffix='.zip')
    try:
        with GRAPH_LOCK, ZipFile(archive, 'w', compression=ZIP_DEFLATED) as backup:
            root = DATA_DIR.resolve()
            backup.writestr('data/', b'')
            for entry in sorted(DATA_DIR.rglob('*')):
                if entry.is_symlink() or not entry.resolve().is_relative_to(root):
                    continue
                backup.write(entry, 'data/' + entry.relative_to(DATA_DIR).as_posix())
        archive.seek(0)
        return archive
    except BaseException:
        archive.close()
        raise


def _atomic_write(path: Path, content: bytes) -> None:
    """El temporal vive en el mismo disco; nunca truncar el archivo vigente."""
    fd, temp = tempfile.mkstemp(dir=path.parent, prefix='.graph-', suffix='.tmp')
    try:
        with os.fdopen(fd, 'wb') as out:
            out.write(content)
            out.flush()
            os.fsync(out.fileno())
        os.replace(temp, path)
    finally:
        Path(temp).unlink(missing_ok=True)


def _read_graph(path: Path) -> dict:
    graph = json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(graph, dict) or not isinstance(graph.get('nodes'), list) or not isinstance(graph.get('edges'), list):
        raise ValueError('grafo inválido: nodes y edges deben ser listas')
    return graph


def base_dir() -> Path:
    """Junto al exe cuando está empaquetado; raíz del proyecto en desarrollo."""
    if getattr(sys, 'frozen', False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parent.parent


DATA_DIR = base_dir() / 'data'
WORKSPACES = DATA_DIR / 'workspaces'
TRASH = DATA_DIR / '_trash'


def ensure_dirs():
    WORKSPACES.mkdir(parents=True, exist_ok=True)
    TRASH.mkdir(exist_ok=True)


def slugify(name: str) -> str:
    s = unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode()
    s = re.sub(r'[^a-zA-Z0-9]+', '-', s).strip('-').lower()
    return s[:60] or 'arbol'


def ws_dir(slug: str) -> Path:
    if not SLUG_RE.match(slug or ''):
        raise ValueError('slug inválido')
    return WORKSPACES / slug


def _ws_name(slug: str) -> str:
    try:
        return load_graph(slug).get('name') or slug
    except Exception:
        return slug


def list_workspaces() -> list[dict]:
    ensure_dirs()
    out = []
    for p in sorted(WORKSPACES.iterdir()):
        if p.is_dir():
            out.append({'slug': p.name, 'name': _ws_name(p.name)})
    return out


def create_workspace(name: str) -> dict:
    ensure_dirs()
    slug = slugify(name)
    candidate, i = slug, 2
    while (WORKSPACES / candidate).exists():
        candidate = f'{slug}-{i}'
        i += 1
    d = WORKSPACES / candidate
    (d / 'media').mkdir(parents=True)
    graph = dict(EMPTY_GRAPH, name=name)
    _atomic_write(d / 'graph.json', json.dumps(graph, ensure_ascii=False, indent=2).encode('utf-8'))
    return {'slug': candidate, 'name': name}


def delete_workspace(slug: str) -> None:
    src = ws_dir(slug)
    if not src.exists():
        raise FileNotFoundError(slug)
    dest = TRASH / f'{slug}-{int(time.time())}'
    shutil.move(str(src), str(dest))


def load_graph(slug: str) -> dict:
    f = ws_dir(slug) / 'graph.json'
    with GRAPH_LOCK:
        try:
            return _read_graph(f)
        except (FileNotFoundError, ValueError, UnicodeError):
            backup = f.with_suffix('.json.bak')
            try:
                graph = _read_graph(backup)
            except FileNotFoundError:
                if not f.exists():
                    raise FileNotFoundError(slug)
                raise ValueError('Árbol dañado y sin copia recuperable')
            if f.exists():
                _atomic_write(f.with_name(f'graph.corrupt-{time.time_ns()}.json'), f.read_bytes())
            _atomic_write(f, backup.read_bytes())
            return graph


def save_graph(slug: str, graph: dict) -> None:
    d = ws_dir(slug)
    if not d.exists():
        raise FileNotFoundError(slug)
    clean = {
        'version': 1,
        'name': graph.get('name') or slug,
        'nodes': graph.get('nodes', []),
        'edges': graph.get('edges', []),
    }
    if not isinstance(clean['nodes'], list) or not isinstance(clean['edges'], list):
        raise ValueError('nodes y edges deben ser listas')
    content = json.dumps(clean, ensure_ascii=False, indent=2).encode('utf-8')
    with GRAPH_LOCK:
        f = d / 'graph.json'
        load_graph(slug)  # Recuperar antes de reemplazar una posible copia válida.
        _atomic_write(f.with_suffix('.json.bak'), f.read_bytes())
        _atomic_write(f, content)


def _safe_dest(media_dir: Path, filename: str) -> Path:
    """Extensión en whitelist + nombre original legible y sin colisiones."""
    ext = Path(filename or '').suffix.lower()
    if ext not in MEDIA_EXTS:
        raise ValueError(f'extensión no permitida: {ext or "(sin extensión)"}')
    stem = unicodedata.normalize('NFKD', Path(filename or '').stem).encode('ascii', 'ignore').decode()
    stem = re.sub(r'[^a-zA-Z0-9._-]+', '-', stem).strip('-._')[:80] or 'documento'
    dest, i = media_dir / f'{stem}{ext}', 2
    while dest.exists():
        dest = media_dir / f'{stem}-{i}{ext}'
        i += 1
    return dest


def _safe_folder(folder: str) -> str:
    """Ruta relativa segura bajo media/: segmentos ascii, sin '..', máx 3 niveles."""
    folder = (folder or '').strip().strip('/')
    if not folder:
        return ''
    if len([s for s in folder.split('/') if s.strip()]) > 3:
        raise ValueError('máximo 3 niveles de carpeta')
    parts = []
    for seg in folder.split('/'):
        seg = unicodedata.normalize('NFKD', seg).encode('ascii', 'ignore').decode()
        seg = re.sub(r'[^a-zA-Z0-9._-]+', '-', seg).strip('-._')
        if seg in ('', '.', '..'):
            raise ValueError(f'carpeta inválida: "{seg}"')
        parts.append(seg[:40])
    return '/'.join(parts)


async def save_media(slug: str, upload, folder: str = '') -> str:
    d = ws_dir(slug)
    if not (d / 'graph.json').exists():
        raise FileNotFoundError(slug)
    sub = _safe_folder(folder)
    media_dir = d / 'media' / sub if sub else d / 'media'
    media_dir.mkdir(parents=True, exist_ok=True)
    dest = _safe_dest(media_dir, upload.filename)
    size = 0
    with dest.open('wb') as out:
        while chunk := await upload.read(1024 * 1024):
            size += len(chunk)
            if size > 100 * 1024 * 1024:
                dest.unlink(missing_ok=True)
                raise ValueError('fichero demasiado grande (>100MB)')
            out.write(chunk)
    rel = f'{sub}/{dest.name}' if sub else dest.name
    return f'/data/workspaces/{slug}/media/{rel}'


def delete_media(slug: str, url_path: str) -> None:
    prefix = f'/data/workspaces/{slug}/media/'
    if not url_path.startswith(prefix):
        raise ValueError('ruta fuera del workspace')
    target = (base_dir() / url_path.lstrip('/')).resolve()
    media_root = (ws_dir(slug) / 'media').resolve()
    if not target.is_relative_to(media_root):
        raise ValueError('ruta fuera del workspace')
    if target.exists():
        target.unlink()
        parent = target.parent
        while parent != media_root and not any(parent.iterdir()):
            parent.rmdir()
            parent = parent.parent
