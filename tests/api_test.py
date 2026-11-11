"""Prueba end-to-end de la API con urllib (sin dependencias extra)."""
import json
import pathlib
import struct
import sys
import urllib.request

BASE = "http://127.0.0.1:8765"
sys.path.insert(0, str(pathlib.Path(__file__).parent.parent / "server"))


def call(method: str, path: str, body=None, raw=None):
    data = None
    headers = {}
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json; charset=utf-8"
    req = urllib.request.Request(BASE + path, data=data, method=method, headers=headers)
    with urllib.request.urlopen(req) as res:
        payload = res.read()
        return json.loads(payload) if payload else {}


def multipart(slug: str, filename: str, content: bytes, ctype="application/octet-stream", folder=None):
    boundary = "----genx"
    parts = b""
    if folder is not None:
        parts += (
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"folder\"\r\n\r\n{folder}\r\n"
        ).encode()
    parts += (
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; "
        f"filename=\"{filename}\"\r\nContent-Type: {ctype}\r\n\r\n"
    ).encode() + content + f"\r\n--{boundary}--\r\n".encode()
    return urllib.request.Request(
        BASE + f"/api/workspaces/{slug}/media", data=parts, method="POST",
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
    )


def main():
    # limpiar restos de pruebas anteriores
    for slug in ("garcia-martinez", "garcia-x-martinez"):
        try:
            call("DELETE", f"/api/workspaces/{slug}")
        except Exception:
            pass

    name = "García × Martínez"
    ws = call("POST", "/api/workspaces", {"name": name})
    assert ws["name"] == name, f"nombre dañado: {ws}"
    print("crear workspace:", ws)

    slug = ws["slug"]
    g = call("GET", f"/api/workspaces/{slug}/graph")
    assert g["nodes"] == [] and g["edges"] == [], g
    print("grafo vacío OK")

    graph = {
        "version": 1,
        "name": name,
        "nodes": [
            {"id": "p_a", "type": "person", "position": {"x": 100, "y": 200},
             "data": {"name": "Abuelo", "gender": "m",
                      "birth": {"date": "1930", "doubtful": True}, "death": {"date": "", "doubtful": False}}},
            {"id": "u_1", "type": "union", "position": {"x": 300, "y": 250}, "data": {"kind": "marriage"}},
        ],
        "edges": [{"id": "e_1", "source": "p_a", "target": "u_1",
                   "sourceHandle": "r", "targetHandle": "sl"}],
    }
    call("PUT", f"/api/workspaces/{slug}/graph", graph)
    g2 = call("GET", f"/api/workspaces/{slug}/graph")
    assert len(g2["nodes"]) == 2 and g2["nodes"][0]["data"]["birth"]["date"] == "1930"
    print("roundtrip grafo OK")

    # contenido binario arbitrario con extensión válida
    fake_jpg = b"\xff\xd8\xff\xe0FAKE-JPEG-DATA"
    up = json.loads(urllib.request.urlopen(multipart(slug, "test.jpg", fake_jpg, "image/jpeg")).read())
    media_url = up["path"]
    with urllib.request.urlopen(BASE + media_url) as img:
        assert img.read() == fake_jpg
    print("subida y servido de media OK:", media_url)

    # documento .docx: el nombre original debe preservarse (sanitizado)
    docx_name = "Partida Bautismo 1930.docx"
    fake_docx = b"PK\x03\x04FAKE-DOCX"
    up2 = json.loads(urllib.request.urlopen(multipart(slug, docx_name, fake_docx)).read())
    assert up2["path"].endswith("/Partida-Bautismo-1930.docx"), up2
    with urllib.request.urlopen(BASE + up2["path"]) as doc:
        assert doc.read() == fake_docx
    print("nombre original preservado OK:", up2["path"])

    # html rechazado (XSS almacenado)
    try:
        urllib.request.urlopen(multipart(slug, "maldad.html", b"<script>alert(1)</script>"))
        raise AssertionError("aceptó .html")
    except urllib.error.HTTPError as e:
        assert e.code == 400, e.code
    print("rechazo de .html OK")

    # carpeta anidada: subida, servido y nombre preservado
    up3 = json.loads(
        urllib.request.urlopen(
            multipart(slug, "Escritura Casa.docx", fake_docx, folder="Escrituras/Casa 1930")
        ).read()
    )
    assert "/media/Escrituras/Casa-1930/Escritura-Casa.docx" in up3["path"], up3
    with urllib.request.urlopen(BASE + up3["path"]) as doc:
        assert doc.read() == fake_docx
    print("carpeta anidada OK:", up3["path"])

    # traversal y profundidad rechazados
    for bad in ("../..", "a/b/c/d"):
        try:
            urllib.request.urlopen(multipart(slug, "x.txt", b"x", folder=bad))
            raise AssertionError(f"aceptó carpeta {bad!r}")
        except urllib.error.HTTPError as e:
            assert e.code == 400, e.code
    print("rechazo de carpetas peligrosas OK")

    call("DELETE", f"/api/workspaces/{slug}/media?path={urllib.parse.quote(media_url)}")
    call("DELETE", f"/api/workspaces/{slug}/media?path={urllib.parse.quote(up2['path'])}")
    call("DELETE", f"/api/workspaces/{slug}/media?path={urllib.parse.quote(up3['path'])}")
    media_root = pathlib.Path(__file__).parent.parent / "data" / "workspaces" / slug / "media"
    assert not (media_root / "Escrituras").exists(), "quedaron directorios vacíos"
    print("borrado de media OK (directorios vacíos limpiados)")

    listing = call("GET", "/api/workspaces")
    assert any(w["slug"] == slug for w in listing)
    call("DELETE", f"/api/workspaces/{slug}")
    listing = call("GET", "/api/workspaces")
    assert not any(w["slug"] == slug for w in listing)
    trashed = list((pathlib.Path(__file__).parent.parent / "data" / "_trash").glob(f"{slug}-*"))
    assert trashed, "no fue a la papelera interna"
    print("delete -> _trash/ OK:", trashed[0].name)

    print("\nTODO CORRECTO")


if __name__ == "__main__":
    import urllib.error
    import urllib.parse
    main()
