# Automatic Greasy Fork updates

The [test workflow](../.github/workflows/test.yml) can copy the tested `main` artifact to a dedicated `greasyfork` branch. Greasy Fork periodically checks the raw file. Its schedule controls when an update appears, so closely spaced releases may be combined. The workflow never creates tags or GitHub releases.

## One-time activation

Leave `GREASY_FORK_SYNC` unset and the listing untouched until publication is approved. The first production merge can run with syncing off.

1. Verify the approved stable `main` build and its artifact using the [release checklist](release-2.0.md). Confirm the version is newer than the [public listing](https://greasyfork.org/en/scripts/475234-anilist-activity-feed-filter), the backup warning is visible and the listing has no active sync source.
2. In GitHub **Settings → Secrets and variables → Actions → Variables**, set the repository variable `GREASY_FORK_SYNC` to `enabled`. Re-run **all jobs** for the approved `main` push at the current tip, or use the next approved production push. Only the sync job needs repository write access. Keep the `greasyfork` branch reserved for Actions.
3. Check that the generated branch contains just the script. Compare the raw file byte for byte with the approved script extracted from the ZIP. Wait for caches to refresh if needed. Use this exact code URL

   ```text
   https://raw.githubusercontent.com/SeyTi01/anilist-activity-feed-filter/greasyfork/activityFeedFilter.user.js
   ```

4. On the existing listing, open **Admin → Source Syncing**, enter the URL and choose **Automatic**. Leave additional information unsynced to preserve the migration notice. Choose **Update** for periodic checks or **Update and sync now** for immediate publication. Either option authorizes distribution. No webhook or Greasy Fork credentials in GitHub are needed.
5. Verify the public version and code after sync, allowing for host-added update URLs. A green GitHub run only confirms the source update. Check the listing's last sync status if the public version lags.

## Subsequent releases

Once enabled, treat each merge to `main` as a release decision. Bump the package and lockfile versions for changed code. The bundled `@version` must match the stable package version (`major.minor.patch`, starting at 2.0.0). Pull requests and `dev` never update this branch. Identical bundles are skipped. Changed bundles must be newer than the last mirrored version. Keep the listing in sync through this single source.

## Pause or recover

Switch the listing to **Manual** first to stop pending imports. Remove `GREASY_FORK_SYNC` and cancel any running sync job to stop future writes. Keep the branch history. To correct a published regression, restore the working code with a higher version, verify it, then resume syncing. Disabling the job alone leaves the last raw file available to Greasy Fork.
