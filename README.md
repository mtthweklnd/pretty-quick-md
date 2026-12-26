# Pretty Quick

A fast desktop Markdown scratchpad powered by **Prettier**, **CodeMirror 6**, and a live offline preview (GFM, syntax highlighting, Mermaid diagrams, and KaTeX math).

## Launch

Double-click the **Pretty Quick** shortcut on your Desktop (`C:\Users\meklund\OneDrive\Desktop\Pretty Quick.lnk`).

- Starts the local Node server silently (no terminal window) and opens a dedicated Microsoft Edge app window.
- Automatically shuts down the server a few seconds after you close the window.
- Always opens blank and focused so you can paste (`Ctrl+V`) immediately.

## Workflow & Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+V` (into empty editor or full selection) | Auto-format immediately with Prettier |
| `Ctrl+Shift+F` | Format Markdown with Prettier |
| `Ctrl+Shift+C` | Copy Markdown to clipboard |
| `Ctrl+Shift+K` | Clear editor |
| `Ctrl+Shift+M` | Insert Mermaid diagram template (or wrap selection) |
| `Ctrl+Z` | Undo (reverts Prettier formatting in one step) |
| `Ctrl+\` | Toggle rendered preview pane |

Use the **Auto-copy** toggle in the toolbar to copy formatted Markdown back to your clipboard automatically after every format.

## Prettier Settings

Click the gear icon in the toolbar to adjust `proseWrap`, `printWidth`, `tabWidth`, and `embeddedLanguageFormatting`. Changes save directly to `.prettierrc` in this project folder, staying in sync with the Prettier CLI (`npx prettier`).

## Commands

```powershell
npm.cmd run build      # Rebuild dist/ frontend bundle
npm.cmd test           # Run server & Prettier API tests
npm.cmd run launch     # Start server & open Edge app window
npm.cmd run shortcut   # Regenerate assets/icon.ico & Desktop shortcut
npm.cmd start          # Run local server manually on http://127.0.0.1:47831
```
