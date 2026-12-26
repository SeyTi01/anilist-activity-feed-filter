# AniList Activity-Feed Filter

Hide GIFs on Home, skip posts with certain keywords, or show only activities with comments. In 2.0, you can set up filters directly on AniList and preview what stays visible before you save.

> **Edited your filters in 1.x?** An update can overwrite your changes. Before updating, open the script in your userscript manager and copy all the code into a text file. Keep it to [import your settings](#bring-your-settings-from-1x).

## Install

1. Install a userscript manager such as Violentmonkey or Tampermonkey.
2. Open [AniList Activity-Feed Filter on Greasy Fork](https://greasyfork.org/en/scripts/475234-anilist-activity-feed-filter) and choose **Install this script**. If the listing still shows 1.x, follow the [preview installation steps](docs/development.md#download-a-branch-build) instead.
3. Confirm the installation in your manager and reload [AniList](https://anilist.co/).

## Show only activities with comments

1. Open the **Social** tab on an anime or manga page and choose **Configure**. If you've already set up filters, open **Filters** beside the feed heading.
2. Choose **Custom** to filter anime and manga Social feeds without changing Home or profiles.
3. Under **Hide matching**, select **No comments**.
4. Check the preview and choose **Apply**. If too few activities remain, **Apply & search** looks for more.

![AniList’s Social filter editor with Custom, Hide matching and No comments selected](docs/social-filter.png)

Use **Pause** to see everything again without losing your filters.

## Bring your settings from 1.x

After updating to 2.0, choose **Import 1.x settings** on AniList. Select your saved script (versions 1.8–1.8.6), review your filters, then choose **Apply to all feeds**.

If the update already replaced your edits, check your manager's backups or another browser or device. A fresh download only includes the default settings.

For future backups, go to **Filters → Import & export → Download saved backup**.

[Changelog](changelog.md) · [Development](docs/development.md) · [MIT License](LICENSE) · [SeyTi01](https://github.com/SeyTi01)
