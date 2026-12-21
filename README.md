# AI Flow Studio - Pro

Open `index.html` in a modern browser to write reusable prompts, keep alternative templates and combine the output of several flows. The single HTML file works offline and needs no build step, accounts or external assets. Your prompts stay in browser storage unless you copy or export them.

## Write a prompt

Enter your instructions in the **Template** editor. For example, try the following.

```text
Translate the text into {{LANGUAGE}}.
Follow this style guide: {{SHARED:style}}

{{TEXT}}
```

Type `{{` in the template or press **Ctrl + Space** to see existing local variables, shared values and other flows. Filter by typing, then click a suggestion or use the arrow keys and **Enter** or **Tab**. **Escape** dismisses suggestions. The editor colors each kind of tag to match the chips below it.

Fill in the **Variables** panel. Click a variable chip to jump to its field. **Preview** shows the assembled text. **Generate & Copy Prompt** copies it directly when ready. If a value is empty or a flow link is missing or circular, **Review** shows the issues before copying or downloading. Click a warning to open its source, even inside a linked flow. Use **Copy anyway** or **Download anyway** to keep the visible placeholders and error markers.

| Template syntax | Behavior |
|---|---|
| `{{NAME}}` | Uses a case-sensitive local value from this flow. Repeated placeholders share one input. |
| `{{SHARED:style}}` | Uses a value shared across every flow. |
| `{{TAB:Outline}}` | Inserts the output of the active version of the flow named Outline. |
| `\{{NAME}}` | Outputs the literal text `{{NAME}}` without creating an input. |

Input values are inserted literally. If a pasted value contains `{{NAME}}`, the text stays intact regardless of which field was filled first. Only templates expand tags. A linked flow reads its own local values. Backslashes immediately before a tag work in pairs. For example, `\\{{NAME}}` produces one backslash followed by the value of NAME.

Renaming a flow updates links to it across all template versions, preserving escaped examples. Names are matched without regard to case. Use distinct names without braces. If an older workspace contains duplicate names, links resolve to the first matching flow in sidebar order.

The footer counts Unicode code points in the **generated text**, including repeated values and nested flows. Tokens are an estimate of one per four characters, rounded up. Very large expansions stop with a warning instead of producing partial output.

## Manage flows and versions

- Use **+ New Flow** or the sidebar search to organize prompts. Double-click a flow or use the pencil beside its title to rename it. Drag to reorder. The duplicate and delete actions appear on the active flow and on hover or focus.
- The selector above the editor shows the active template version. **New version** copies the current template, including recent edits, and selects the copy. On small screens use the plus button.
- With two or more versions, **Compare versions** opens a read-only comparison. Choose the source and target versions to see line numbers, additions and removals. The active selection stays unchanged.
- Edits apply immediately to the selected version. Use the pencil and trash buttons beside the selector to rename or delete it. Names must be nonempty and unique within the flow. Deletion requires confirmation and selects the preceding version when available. Every flow keeps at least one version.
- **Input values belong to the flow.** Versions using the same local variable share its value. Switching to a version without that variable hides the field and retains the value. Duplicating a flow copies all versions and local values into an independent flow.
- **Clear Inputs** clears local inputs across all versions of the current flow. Shared values stay intact. Clearing inputs or deleting a version or flow offers **Undo** for five seconds.
- Hover over the template’s modification time or focus it with the keyboard to see the full date, time and GMT offset in your browser’s local time zone. Drag the bottom edge of a text area to resize it. Line numbers track logical lines.

On wide screens, **Variables** is on the left and **Template** is on the right. Drag the divider to change the split. Drag the sidebar edge to change its width between 150 and 400 pixels. Each divider remembers its position. Double-click it to reset. Narrower workspaces show the template above the variables. On mobile, open the flow drawer with the menu button.

Choose **Hide template** in the top bar to give all variables the full workspace. The inputs share the available height and longer lists scroll. **Show template** restores the previous split. On small screens, use the panel icon beside Focus mode. This browser remembers your choice across flows and reloads. Flows without inputs and broken links opened from Review automatically reveal the template.

To work on a single field, select the template or a variable, then click **Focus mode** near the theme picker or press **Ctrl + Shift + F**. With no selection, Focus mode opens the template or the first variable if the template is hidden. Press **Escape** to return to your previous layout and keep editing the same field.

## Keyboard shortcuts

| Shortcut | Action |
|---|---|
| Ctrl + Enter | Copy the active prompt or open Review if there are issues |
| Ctrl + Space | Show template suggestions |
| Ctrl + Shift + F | Toggle focus mode |
| Ctrl + Shift + N | Create a flow when the browser passes the shortcut to the page |
| ↑ / ↓ on a flow | Move focus between flows |
| Alt + ↑ / ↓ on a flow | Reorder the flow |
| Enter or Space on a flow | Select the flow |
| F2 on a flow | Rename the flow |
| ← / → on either divider | Resize the panels or sidebar |
| Home / End on either divider | Move the divider to its minimum or maximum |
| Tab inside an editor | Insert a tab character |
| Escape followed by Tab, or Shift + Tab | Leave the editor |
| Enter inside an editor | Continue the current indentation |
| Escape | Dismiss suggestions, a dialog, a menu or the drawer, or exit focus mode |

## Saving, backups and recovery

Use the **theme picker** at the top right to choose **Miku Black**, **Miku Light**, **OLED Black** or **Light**. On mobile, tap the circular color swatch. Both black themes use pure black backgrounds. Your choice is saved in this browser.

The **Settings** theme shortcut switches between the two Miku themes or between OLED Black and Light. Settings also contains language selection, help, export, import and reset. The **More options** button beside Generate downloads either the active template as Markdown or its resolved output as plain text.

Changes update the in-memory workspace immediately. The app saves after a 500 ms typing pause and flushes pending edits when changing selections or leaving the page. Check the save indicator. If browser storage is full or unavailable, export a copy before leaving. Browser storage depends on the browser profile and the location of the file. Export before moving the file or switching browsers.

If another tab changes the saved workspace, the stale tab pauses saving. Use **Export Config** in the warning to keep that tab’s edits, then **Load latest** to open the saved copy. The app also tries to keep conflicting edits as a local snapshot. It does not merge simultaneous edits.

### Backups & recovery

In **Settings → Backups & recovery**, save a manual snapshot, download a snapshot as importable JSON or restore it after confirmation. Restore replaces the entire workspace. The same list is available on the recovery screen if the main record becomes unreadable.

The app retains up to five snapshots in this browser. During rapid edits it keeps the starting point and the immediately preceding saved draft, with additional checkpoints about a minute apart. The app also captures the state before deletion, clearing inputs, importing or restoring. Older snapshots may be removed sooner when storage is tight. Snapshots include template and input contents. Clearing the browser's storage or resetting the app removes them. Keep a downloaded copy for independent recovery.

**Export without input values** includes all versions and removes local and shared values and their modification times from the file. Check the templates themselves before sharing.

Version and input timestamps are saved and exported in UTC. The app displays each edit using the local offset in effect when it happened, including daylight saving changes. Older timestamps with an explicit GMT offset are converted on load or import. Unrecognized dates are preserved as supplied.

**Export Config** downloads `studio_config_compact.json` with all versions, active selections, variables and timestamps. Each exported flow also includes a derived `template` string for older readers. Older apps only understand one template, may interpret escaped placeholders differently, and can discard version history when re-exporting.

**Import Config** accepts legacy flow arrays, previous `{ tabs, sharedStore }` exports and versioned configurations. Review the summary before confirming. Import replaces the workspace. It does not merge flows. Export your existing workspace first if you want to keep it.

### Upgrading from v12

The first load converts each previous template into an active version. Enabled instructions and their original `SYSTEM:` and `USER:` headings become ordinary editable text in that version. Examples containing double braces are escaped to preserve literal output. If an old flow had disabled instructions, the original template stays active and **Recovered instructions** holds a separate copy with the instructions included.

The app validates the conversion and verifies the new record after writing. It keeps the old workspace records untouched and uses the new record on subsequent loads. Keeping both can require additional browser storage. If existing data cannot be read safely, automatic saving pauses. **Download original data** preserves the raw storage records for recovery. This diagnostic file is distinct from an importable configuration export.

| Storage key | Purpose |
|---|---|
| `modular_studio_v13` | Workspace with schema version, flows, active flow ID and shared values |
| `modular_backups_v1` | Local workspace snapshots |
| `editor_split_v1` | Preferred template panel percentage |
| `template_hidden_v1` | Whether to hide the template when opening flows with inputs |
| `modular_flows_v12`, `active_tab_id_v12`, `modular_shared_v12` | Original workspace retained after migration |
| `theme_mode_v12`, `app_lang_v12`, `sidebar_width_v12` | Existing preferences |

**Clear Studio Data** permanently removes both workspace generations, all local snapshots and these preferences after confirmation. It leaves unrelated browser data alone.

## Development

The application uses HTML, CSS and vanilla JavaScript. Use tabs for code indentation. Playwright tests open the file in isolated browser contexts.

```sh
npm install
npx playwright install chromium
npm test
```

To use an installed Microsoft Edge browser, run the following in PowerShell.

```powershell
$env:PLAYWRIGHT_CHANNEL = 'msedge'
npm.cmd test
```

The suite covers version editing and persistence, migration and recovery, import and export, flow management, output generation, accessibility controls and responsive layouts.

## License

This project is provided as-is for personal and educational use.
