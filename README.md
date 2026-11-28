# Todos

Display Markdown tasks (`- [ ]` / `- [x]`) from the active note in a sidebar tab alongside Outline, with instant scroll-to-line navigation and optional inline outline hierarchy.

## Features

- **Sidebar Tab Next to Outline**: Opens as a dedicated `Todos` leaf in the right sidebar with an unread-style count badge on the tab icon.
- **Filter Pills in Header**:
  - **Accent badge**: Incomplete tasks (`- [ ]`)
  - **Green badge**: Completed tasks (`- [x]`)
  - **Blue badge**: All tasks
  - Clicking the active `Todos` tab icon again quickly toggles between **Incomplete** and **All**.
- **Markdown & LaTeX Rendering**: Task items and headings render with Obsidian's native `MarkdownRenderer`, supporting math (`$...$`, `$$...$$`), bold/italic, inline code, and theme styles.
- **Scroll-Only Navigation**: Clicking a todo or heading scrolls the editor or reading view directly to that line without moving your cursor.
- **Task Creation Time Tooltip**: Hovering over a task displays its creation date/time (reads `➕ YYYY-MM-DD` or `created:: YYYY-MM-DD` if present, otherwise records first-seen timestamp locally).
- **Double-Click Parent Outline**: Double-click any todo to reveal its parent heading breadcrumb above the item and click any heading to jump to it.
- **Optional Full Outline Mode**: Enable **Show outline in Todos** in settings to view the document's full heading tree with indentation guides and hover-to-reveal collapse controls (Left / Right / Bottom).
- **Automatic UI Language**: Follows Obsidian's configured app language (English / Chinese).

## Settings

Open **Settings → Community plugins → Todos**:

- **Show outline in Todos** *(default: off)*: Display all document headings in the Todos view in a collapsible tree with indentation guides.
  - **Outline collapse button position** *(default: Left)*: Choose where the collapse button appears after hovering a heading for 0.3s (`Left`, `Right`, or `Bottom`).
- **Double-click todo to show its outline** *(default: on)*: Double-click a todo to reveal its parent heading path when full outline mode is off.

## Installation

### From Community Plugins

Once approved in the Obsidian Community Plugins directory, search for **Todos** in **Settings → Community plugins → Browse**.

### Manual Installation

1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/lorenzozanee/obsidian-todos/releases/latest).
2. Create a folder `.obsidian/plugins/todos/` in your vault and place the downloaded files inside it.
3. Reload Obsidian and enable **Todos** under **Settings → Community plugins**.

## Development

```bash
npm install
npm run lint
npm run build
```

## License

[MIT](LICENSE)
