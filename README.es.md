# Genealogik

[English](README.md) · **Castellano**

Este proyecto es para uso personal, y por lo tanto su estructura y funciones se adaptan a un caso concreto. Sed libres de adaptarlo a vuestro gusto o mandarme una pull request. 

Editor visual para árboles genealógicos mediante "tarjetas" y nodos de unión. inspirado en ComfyUI. Permite guardar datos y documentación para cada tarjeta, resaltar líneas de ascendencia y descendencia, ocho idiomas, crear uniones de varios tipos, exportar e importar en formatos compatibles con MyHeritage y otras cosas.

Esta app está vibe coded, y he usado varios asistentes de código para ello.

## Uso portable

Descargar para Windows en Releases https://github.com/MeFuMo/Genealogik/releases/tag/v1.0.0

```
Genealogik.exe   ← doble click: arranca el servidor y abre el navegador
data\            ← Se crea al iniciar por primera vez. Tus espacios de trabajo, árboles, fotos y documentos viven aquí 
data\_trash\     ← los espacios borrados recuperables
```

## Desarrollo

Requisitos: Node 22+, Python 3.12+.

```powershell
# Backend (terminal 1)
python -m venv .venv
.venv\Scripts\pip install -r server\requirements.txt
.venv\Scripts\python -m server.main --no-browser        # API en 127.0.0.1:8765

# Frontend (terminal 2)
cd web
npm ci
npm run dev                                             # UI en 127.0.0.1:5173 (proxy /api)
```

## Empaquetar exe portable (Recomendado)

```powershell
cd web; npm run build; cd ..
cd server; .\make_exe.bat          # resultado: server\dist\Genealogik.exe
```

## Cómo se usa

El botón del candado en los controles de abajo a la izquierda cambia entre los modos **Consulta** y **Edición**.

### Modo edición [se permite editar y añadir toda la información y posicionar tarjetas]:

- **Doble click en lienzo** crea una tarjeta
- **Elige una tarjeta** para editar los datos individuales
- **Click y arrastrar desde el lateral** de una tarjeta a otra para crear una relación
- **Click en una relación** para editar sus datos
- **Arastrar a un espacio vacío** crea una situación monoparental
- **Conecta la parte inferior** de cada relación con la superior de las tarjetas de los descendientes.
- **Click en la relación de descendencia** para añadir datos
- **Click y arrastra en el lienzo** para desplazarte por él
- **Manten pulsado "Mayúsculas"** y click y arrastra el ratón para selección múltiple** 
- **Mantén pulsado Control (o "Ctrl") y click** para seleccionar varias tarjetas y elementos.
- **Pulsa en el teclado "Supr" (o "Del" en inglés)** para eliminar lo que tengas seleccionado


### Modo Consulta [Se bloquea la edición de tarjetas y relaciones, y la información del lienzo]:

- **Click y arrastre en el lienzo** o minimapa inferior par desplazarte.
- **Botón ▾ en una tarjeta** expande miniaturas, documentos y notas.
