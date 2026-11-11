"""Endpoints de vista previa e importación de árboles."""
from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

try:
    from . import tree_import, import_storage
except ImportError:
    import tree_import, import_storage

router = APIRouter()


async def analyze(file):
    payload = await file.read(tree_import.MAX_UPLOAD + 1)
    try:
        return await run_in_threadpool(tree_import.prepare, payload, file.filename or '')
    finally:
        await file.close()


@router.post('/api/import/preview')
async def preview_import(file: UploadFile = File(...)):
    try:
        return tree_import.summary(await analyze(file))
    except ValueError as error:
        raise HTTPException(400, str(error))


@router.post('/api/import')
async def import_tree(file: UploadFile = File(...), target: str = Form(''), name: str = Form('')):
    try:
        prepared = await analyze(file)
        workspace = await run_in_threadpool(import_storage.commit, prepared, target=target, name=name)
        return {'workspace': workspace, **tree_import.summary(prepared)}
    except FileNotFoundError:
        raise HTTPException(404, 'workspace no encontrado')
    except ValueError as error:
        raise HTTPException(400, str(error))
