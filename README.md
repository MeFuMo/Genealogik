# Genealogik

**English** · [Castellano](README.es.md)

This project is for personal use, so its structure and features are tailored to one specific case. Feel free to adapt it to your own taste or send me a pull request.

A visual editor for family trees built around "cards" and union nodes, inspired by ComfyUI. It lets you store data and documentation for each card, eight languges, highlight ancestry and descendant lines, create unions of several types, and export and import in formats compatible with MyHeritage and other stuff.

This app was sweetly vibe coded using a bunch of AI code assistants.

## Portable use

Download for Windows from the Releases section https://github.com/MeFuMo/Genealogik/releases/tag/v1.0.0

```
Genealogik.exe   ← double-click: starts the server and opens the browser
data\            ← your trees, photos and documents live here
data\_trash\     ← recoverable deleted workspaces
```

## Development

Requirements: Node 22+, Python 3.12+.

```powershell
# Backend (terminal 1)
python -m venv .venv
.venv\Scripts\pip install -r server\requirements.txt
.venv\Scripts\python -m server.main --no-browser        # API at 127.0.0.1:8765

# Frontend (terminal 2)
cd web
npm ci
npm run dev                                             # UI at 127.0.0.1:5173 (proxy /api)
```

## Package a portable exe (Recommended)

```powershell
cd web; npm run build; cd ..
cd server; .\make_exe.bat          # output: server\dist\Genealogik.exe
```

## How to use

The padlock button in the bottom-left controls switches between **View** and **Edit** modes.

### Edit mode [editing and adding all information and positioning cards are allowed]:

- **Double-click the canvas** to create a card
- **Choose a card** to edit individual details
- **Click and drag from the side** of one card to another to create a relationship
- **Click a relationship** to edit its details
- **Drag to empty space** to create a single-parent union
- **Connect the bottom** of each relationship to the top of its descendants' cards.
- **Click a parent-child relationship** to add details
- **Click and drag the canvas** to move around it
- **Hold "Shift"** and click and drag the mouse to select multiple items
- **Hold Control (or "Ctrl") and click** to select multiple cards and items.
- **Press "Supr" (or "Del" in English) on the keyboard** to delete the selected items


### View mode [editing cards, relationships and canvas information is disabled]:

- **Click and drag the canvas** or the minimap below to move around.
- **The ▾ button on a card** expands thumbnails, documents and notes.
