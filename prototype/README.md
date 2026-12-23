# Try the Filters dialog

From the repository root, run `python -m http.server 8000 --bind 127.0.0.1` and open [the local prototype](http://127.0.0.1:8000/prototype/). Stop the server with Ctrl+C.

This demo uses six sample activities and the same rule evaluator as the feed. **Apply** updates the sample count and toolbar until you reload. The cards stay visible. The menu, loading prompt and backup are simulations. Nothing is saved or sent to AniList.

## Walkthrough

1. Open **Filters** beside **Recent Activity** on **Anime & manga Social**. **Default** also changes Home. Switch to **Custom** to keep Home unchanged.
2. Keep **Hide matching** and check **No comments**. Three of the six activities would remain.
3. Choose **Add group**, then **Images** and **No likes**. Two remain. Choose **Add group** again to see **OR** between rows. Try **Apply** with an empty row to focus its first unfinished condition. Remove that row to continue.
4. Check **Keywords**, enter `opening theme` and toggle **Match case**. Edit the phrase to `Opening theme`. Uncheck **Keywords** to collapse the editor and check it again to restore the phrase. Use **+ AND** for a required term or **Add phrase** for an alternative.
5. Choose **Apply & search**. Compare Home with Social, then try **Pause** and **Resume**. Reopen Social and switch between **Default** and **Custom**. **Cancel** or Escape discards the draft and returns focus.
6. In **Preferences**, enter `0` as the minimum. Correct it or use **Reset all**. Set every feed to **Disabled** and apply. Reopen with **Filters** or the sample **Userscript menu**.
7. In **Import & export**, choose **Review sample import**. Check the effect, preview the JSON, edit the imported rules, then apply or cancel.
8. Try **Reset filters** followed by **Only show matching** with an absent keyword. When the preview shows zero visible so far, the action changes to **Apply & search**. Compare that with **Empty feed** outside the dialog. Try **Continue loading** and **Cancel** in both themes and on a narrow screen.

## Screenshots

[Feed controls and loading prompt](screenshots/feed.png) · [Light desktop filters](screenshots/desktop-light.png) · [AND and OR examples](screenshots/alternatives.png) · [Dark desktop preferences](screenshots/desktop-dark.png) · [Light narrow import](screenshots/narrow-light.png) · [Dark narrow filters](screenshots/narrow-dark.png)
