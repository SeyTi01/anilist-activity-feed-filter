# Changelog

## Version 2.0.1 (Dec 26, 2026)

- Until you save settings, **Filters** shows **Set up** without a separate banner. Open **Filters → Import & export** to import 1.x settings.
- See which feeds use shared defaults in both matching modes.
- The search card no longer flashes briefly when a feed loads quickly.

## Version 2.0.0 (Dec 26, 2026)

**Before updating, save the full edited 1.x script from your userscript manager.** An update can replace your only copy. After updating, choose **Import 1.x settings** on AniList. A fresh download cannot recover personal edits. See the [migration and recovery guide](README.md#bring-your-settings-from-1x).

### Filters and preferences

- Open **Filters** beside a feed or **Activity filters…** in the manager. Preview loaded activities, edit a draft and apply it without reloading. Pause temporarily to see every card.
- Hide matches or show only matches. Combine conditions with AND and OR, add phrases and required terms and choose whether to match case.
- Jump to unfinished fields and check warnings about conflicting or redundant rules. Expand **Matches by rule** to see counts and why each activity matched.
- Edit shared rules in **Defaults** and see which feeds use them. Choose **Default**, **Custom** or **Disabled** for each feed in **Preferences**. Only **Custom** shows individual rules and the **Copy defaults** button.
- Align the shared defaults panel, reset actions and match details across desktop and phone layouts.
- Keep your custom rules when you switch modes. Undo a copy before making another edit. Changes to other feeds preserve a pause or search on this page.
- Undo resets and clear inactive phrases separately. See the difference between setup, disabled filters, paused filters and automatic loading with zero rules.
- Compare the previous save under **Import & export**. Dismiss recovery notices without losing the backup.
- Keep phrases for reuse when the last keyword rule is unchecked or removed. **Apply & search** can start on an empty feed with a Load More button. See when all activities are hidden, stop a search from the editor or retry a timeout.
- Use shared rules, custom rules or no filtering on Home, anime and manga Social, profiles and signed-out home. Set a minimum number of new visible activities per batch.
- Import literal settings from 1.8 through 1.8.6 locally. Choose another file at the GIF question or return to review while editing an import. See recovery steps specific to your settings and manager.
- Save confirmed preferences in the userscript manager across updates. Export and restore a JSON backup including inactive custom rules. The script now requests manager storage and menu access.

### Feed fixes included in this update

- Search the status and title or post body, including across line breaks. Keywords no longer match author labels, action menus or timestamps. Equivalent Unicode spellings match without changing saved phrases.
- Keep imported multiline keywords intact. Review and repair blank phrases before filtering.
- Count repeated activities once, check late images and pagination, and start fresh when switching Social views. If AniList needs a scroll, use **Scroll down to continue**.
- Keep drafts through feed redraws and warn before another tab's changes could be lost. **Resume** reads the latest saved settings.
- Prevent simultaneous saves across AniList tabs in browsers with Web Locks. Keep the second draft available for review.
- Show **No more results** when a late final page arrives after a timeout.
- Keep the page still while editing, preserve keyboard focus and leave mobile navigation accessible during a search.
- Filter cards already present at startup, nested batches and delayed markdown. Keep hidden cards in the page so AniList can finish rendering them.
- Check every image for stills and GIFs, including mixed posts. Keep replies separate from the original activity.
- Restrict filtering and loading to the selected feed. After ten automatic attempts, **Continue loading** keeps progress toward the same minimum. **Dismiss** ends that batch.
- Reject unsupported configuration values before processing activities. Keep the current filters active when saving fails.

## Version 1.8.5 (Jul 21, 2025)

- Show a message when the configuration is invalid.
- Handle activities added by automatic refresh.

## Version 1.8.4 (Nov 03, 2024)

- Accept `gifs` in linked conditions.

## Version 1.8.3 (Jul 21, 2024)

### Features
- Add option to remove activities with gifs

### Changes
- Remove image option no longer removes gifs

## Version 1.8.2 (Dec 13, 2023)

### Features
- Added option to run the script on the home feed of not logged-in users

## Version 1.8.1 (Nov 19, 2023)

### Fixes
- Resolved an issue with linkedConditions not behaving correctly when the array includes both strings and arrays.
- Fixed a bug where linkedConditions were not functioning correctly when reverseConditions were enabled, along with other conditions.

### Changes
- Changed name and description.
- Changed the order of remove conditions in config.

## Version 1.8 (Nov 14, 2023)

### Features
- Added filter for activities containing only text
- Added option to reverse filter conditions
- containsStrings now supports two-dimensional arrays

### Changes
- Restructured the configuration object

## Version 1.7 (Sep 29, 2023)

### Features
- Remove activities containing images
- Remove activities containing videos
- Specify groups of conditions to be checked together

## Version 1.6 (Sep 20, 2023)

### Features
- Added an option to remove activities containing custom strings
- Fixed the issue where the cancel button appeared when it wasn't supposed to

## Version 1.5 (Sep 18, 2023)

### Features
- Configure the feeds on which the script should run

### Changes
- Fixed null calls on the home feed

## Version 1.4 (Sep 16, 2023)

### Features
- Added config validation

## Version 1.3 (Sep 15, 2023)

### Features
- Added a "Cancel" button to stop loading more activities
- Updated to work on all activity feeds on the site

## Version 1.2 (Sep 14, 2023)

### Features
- Added a feature to automatically trigger DOM events when the site stops loading new elements, eliminating the need for user input until the targetLoadCount of entries is reached

## Version 1.1 (Sep 14, 2023)

### Changes
- Matched URL to also apply to manga

## Version 1.0 (Sep 13, 2023)

### Features
- Remove activities with no comments (optional)
- Remove activities with no likes (optional)
- Load more activities until a minimum number is reached (configurable)

### Notes
- Users are required to refresh the page when opening a show's social feed for the script to work properly.
