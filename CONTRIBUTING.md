# Contributing to Nova Tab

Thank you for your interest in contributing to Nova Tab. This guide covers what you need to get started.

## Prerequisites

- [Bun](https://bun.sh) >= 1.0
- Node.js >= 20
- Google Chrome or a Chromium-based browser

## Getting Started

```sh
git clone https://github.com/your-org/nova-tab.git
cd nova-tab
bun install
bun run dev
```

Then load the extension in Chrome:

1. Navigate to `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select the `dist/` directory

The dev server supports HMR, so changes to React components will hot-reload in the new tab page.

## Project Structure

The codebase is organized around a one-directional data flow: connectors fetch data into `chrome.storage.local`, and widgets read it reactively via the `useWidgetData` hook. Connectors and widgets never reference each other directly.

Key directories:

- `src/connectors/` -- data source plugins (Gmail, Calendar, Plaid, etc.)
- `src/widgets/` -- display components (charts, tables, interactive editors)
- `src/core/pipeline/` -- transform engine that sits between data and display
- `src/stores/` -- Zustand stores persisted to chrome.storage
- `src/components/` -- shared UI (widget picker, connector manager, query workbench)

See the [README](README.md) for a full project structure breakdown.

## Adding a Widget

1. Create your component in `src/widgets/displays/` (data-driven) or `src/widgets/interactive/` (stateful).
2. Register it in the `staticWidgets` or `dataWidgets` map in `src/widgets/base/WidgetShell.tsx`.
3. Add a template entry in `src/components/WidgetPicker.tsx`.

See [PLUGIN_DEVELOPMENT.md](PLUGIN_DEVELOPMENT.md) for a detailed guide.

## Adding a Connector

1. Create `src/connectors/your-service/your-connector.ts` extending `BaseConnector`.
2. Implement the `manifest` property and `fetch()` method.
3. Register the connector in `src/connectors/index.ts`.

See [PLUGIN_DEVELOPMENT.md](PLUGIN_DEVELOPMENT.md) for a detailed guide.

## Code Style

- TypeScript strict mode is enabled. Do not use `any` unless absolutely necessary.
- Use `const` by default. Never use `var`.
- React components must be functional components using hooks. No class components.
- Follow existing patterns in the codebase for naming, file organization, and imports.

## Pull Request Process

- Keep PRs focused: one feature or fix per PR.
- Run `bun run build` before submitting to ensure the production build succeeds.
- In the PR description, explain **what** changed and **why**.
- If your change affects the UI, include a screenshot or brief description of the visual result.

## Testing

There is no automated test infrastructure yet. This is planned for a future milestone. For now, manually verify your changes work correctly in Chrome by loading the built extension.

## License

By contributing, you agree that your contributions will be licensed under the [MIT License](LICENSE).
