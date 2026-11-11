"""Genealogik — servidor API + estático."""
import argparse
import logging
import sys
import threading
import webbrowser
from typing import Literal
from pathlib import Path

from fastapi import FastAPI, Form, HTTPException, UploadFile
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse, StreamingResponse
from starlette.background import BackgroundTask
from pydantic import BaseModel

try:
    from . import storage, html_export, gedcom_export, import_routes  # como paquete: python -m server.main
except ImportError:
    import storage, html_export, gedcom_export, import_routes  # directo o congelado: python server/main.py / exe

app = FastAPI(title='Genealogik')
app.include_router(import_routes.router)


@app.exception_handler(OSError)
async def storage_error(request, exc):
    logging.exception('Error de almacenamiento en %s', request.url.path, exc_info=exc)
    return JSONResponse(status_code=503, content={
        'detail': 'No se pudo acceder a los archivos. Comprueba el espacio libre y los permisos de la carpeta data.'
    })


class WorkspaceIn(BaseModel):
    name: str


class HtmlExportIn(BaseModel):
    scope: Literal['all', 'ancestors', 'descendants', 'both'] = 'all'
    root: str | None = None
    include_notes: bool = True
    include_media: bool = False
    labels: dict[str, str] = {}


class GedcomExportIn(HtmlExportIn):
    version: Literal['5.5.1', '7.0'] = '5.5.1'


def download_response(archive, filename, content_type):
    def chunks():
        try:
            while chunk := archive.read(1024 * 1024):
                yield chunk
        finally:
            archive.close()
    return StreamingResponse(chunks(), media_type=content_type,
        headers={'Content-Disposition': f'attachment; filename="{filename}"'},
        background=BackgroundTask(archive.close))


@app.post('/api/workspaces/{slug}/export-gedcom')
def api_export_gedcom(slug: str, body: GedcomExportIn):
    try:
        graph = storage.load_graph(slug)
        return download_response(*gedcom_export.create_export(
            graph, slug, storage.DATA_DIR, **body.model_dump()))
    except FileNotFoundError:
        raise HTTPException(404, 'workspace no encontrado')
    except ValueError as error:
        raise HTTPException(400, str(error))


@app.post('/api/workspaces/{slug}/export-html')
def api_export_html(slug: str, body: HtmlExportIn):
    try:
        graph = storage.load_graph(slug)
        archive, filename, content_type = html_export.create_export(
            graph, slug, storage.DATA_DIR, **body.model_dump())
    except FileNotFoundError:
        raise HTTPException(404, 'workspace no encontrado')
    except ValueError as error:
        raise HTTPException(400, str(error))

    return download_response(archive, filename, content_type)


@app.get('/api/backup')
def api_backup():
    archive = storage.create_data_backup()

    def chunks():
        try:
            while chunk := archive.read(1024 * 1024):
                yield chunk
        finally:
            archive.close()

    return StreamingResponse(chunks(), media_type='application/zip',
        headers={'Content-Disposition': 'attachment; filename="genealogik-data.zip"'},
        background=BackgroundTask(archive.close))


@app.get('/api/workspaces')
def api_list():
    return storage.list_workspaces()


@app.post('/api/workspaces')
def api_create(body: WorkspaceIn):
    try:
        return storage.create_workspace(body.name)
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.delete('/api/workspaces/{slug}')
def api_delete(slug: str):
    try:
        storage.delete_workspace(slug)
        return {'ok': True}
    except ValueError as e:
        raise HTTPException(400, str(e))
    except FileNotFoundError:
        raise HTTPException(404, 'workspace no encontrado')


@app.get('/api/workspaces/{slug}/graph')
def api_get_graph(slug: str):
    try:
        return storage.load_graph(slug)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except FileNotFoundError:
        raise HTTPException(404, 'workspace no encontrado')


@app.put('/api/workspaces/{slug}/graph')
def api_put_graph(slug: str, graph: dict):
    try:
        storage.save_graph(slug, graph)
        return {'ok': True}
    except ValueError as e:
        raise HTTPException(400, str(e))
    except FileNotFoundError:
        raise HTTPException(404, 'workspace no encontrado')


@app.post('/api/workspaces/{slug}/media')
async def api_upload(slug: str, file: UploadFile, folder: str = Form('')):
    try:
        return {'path': await storage.save_media(slug, file, folder)}
    except ValueError as e:
        raise HTTPException(400, str(e))
    except FileNotFoundError:
        raise HTTPException(404, 'workspace no encontrado')


@app.delete('/api/workspaces/{slug}/media')
def api_delete_media(slug: str, path: str):
    try:
        storage.delete_media(slug, path)
        return {'ok': True}
    except ValueError as e:
        raise HTTPException(400, str(e))


def mount_static():
    storage.ensure_dirs()
    app.mount('/data', StaticFiles(directory=storage.DATA_DIR), name='data')
    # desarrollo: web/dist junto al proyecto · congelado: web_dist dentro del exe
    candidates = [
        storage.base_dir() / 'web' / 'dist',
        Path(getattr(sys, '_MEIPASS', '.')) / 'web_dist',
    ]
    dist = next((c for c in candidates if (c / 'index.html').exists()), None)
    if dist:
        from fastapi.responses import FileResponse

        @app.get('/', include_in_schema=False)
        def index():
            # sin caché: evita que el navegador mezcle index viejo con assets nuevos
            return FileResponse(dist / 'index.html', headers={'Cache-Control': 'no-cache'})

        assets = dist / 'assets'
        if assets.exists():
            app.mount('/assets', StaticFiles(directory=assets), name='assets')


mount_static()


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument('--no-browser', action='store_true')
    args = parser.parse_args()

    import uvicorn
    url = f'http://127.0.0.1:{args.port}'
    if getattr(sys, 'frozen', False) or not args.no_browser:
        threading.Timer(1.5, webbrowser.open, args=(url,)).start()
    uvicorn.run(app, host='127.0.0.1', port=args.port, log_level='info')


if __name__ == '__main__':
    run()
