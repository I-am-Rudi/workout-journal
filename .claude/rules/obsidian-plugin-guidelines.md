# Obsidian plugin guidelines

Apply these to every change in this repository: new features, fixes, UI text,
styles, the manifest and the README. They come from Obsidian's Plugin
guidelines, Submission requirements for plugins, Developer policies and the
plugin self-critique checklist (source: `obsidianmd/obsidian-developer-docs`,
`en/Plugins/Releasing/Plugin guidelines.md` and `en/Community directory/`),
plus the rules of `eslint-plugin-obsidianmd`. docs.obsidian.md is not
reachable from cloud sessions; read the same pages by cloning that repository.

## Policies (the plugin is removed from the directory if broken)

- No obfuscated code, no ads loaded over the network, no client-side telemetry,
  no self-updating or installing dependencies at runtime.
- Disclose in the README: network use (which service and why), access to files
  outside the vault, accounts, payments, server-side telemetry. The exercise
  pictures load from a CDN; that is already disclosed under "Pictures and
  network use". Any new network use must be added there.
- Keep the LICENSE (MIT) and the NOTICE for the exercise dataset. Don't use
  "Obsidian" in a way that suggests a first-party plugin.

## Manifest

- `description`: at most 250 characters, starts with an action, ends with a
  period, no emoji, correct capitalisation of proper nouns and acronyms.
- `minAppVersion` (1.7.2) must cover every API used. Check `@since` in
  `node_modules/obsidian/obsidian.d.ts` before using an API.
- `isDesktopOnly` is false, so no Node.js or Electron APIs (`fs`, `path`,
  `os`, `crypto`, `electron`, `process.platform`). Use `Platform` and Web APIs.
  No regex lookbehind (iOS below 16.4).
- No `fundingUrl` unless donations are accepted.

## Commands

- Sentence case. No plugin name, no plugin ID and no word "command" in the
  name or the ID; Obsidian prefixes both.
- No default hotkeys.
- `callback` when the command always runs; `checkCallback` (and use its
  `checking` argument) when it depends on state; `editorCallback` /
  `editorCheckCallback` when it needs an active Markdown editor.

## UI text

- Sentence case everywhere: settings, buttons, headings, notices, placeholders.
  Proper nouns and acronyms keep their capitals: Strong, CSV, Markdown, YAML,
  Obsidian. Units stay lowercase: kg, lb, km, mi, s, min.
- Settings: general settings at the top without a heading; headings only when
  there is more than one section, made with `new Setting(el).setName(…).setHeading()`,
  never `<h1>`/`<h2>`, and never containing the word "settings" or "options".

## Code

- Use `this.app` (or an `app` passed in), never the global `app`.
- Console: only errors show by default. `console.error` for real failures,
  `console.debug` for diagnostics, no `console.log`; avoid `console.warn`.
- No `innerHTML`, `outerHTML` or `insertAdjacentHTML`. Build DOM with
  `createEl`/`createDiv`/`createSpan` and the helpers in `src/utils/uiKit.ts`;
  clear with `el.empty()`.
- Clean up everything you create: `registerEvent`, `registerDomEvent`,
  `registerInterval`, or remove listeners and clear timers in `onClose` /
  `onunload`. Don't detach leaves in `onunload`.
- Popout windows: `activeDocument`/`activeWindow` or `el.doc`/`el.win` instead
  of `document`/global window state; `window.setTimeout`,
  `window.setInterval`, `window.requestAnimationFrame`,
  `window.cancelAnimationFrame`; check DOM nodes with
  `node.instanceOf(HTMLElement)`, not `instanceof` (for an event target:
  `(evt.target as Node | null)?.instanceOf(...)`).
- Workspace: no `workspace.activeLeaf`; use `getActiveViewOfType()` or
  `workspace.activeEditor`. Don't keep references to custom views on the
  plugin; find them with `getLeavesOfType()`. Views must cope with being
  deferred (read state in `onOpen`).
- Vault: edit the open note through the `Editor`; edit files in the background
  with `vault.process`, never `vault.modify`; change frontmatter with
  `fileManager.processFrontMatter`; delete with `fileManager.trashFile`; find
  files with `getFileByPath`/`getAbstractFileByPath`, never by iterating
  `getFiles()`; pass user-entered and constructed paths through
  `normalizePath()`; prefer the Vault API over `vault.adapter` (the adapter is
  only for the crash-recovery file in the plugin's config folder, found
  through `vault.configDir`, never a hardcoded `.obsidian`).
- Network: `requestUrl`, never `fetch` or axios.
- TypeScript: `const`/`let`, `async`/`await` over `.then()` chains, no
  `as any`, `instanceof` before casting to `TFile`/`TFolder`, no module-level
  mutable globals. The project's TypeScript 4.7 DOM typings miss newer APIs
  (for example Wake Lock); declare the few members used locally instead of
  casting to `any`.
- Plugin data goes through `loadData()`/`saveData()`.

## Styling

- No inline styles (`el.style.*`, `style=`). Use classes in `styles.css`,
  prefixed `wj-`, and Obsidian's CSS variables; `setCssProps` only for CSS
  custom properties that carry a computed value.
- Never restyle Obsidian's own elements globally (`.modal`, `.setting-item`,
  `body`, …). Scope rules to the plugin's classes: modals carry `wj-modal` on
  the content and `wj-modal-shell` on the window via `markPluginModal()`,
  called in `onOpen`. Keep the specificity of existing rules in mind (use
  `:where()` when scoping must not change it).

## Release build

- `main.js` is never committed; the release workflow builds it from a tag.
- The production build is minified (`minify: prod` in `esbuild.config.mjs`).
- Keep the lock file committed. Be sparing with new dependencies.

## Checking a change

1. `npm run build` (type check and production build) must pass.
2. Run Obsidian's lint rules from the repository root. They need ESLint 9 and
   TypeScript 5, so install them outside the project instead of adding them
   as dependencies:

   ```sh
   L="$SCRATCH/obsidian-lint"   # any directory outside the repo
   mkdir -p "$L" && cd "$L" && npm init -y >/dev/null
   npm install eslint@9 typescript-eslint@8 typescript@5 eslint-plugin-obsidianmd obsidian@1.8.7
   cat > "$L/eslint.config.mjs" <<'EOF'
   import { defineConfig, globalIgnores } from "eslint/config";
   import obsidianmd from "eslint-plugin-obsidianmd";
   export default defineConfig([
     globalIgnores(["node_modules", "main.js", "esbuild.config.mjs", "version-bump.mjs", "scripts/**", "src/data/**"]),
     ...obsidianmd.configs.recommended,
     { languageOptions: { parserOptions: { projectService: { allowDefaultProject: ["eslint.config.*"] }, tsconfigRootDir: "<repo root>" } },
       rules: { "obsidianmd/ui/sentence-case": ["warn", { brands: ["Obsidian", "Strong", "Markdown", "YAML", "Dataview", "BRAT", "GitHub"], acronyms: ["CSV", "YAML", "URL", "ID", "PDF"] }] } },
   ]);
   EOF
   cd "<repo root>" && "$L/node_modules/.bin/eslint" -c "$L/eslint.config.mjs" .
   ```

   New code must add no findings. Known false positives that stay: units (kg,
   lb, km, mi) and file names (`workouts.csv`) flagged by sentence case, the
   Markdown placeholder in the note templates page, and the ribbon tooltip
   "Workout Journal" (the plugin's name).
