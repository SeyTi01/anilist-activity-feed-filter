# Anilist: Activity-Feed Filter

Control the content displayed in your activity feeds.

> **Edited your filters in 1.x? Back up your settings before 2.0.**
>
> An update can overwrite your changes. Open the installed script in your userscript manager, copy all the code, and save it in a text file. If automatic updates are enabled, do this now. The copy on Greasy Fork only contains the default settings.

## Features

- Filter and selectively include or exclude activities based on strings, images, videos, text, comments, or likes.
- Configure the script to run in specific locations such as home feeds, user profile feeds, or social feeds.
- Automatic loading of additional activities until a predefined minimum is achieved.

## Installation

1. Install a userscript manager such as Violentmonkey or Tampermonkey.
2. Open [AniList Activity-Feed Filter on Greasy Fork](https://greasyfork.org/en/scripts/475234-anilist-activity-feed-filter) and choose **Install this script**.
3. Confirm the installation in the manager. Open the script editor and enable the filters you want. All removal rules start off.
4. Save the script and reload AniList. Back up your edited `config` before updating the script.

### Download a branch build

Each push to `main` or `dev`, including a merge, uploads the bundled userscript after lint and tests pass. Download the latest successful build via nightly.link or open the corresponding [GitHub Actions run](https://github.com/SeyTi01/anilist-activity-feed-filter/actions/workflows/test.yml) and download the `activityFeedFilter` artifact.

- [Production (`main`) ZIP](https://nightly.link/SeyTi01/anilist-activity-feed-filter/workflows/test/main/activityFeedFilter.zip)
- [Preview (`dev`) ZIP](https://nightly.link/SeyTi01/anilist-activity-feed-filter/workflows/test/dev/activityFeedFilter.zip)

Extract `activityFeedFilter.user.js` and import it into your userscript manager. Back up your edited `config` before switching builds.

### 2.0 preview

Choose **Filters** beside an activity feed or **Activity filters…** in the userscript manager. The first run leaves the feed alone until you choose **Apply**. To find discussions, choose **Hide matching** and **No comments**. The preview counts all loaded activities, including any already hidden. **Pause** temporarily restores the feed and stops automatic loading. **Resume** uses the saved filters again.

The manager stores confirmed preferences and a recovery copy for this script. After a later change, choose **Review previous settings** and check the draft before applying it. If storage is unavailable, check the script's manager permissions. Keep a separate copy of your 1.x edits while the import tools are in development.

In **Preferences**, choose which feeds use the shared **Default** rules. Choose **Custom** on anime and manga Social to look for discussions there without changing Home. The first custom rules start as a copy of the defaults. Switching to **Default** or **Disabled** keeps that copy for later. **Disabled** shows all activities and stops automatic loading until you enable that feed again. The minimum visible count applies to every enabled feed, including custom feeds.

## 1.x configuration

Customize the script's behavior by editing the `config` object at the top of the script file. Below are the configuration options with their valid values:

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

## How filtering works

The filter hides matching cards in place. It checks all images, so a post containing both a GIF and a still image matches either rule. Reload after editing your configuration.

On the first batch and after each **Load More** click, the script tries to reach `targetLoadCount` visible new activities. If ten automatic attempts leave you short and more activities may be available, you’ll see **Search limit reached**. Select **Continue loading** to try up to ten more times. Activities already found still count toward the same target.

Loading stops when you select **Cancel** or after 15 seconds without new cards.

For `containsStrings`, a flat list matches **any** string. An inner list requires **all** its strings. For example, `[['A', 'B'], 'C']` matches posts with both A and B or with C alone.

For `linkedConditions`, a flat list is one group. Both `['images', 'unliked']` and `[['images', 'unliked']]` match an image post with no likes. Use separate groups for alternatives, such as `[['images'], ['unliked']]`.

## Example usages

- `options.linkedConditions: [['images', 'containsStrings'], ['uncommented', 'unliked']]`:
  - Remove activities containing either both images and specific strings, or neither comments nor likes.
- `options.reverseConditions = true`, `remove.images = true`:
  - Remove all activities except those containing images.

## Editing the config object

Editing User Script Files in Violentmonkey

1. Open the Violentmonkey extension in your browser.
2. Click on the dashboard button.
3. Click on the Edit (`</>`) button below the script.
4. Make the necessary changes to the script.
5. Click on the Save button to save the changes.

## Development

Use Node.js 22.15 or newer. From the repository root, run `npm ci` and then `npm test`. The tests rebuild the userscript and run offline against local fixtures. To build only, run `npm run build`.

Run `npm run lint` to rebuild the userscript and check both the source and the generated bundle. `npm run lint:fix` applies automatic fixes outside `out/`, then rebuilds and checks everything.

- Use four spaces for indentation. Always use braces for conditionals and loops, even for a single statement.
- Keep imports together and declare one variable per statement. Leave a blank line after imports and after each group of declarations.
- Leave a blank line before multiline blocks, standalone `return` and `throw` statements, and between a closing block and the next statement.

Edit the modules in `src/`. Rollup bundles `main.mjs` into one readable userscript. The build takes the version from `package.json`. The [interactive prototype](prototype/) shares the editor components and uses a sample feed.

- `convertLegacy(config, version)` validates edited 1.x settings and converts them to the versioned format in `settings.mjs`. Its review data stays separate from the settings.
- `createStorage(manager)` validates manager data and verifies each confirmed save. An interrupted write keeps the last working pair of preferences available.
- `createRuleFilter(rules)` prepares the rules once and returns a function that decides whether to hide a card. It leaves the DOM untouched.
- Rollup embeds `src/styles.css` in the userscript at build time.
- `watchFeed(window, settings)` manages the current feed. Its `apply` method accepts verified settings and `dispose` releases controls, cards and observers. Each enabled feed has its own `FeedLoader` for pagination and cancellation.

The browser file is `out/activityFeedFilter.user.js`. For a live check, use a temporary browser profile with just that copy enabled. On an anime or manga Social page, choose **Hide matching** and **No comments**, then compare the preview with the result after applying and reloading.

Before releasing, update the package version and changelog and test the generated file. Publishing is a separate manual step.

## Author

- [SeyTi01](https://github.com/SeyTi01)

## License

This project is licensed under the [MIT License](LICENSE).
