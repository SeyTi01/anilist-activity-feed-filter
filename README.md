# Anilist: Activity-Feed Filter

Control the content displayed in your activity feeds.

> **Edited your filters in 1.x? Back up your settings before 2.0.**
>
> An update can overwrite your changes. Open the installed script in your userscript manager, copy all the code, and save it in a text file. If automatic updates are enabled, do this now. The copy on Greasy Fork only contains the default settings.

With the [2.0 preview](#20-preview), you can show only activities with comments on anime and manga pages, hide GIFs on Home and leave profiles alone. Check the effect on loaded activities before saving. See [what changed](changelog.md).

## Installation

1. Install a userscript manager such as Violentmonkey or Tampermonkey.
2. Open [AniList Activity-Feed Filter on Greasy Fork](https://greasyfork.org/en/scripts/475234-anilist-activity-feed-filter) and choose **Install this script**.
3. Check the version in the manager. For 1.x, follow [1.x configuration](#1x-configuration). For 2.0, confirm the update and reload AniList. The script asks to store settings and add a manager menu command. Keep only one copy enabled.

### Download a branch build

Use [Greasy Fork](https://greasyfork.org/en/scripts/475234-anilist-activity-feed-filter) for the published script. For a branch build, download the ZIP via nightly.link or open the corresponding [GitHub Actions run](https://github.com/SeyTi01/anilist-activity-feed-filter/actions/workflows/test.yml) and download the `activityFeedFilter` artifact. The workflow uploads it after lint and tests pass on a branch push, including a merge.

- [Preview (`dev`) ZIP](https://nightly.link/SeyTi01/anilist-activity-feed-filter/workflows/test/dev/activityFeedFilter.zip)
- [Production (`main`) ZIP](https://nightly.link/SeyTi01/anilist-activity-feed-filter/workflows/test/main/activityFeedFilter.zip) will be available after the first successful push with this workflow on `main`.

Back up any 1.x edits before switching builds. Extract `activityFeedFilter.user.js` and import it into your userscript manager. If the manager offers to create a second entry, check the script name and namespace before proceeding.

## 2.0 preview

On a feed with no saved settings, choose **Configure**, **Import 1.x settings** or **Later**. The feed stays unchanged until you choose **Apply**. **Later** dismisses setup until you reload. Reopen **Filters** beside the feed heading or **Activity filters…** in the userscript manager, even if you disabled every feed.

The label beside **Filters** shows whether setup is pending, the feed is disabled or paused, or your settings need attention. An active feed shows its rule count. **0 rules · Auto-load** means all activities are visible and the minimum still applies.

To see only activities with comments on anime and manga Social, open **Filters** on Social and choose **Custom**. Under **Hide matching**, check only **No comments** and leave **Combinations** empty. Review the preview, then choose **Apply**.

**Pause** reveals all cards and stops automatic loading. If you edit only another feed, this feed stays paused. The preview shows what you will see after resuming.

### Shared defaults and individual feeds

Open **Defaults** to edit the shared rules. The names above the rules show which feeds use them. For example, if Home and Social use **Default**, changing the shared rules affects both when you apply.

Choose a mode for the current feed in **Feed**, or manage all four feeds in **Preferences**. Anime and manga Social share one selection.

- **Default** follows the shared rules. Choose **Edit defaults** to open the shared editor.
- **Custom** shows the rules for this feed only. The first time, it starts with a copy of the defaults. Switching away and back keeps your own edits. **Copy defaults** replaces the custom rules and phrases with a fresh copy. Use **Undo** before your next edit to reverse the copy.
- **Disabled** shows all activities and stops automatic loading. The minimum applies to every enabled feed.

To edit another feed, including signed-out Home, select **Custom** beside it in **Preferences**, then choose **Edit**. The preview counts only activities on the page you have open. Check the names of the affected feeds above **Apply**.

### Combine conditions

- Each standalone checkbox is one rule. To match images with no likes, choose **Add group**, then **Images** and **No likes**. Leave the standalone **Images** box clear unless you want to match every image as well.
- A post matches if it satisfies any rule. **AND** joins requirements in a group. **OR** separates groups. **Only show matching** keeps just the matches. With no rules, both modes show everything.
- Choose **Keywords** to enter a phrase. Use **+ AND** for a required term in the same post, **Add phrase** for alternatives and **Match case** for capitalization. All keyword conditions in a rule set use the same phrases. Turning them off keeps the phrases in settings and backups. Choose **Clear saved phrases** to remove them.
- Follow **Go to field** to finish a draft. Warnings about duplicate, impossible or overlapping rules let you continue. Expand **Matches by rule** to see counts and **Why this matched** for individual examples. The total counts an activity once even when several rules match.
- **Reset filters** clears the selected rules and phrases. **Reset all** in Preferences resets every feed and the minimum. Use **Undo** before making another edit. **Discard changes** or Escape closes the draft without saving.

Keywords search the list status and title or the text of the post or message. In 2.0, searches skip author labels, menus, timestamps, counts and replies, including for imported 1.x rules. A name mentioned in the post still matches.

Type a phrase as it appears on the page, such as `plans to watch Cowboy Bebop`. Spaces, line breaks and paragraph breaks count as a single space. Equivalent spellings such as `é` and `e` with a combining accent match, while `e` alone stays distinct. The saved spelling and line breaks stay intact.

Enter at least one non-space character in each term. If old settings contain blank phrases, affected feeds stay unfiltered while you repair them. **Remove blank keywords** clears blank terms across all feeds, including inactive rules. Check the draft before applying it.

### Loading more activities

The script hides cards in place so AniList can finish rendering them. It checks every image, so a post with both a GIF and a still image can match either rule. **Videos & YouTube** also matches embedded YouTube players.

**GIFs** checks the source the browser selects, including responsive images. It recognizes a `.gif` path, an explicit `format=gif` query or an inline `data:image/gif` URL. An explicit format takes precedence over the path. Other images count as **Images**. The script makes no extra requests to identify file types or check for animation.

If the loaded activities fall short of your minimum and AniList offers more, choose **Apply & search**. Even with zero visible so far, the script will try to find more activities. The preview itself never requests a page.

The loading panel counts all visible activities on the first page and only new ones after each **Load More** click. The default minimum is two. Repeated activities count once when AniList provides a permalink. If AniList waits for the bottom of the feed to come into view, choose **Scroll down to continue**.

Use **Stop search** on the panel or in the editor to stop loading without discarding a draft. After ten automatic attempts, **Continue loading** allows ten more attempts toward the same target, or **Dismiss** ends the search. After 15 seconds without new cards, use **Retry** if AniList still offers more. The feed also tells you when it is waiting, when all loaded activities are hidden or when there are no more results.

### Bring your settings from 1.x

1. **Before updating**, save the complete edited script from your manager as a local text file. Include the header so the importer can identify the version.
2. **After updating**, open **Import 1.x settings** or **Filters → Import & export**. Choose your saved file or select **Paste text** and paste into the private field. The importer accepts scripts from 1.8 through 1.8.6, a `config` declaration or just its object. It reads literal values locally and discards the source. If private paste is unavailable, choose a file.
3. If asked, choose whether **Images** also matched GIFs. Versions through 1.8.2 included GIFs. From 1.8.3 they were separate. Check the rules, feeds, keywords and minimum against the review. Linked conditions override their individual switches.
4. If you picked the wrong file, use **Back** or **Choose another file** at the GIF question. During review, **Start over** returns to the earlier draft. Choose **Edit defaults** for shared rules or **Edit preferences** for individual feeds and the minimum. Use **Back to review** to check your changes. **Apply to all feeds** saves the reviewed settings in your manager. An import that replaces saved settings offers **Undo**.

**Missing your backup?** Check manager exports or another browser, profile or device that still has the edited script. Save that copy before it updates. A fresh download only has the author's defaults. It cannot reconstruct personal edits from an overwritten script. If no copy survives, rebuild your rules with **Configure**. For older scripts or custom logic, enter the rules manually.

### Back up and restore 2.0 preferences

Choose **Filters → Import & export → Download saved backup**. Keep the JSON file somewhere private. It contains the last applied settings, including keywords and inactive custom rules. To restore it, choose the file on the same tab, review the differences and select **Apply**. Use a newer script if the backup needs a newer settings format.

To undo a recent change, open **Import & export → Review previous settings**. Compare the copy from before your last change with the current save. **Discard review** returns to your draft. **Apply to all feeds** restores the reviewed settings.

If another tab saved changes while you were editing, your draft stays open. Check your edits before choosing **Discard draft & reload** to start from the newer settings. To refresh the feed in another tab, pause and resume filtering.

If the current save is missing or damaged, **Dismiss** hides the notice until you reload. Any recovery copy stays available in **Import & export**. If a save fails, check your manager's storage permissions and retry. Closing the entire browser immediately after **Apply** can lose the last change. Keep an independent backup before switching managers or removing the script.

## 1.x configuration

Only 1.x uses an editable `config` object at the top of the installed script. Save your changes, reload AniList and keep a copy outside the manager. In 2.0, use [Import & export](#bring-your-settings-from-1x) to bring those settings forward.

<details>
<summary>1.x fields, grouping examples and editing instructions</summary>

- `remove`:
  - `images` (Default: `false`): Set to `true` to remove activities containing images. Set to `false` to keep them.
  - `gifs` (Default: `false`): Set to `true` to remove activities containing gifs. Set to `false` to keep them.
  - `videos` (Default: `false`): Set to `true` to remove activities containing videos. Set to `false` to keep them.
  - `text` (Default: `false`): Set to `true` to remove activities containing only text. Set to `false` to keep them.
  - `uncommented` (Default: `false`): Set to `true` to remove activities that have no comments. Set to `false` to keep them.
  - `unliked` (Default: `false`): Set to `true` to remove activities that have no likes. Set to `false` to keep them.
  - `containsStrings` (Default: `[]`): Remove activities containing user-defined strings. For example, `['plans to watch', 'show-name']`. Leave it as an empty array `[]` if you don't want to use this feature.

- `options`:
  - `targetLoadCount` (Default: `2`): Set a positive integer representing the minimum number of activities to display per click on the "Load More" button.
  - `caseSensitive` (Default: `false`): Set to `true` for case-sensitive string removal. Set to `false` for case-insensitive removal.
  - `reverseConditions` (Default: `false`): Set to `true` to only keep posts that would be removed by the conditions.
  - `linkedConditions` (Default: `[]`): Linked conditions apply even when their individual switches are off. See the grouping rules below.

- `runOn`:
  - `home` (Default: `true`): Set to `true` to run the script on the home feed. Set to `false` to exclude the home feed from processing.
  - `social` (Default: `true`): Set to `true` to run the script on social feeds. Set to `false` to exclude social feeds from processing.
  - `profile` (Default: `false`): Set to `true` to run the script on user profile feeds. Set to `false` to exclude profile feeds from processing.
  - `guestHome` (Default: `false`): Set to `true` to run the script on the home feed for not logged-in users. Set to `false` to exclude the guest home feed from processing.

### How 1.x groups conditions

For `containsStrings`, a flat list matches **any** string. An inner list requires **all** its strings. For example, `[['A', 'B'], 'C']` matches posts with both A and B or with C alone.

For `linkedConditions`, a flat list is one group. Both `['images', 'unliked']` and `[['images', 'unliked']]` match an image post with no likes. Use separate groups for alternatives, such as `[['images'], ['unliked']]`.

### Examples

- `options.linkedConditions: [['images', 'containsStrings'], ['uncommented', 'unliked']]`:
  - Remove activities containing either both images and specific strings, or neither comments nor likes.
- `options.reverseConditions = true`, `remove.images = true`:
  - Remove all activities except those containing images.

### Editing 1.x in Violentmonkey

1. Open the Violentmonkey extension in your browser.
2. Click on the dashboard button.
3. Click on the Edit (`</>`) button below the script.
4. Make the necessary changes to the script.
5. Click on the Save button to save the changes.

</details>

## Development

Use Node.js 22.15 or newer. From the repository root, run `npm ci` and then `npm test`. The tests rebuild the userscript and run offline against local fixtures. To build only, run `npm run build`.

Run `npm run lint` to rebuild the userscript and check both the source and the generated bundle. `npm run lint:fix` applies automatic fixes outside `out/`, then rebuilds and checks everything.

- Use four spaces for indentation. Always use braces for conditionals and loops, even for a single statement.
- Keep imports together and declare one variable per statement. Leave a blank line after imports and after each group of declarations.
- Leave a blank line before multiline blocks, standalone `return` and `throw` statements, and between a closing block and the next statement.

Edit the sources in `src/`. Rollup bundles `main.mjs` and its local assets into one readable userscript. The build takes the version from `package.json`. The [interactive prototype](prototype/) loads the same views and styles from the local server and uses a sample feed.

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

See the [draft 2.0 release instructions](docs/release-2.0.md). [Automatic Greasy Fork updates](docs/greasy-fork.md) require one-time activation.

## Author

- [SeyTi01](https://github.com/SeyTi01)

## License

This project is licensed under the [MIT License](LICENSE).
