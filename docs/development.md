# Development

Use Node.js 22.15 or newer. From the repository root, run `npm ci` and then `npm test`. The tests rebuild the userscript and run offline against local fixtures. To build only, run `npm run build`.

Run `npm run lint` to rebuild the userscript and check both the source and the generated bundle. `npm run lint:fix` applies automatic fixes outside `out/`, then rebuilds and checks everything.

- Use four spaces for indentation. Always use braces for conditionals and loops, even for a single statement.
- Keep imports together and declare one variable per statement. Leave a blank line after imports and after each group of declarations.
- Leave a blank line before multiline blocks, standalone `return` and `throw` statements, and between a closing block and the next statement.

Edit the sources in `src/`. Rollup bundles `main.mjs` and its local assets into one readable userscript. The build takes the version from `package.json`. The [interactive prototype](../prototype/) loads the same views and styles from the local server and uses a sample feed.

Keep static markup in the HTML templates and styling in the scoped CSS files. `createUi` in `src/dom.mjs` clones a template by ID and exposes its `data-ref` elements to the JavaScript that handles events and updates. Set activity text and imported values through DOM text or form properties. Only the project's own templates go through the HTML parser.

- Use `src/feed.html` for the feed controls, banners and loading prompts. Shared UI styles live in `src/ui.css`. The feed watcher installs `src/styles.css` while filtering is active.
- Edit the dialog, rule rows and import review in `src/editor/`. The private paste document has its own HTML, CSS and isolated script in `src/editor/paste/`.
- The Rollup plugin and Mocha loader share the serializer for `.html`, `.css` and `.inline.js` files. Use `.inline.js` only for code that runs in the separate paste document.

The main entry points for settings and filtering are below.

- `convertLegacy(config, version)` validates edited 1.x settings and converts them to the versioned format in `settings.mjs`. Its review data stays separate from the settings.
- `readPreferences(source)` reads a local 1.x literal or a 2.0 JSON backup for review. Only confirmed preferences go to the manager.
- `createStorage(manager)` validates manager data and verifies each confirmed save. An interrupted write keeps the last working pair of preferences available.
- `createRuleFilter(rules)` prepares the rules once and returns a function that decides whether to hide a card. It leaves the DOM untouched.
- `watchFeed(window, settings)` manages the current feed. Its `apply` method accepts verified settings and `dispose` releases controls, cards and observers. Each enabled feed has its own `FeedLoader` for pagination and cancellation.
- `ActivityBatches` tracks which activities belong to each search, including multiple cards for the same activity. The live feed and the preview use the same `activityKey`.

The browser file is `out/activityFeedFilter.user.js`. For a live check, use a temporary browser profile with just that copy enabled. On an anime or manga Social page, choose **Hide matching** and **No comments**, then compare the preview with the result after applying and reloading.

See the [draft 2.0 release instructions](release-2.0.md). [Automatic Greasy Fork updates](greasy-fork.md) require one-time activation.

## Download a branch build

1. Back up any 1.x edits before switching builds.
2. Download the [preview ZIP (`dev`)](https://nightly.link/SeyTi01/anilist-activity-feed-filter/workflows/test/dev/activityFeedFilter.zip).
3. Extract `activityFeedFilter.user.js` and import it into your userscript manager. Keep only one copy enabled.
4. Reload AniList and open **Filters** beside the feed heading. To bring over 1.x settings, select **Import & export**.

The [production ZIP (`main`)](https://nightly.link/SeyTi01/anilist-activity-feed-filter/workflows/test/main/activityFeedFilter.zip) becomes available after the first successful push with this workflow on `main`. Both downloads use the `activityFeedFilter` artifact from [GitHub Actions](https://github.com/SeyTi01/anilist-activity-feed-filter/actions/workflows/test.yml). The workflow uploads it after lint and tests pass on a branch push.
