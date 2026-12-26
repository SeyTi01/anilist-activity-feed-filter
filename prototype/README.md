# Try the Filters dialog

From the repository root, run `python -m http.server 8000 --bind 127.0.0.1` and open [the local prototype](http://127.0.0.1:8000/prototype/). Stop the server with Ctrl+C.

This demo uses six sample activities and the same rule evaluator as the feed. **Apply** updates the sample count and toolbar until you reload. The cards stay visible. The menu, loading prompt and backup are simulations. Nothing is saved or sent to AniList.

## Walkthrough

1. Open **Filters** beside **Recent Activity** on **Anime & manga Social**. Choose **Edit defaults** to see the rules shared with Home. Return to **Feed** and choose **Custom** to edit Social independently.
2. With **Hide matching** selected, check **No comments**. Three of the six activities would remain. Expand **Matches by rule** and **Why this matched**.
3. Choose **Add group**, then **Images** and **No likes**. Two remain. Check **Images** as a standalone rule to see the overlap warning. Uncheck it to continue.
4. Check **Keywords** and follow **Go to field** from Preferences. Enter `opening theme` and toggle **Match case**. Uncheck **Keywords** and try **Clear saved phrases**, then **Undo**.
5. Try **Copy defaults**, then **Undo** to get your Social rules back. Apply the draft and try **Pause**. In **Preferences**, choose **Custom** for **Signed-out home**, then **Edit**. Leave the Social rules and minimum alone and apply. Social stays paused. Switch feeds to check your changes.
6. In **Preferences**, enter `0` as the minimum. Correct it or try **Reset all** and **Undo**. **Discard changes** or Escape leaves the last applied settings intact.
7. In **Import & export**, choose **Review sample import**. Choose **Edit defaults** and select **Back to review**. Check the sample JSON, then **Apply to all feeds** or **Start over**.
8. Try the **Searching** prompt and use **Stop search** inside the editor. Select **Search limit reached** and try **Continue loading** or **Dismiss**. Compare the light and dark themes at narrow widths.

## Earlier prototype screenshots

These images show the original design. Use the interactive demo above for the current labels and layout.

[Feed controls and loading prompt](screenshots/feed.png) · [Light desktop filters](screenshots/desktop-light.png) · [AND and OR examples](screenshots/alternatives.png) · [Dark desktop preferences](screenshots/desktop-dark.png) · [Light narrow import](screenshots/narrow-light.png) · [Dark narrow filters](screenshots/narrow-dark.png)
