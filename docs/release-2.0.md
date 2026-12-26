# Draft release instructions for 2.0.0

Plan one public update from 1.8.5 to 2.0.0. The maintenance work previously listed under the unreleased 1.8.6 is included. The preview stays on `dev` until the production steps are approved. Merging to `main`, tagging, publishing a release and updating Greasy Fork each require separate authorization.

## Draft user announcement

**Back up your edited 1.x script before updating.** Open the installed copy in your userscript manager. Save all of its code, including the version header, in a local text file. Do this before automatic updates can replace it.

In 2.0 you can edit rules on AniList, preview which activities remain and use different filters on each feed. Your manager may list new permissions for saving settings and adding a menu command. Update the existing installation and keep one copy enabled.

After updating, reload AniList. Choose **Import 1.x settings**, select your saved copy, check the review and choose **Apply to all feeds**. For a fresh setup, choose **Configure**. Later you can open **Filters → Import & export** to download a JSON backup. Future in-place updates use your saved preferences.

If the update already replaced your edits, check manager backups or a copy in another browser, profile or device before it updates. A fresh download contains only defaults. Without a surviving copy, set up your filters again. See the [setup and recovery guide](https://github.com/SeyTi01/anilist-activity-feed-filter#bring-your-settings-from-1x).

## Maintainer checklist

1. Confirm the reviewed `dev` commit and preview bundle digest. Keep the beta version until production preparation is approved. Keep the backup warning visible before distributing the update.
2. On the approved production integration branch, compare both heads again. The historical 1.8.1 branch and the modular source have diverged. If the three known conflicts recur, keep the reviewed preview README and leave `src/activityFeedFilter.user.js` and `tests/activityHandler.test.js` deleted. The converter suppresses standalone switches for linked conditions, including in reverse mode. The matching regressions are in `tests/filter.test.mjs`. Inspect any new differences before proceeding.
3. On the approved integration branch, set the package and lockfile versions to `2.0.0` and update the changelog date and preview wording. Run `npm ci`, `npm run lint`, `npm test` and `git diff --check`. Check that only the `@version` line in `out/activityFeedFilter.user.js` differs from the reviewed beta. Rehearse the final update and record the release digest. Review and retest any additional differences before proceeding.
4. After the approved production merge, verify the push workflow, the `activityFeedFilter` ZIP and the [production download](development.md#download-a-branch-build). Check the ZIP digest against Actions and compare its single script with the reviewed build.
5. For the approved tag and release, use that same commit and the announcement above. For the approved Greasy Fork update, follow the [one-time sync setup](greasy-fork.md). If publishing manually instead, leave syncing off and submit the verified bundle to the [existing listing](https://greasyfork.org/en/scripts/475234-anilist-activity-feed-filter). Preserve the script name and namespace. Use only one delivery method.
6. Read back the public version and code. Check any host-added update URLs separately from the executable code. Rehearse a fresh install and an in-place update with a backed-up test configuration in disposable profiles. Verify a single installed entry, import, reload and JSON export. If something fails, pause further distribution and preserve the backup and last known working build.
