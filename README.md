# Anilist: Activity-Feed Filter

Control the content displayed in your activity feeds.

> **Edited your filters in 1.x? Back up your settings before 2.0.**
>
> An update can overwrite your changes. Open the installed script in your userscript manager, copy all the code, and save it in a text file. If automatic updates are enabled, do this now. The copy on Greasy Fork only contains the default settings.

With the [2.0 preview](#20-preview), you can keep discussions on anime and manga pages, hide GIFs on Home and leave profiles alone. Check the effect on loaded activities before saving. See [what changed](changelog.md).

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

To find discussions on an anime page, open **Filters**, choose **Custom**, keep **Hide matching** and check **No comments**. The preview counts all loaded activities, including hidden ones. Choose **Apply** to show the discussions. You can still open their replies. **Pause** temporarily restores the feed and stops automatic loading. **Resume** uses the saved filters again.

In **Preferences**, choose which feeds use the shared **Default** rules. **Custom** starts with a separate copy of the defaults for that feed type. Anime and manga Social share one selection. Switching to **Default** or **Disabled** keeps your custom rules for later. **Disabled** shows all activities and stops automatic loading. The minimum visible count applies to every enabled feed.

### Combine conditions

- Each standalone checkbox is one rule. To match images with no likes, choose **Add group**, then **Images** and **No likes**. Leave the standalone **Images** box clear unless you want to match every image as well.
- A post matches if it satisfies any rule. **AND** joins requirements in a group. **OR** separates groups. **Only show matching** keeps just the matches. With no rules, both modes show everything.
- Choose **Keywords** to enter a phrase. Use **+ AND** for another required term in the same post, **Add phrase** for alternatives and **Match case** for capitalization. The editor closes when no rule uses keywords. Re-enable them to reuse your phrases.
- **Reset filters** clears the current rules in the draft. **Reset all** in Preferences resets every feed and the minimum. **Cancel** or Escape discards the draft.

Keywords search the list status and title or the text of the post or message. In 2.0, searches skip author labels, menus, timestamps, counts and replies, including for imported 1.x rules. A name mentioned in the post still matches.

Type a phrase as it appears on the page, such as `plans to watch Cowboy Bebop`. Spaces, line breaks and paragraph breaks count as a single space. Equivalent spellings such as `é` and `e` with a combining accent match, while `e` alone stays distinct. The saved spelling and line breaks stay intact.

Enter at least one non-space character in each term. If old settings contain blank phrases, affected feeds stay unfiltered while you repair them. **Remove blank keywords** clears blank terms across all feeds, including inactive rules. Check the draft before applying it.

### Loading more activities

The script hides cards in place so AniList can finish rendering them. It checks every image, so a post with both a GIF and a still image can match either rule. **Videos & YouTube** also matches embedded YouTube players.

**GIFs** checks the source the browser selects, including responsive images. It recognizes a `.gif` path, an explicit `format=gif` query or an inline `data:image/gif` URL. An explicit format takes precedence over the path. Other images count as **Images**. The script makes no extra requests to identify file types or check for animation.

If the loaded activities fall short of your minimum and AniList offers more, choose **Apply & search**. Even with zero visible so far, the script will try to find more activities. The preview itself never requests a page.

The loading panel shows progress toward the minimum for the first batch and each **Load More** click. The default is two new visible activities. If ten automatic attempts leave you short and more activities may be available, **Search limit reached** appears. **Continue loading** allows ten more attempts. Activities already found still count toward the same target.

Repeated activities count once when AniList provides a permalink. If AniList waits for the bottom of the feed to come into view, choose **Scroll down to continue**. Loading stops when you select **Cancel** or after 15 seconds without new cards.

### Bring your settings from 1.x

1. **Before updating**, save the complete edited script from your manager as a local text file. Include the header so the importer can identify the version.
2. **After updating**, open **Import 1.x settings** or **Filters → Import & export**. Choose your saved file or select **Paste text** and paste into the private field. The importer accepts scripts from 1.8 through 1.8.6, a `config` declaration or just its object. It reads literal values locally and discards the source. If private paste is unavailable, choose a file.
3. If asked, choose whether **Images** also matched GIFs. Versions through 1.8.2 included GIFs. From 1.8.3 they were separate. Check the rules, feeds, keywords and minimum against the review. Linked conditions override their individual switches.
4. Make corrections in **Filters** or **Preferences**. **Cancel** discards the draft. **Apply** saves it in your manager. An import that replaces saved settings offers **Undo**. Later in-place updates use your saved preferences automatically.

**Missing your backup?** Check manager exports or another browser, profile or device that still has the edited script. Save that copy before it updates. A fresh download only has the author's defaults. It cannot reconstruct personal edits from an overwritten script. If no copy survives, rebuild your rules with **Configure**. For older scripts or custom logic, enter the rules manually.

### Back up and restore 2.0 preferences

Choose **Filters → Import & export → Download saved backup**. Keep the JSON file somewhere private. It contains the last applied settings, including keywords and inactive custom rules. To restore it, choose the file on the same tab, review the differences and select **Apply**. Use a newer script if the backup needs a newer settings format.

To undo a recent change, open **Import & export → Review previous settings**. Compare the copy from before your last change with the current save. **Discard review** returns to your draft. **Apply** restores the reviewed settings.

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

Edit the modules in `src/`. Rollup bundles `main.mjs` into one readable userscript. The build takes the version from `package.json`. The [interactive prototype](prototype/) shares the editor components and uses a sample feed.

- `convertLegacy(config, version)` validates edited 1.x settings and converts them to the versioned format in `settings.mjs`. Its review data stays separate from the settings.
- `readPreferences(source)` reads a local 1.x literal or a 2.0 JSON backup for review. Only confirmed preferences go to the manager.
- `createStorage(manager)` validates manager data and verifies each confirmed save. An interrupted write keeps the last working pair of preferences available.
- `createRuleFilter(rules)` prepares the rules once and returns a function that decides whether to hide a card. It leaves the DOM untouched.
- Rollup embeds `src/styles.css` in the userscript at build time.
- `watchFeed(window, settings)` manages the current feed. Its `apply` method accepts verified settings and `dispose` releases controls, cards and observers. Each enabled feed has its own `FeedLoader` for pagination and cancellation.

The browser file is `out/activityFeedFilter.user.js`. For a live check, use a temporary browser profile with just that copy enabled. On an anime or manga Social page, choose **Hide matching** and **No comments**, then compare the preview with the result after applying and reloading.

See the [draft 2.0 release instructions](docs/release-2.0.md). [Automatic Greasy Fork updates](docs/greasy-fork.md) require one-time activation.

## Author

- [SeyTi01](https://github.com/SeyTi01)

## License

This project is licensed under the [MIT License](LICENSE).
