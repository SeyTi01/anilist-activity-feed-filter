# Try the Filters dialog

From the repository root, run `python -m http.server 8000 --bind 127.0.0.1` and open [the local prototype](http://127.0.0.1:8000/prototype/). Stop the server with Ctrl+C.

This demo uses six sample activities and the same rule evaluator as the feed. **Apply** updates the sample count and toolbar until you reload. The cards stay visible. The menu, loading prompt and backup are simulations. Nothing is saved or sent to AniList.

## Walkthrough

1. Open **Filters** beside **Recent Activity** on **Anime & manga Social**. **Default** also changes Home. Switch to **Custom** to keep Home unchanged.
2. Keep **Hide matching** and check **No comments**. Three of the six activities would remain.
3. Choose **Add AND group**, then **Images** and **No likes**. Two remain. The standalone checkboxes are independent. Use **Add OR group** for another combination.
4. Choose **Add phrase**, enter `opening theme` and toggle **Match case**. Edit the phrase to `Opening theme`. Use **+ AND** for a required term or **Add OR phrase** for an alternative.
5. Choose **Apply**. Compare Home with Social, then try **Pause** and **Resume**. Reopen Social and switch between **Default** and **Custom**. **Cancel** or Escape discards the draft and returns focus.
6. In **Preferences**, enter `0` as the minimum. Correct it or use **Reset all**. Set every feed to **Disabled** and apply. Reopen with **Filters** or the sample **Userscript menu**.
7. In **Import & export**, choose **Review sample import**. Check the effect, preview the JSON, edit the imported rules, then apply or cancel.
8. Try **Reset filters** followed by **Only show matching** with an absent keyword to see zero matches. Compare that with **Empty feed** outside the dialog. Change **Dark theme** and **Loading prompt**, and try a narrow viewport.

## Screenshots

[Feed controls and loading prompt](screenshots/feed.png) · [Light desktop filters](screenshots/desktop-light.png) · [Dark desktop preferences](screenshots/desktop-dark.png) · [Light narrow import](screenshots/narrow-light.png) · [Dark narrow filters](screenshots/narrow-dark.png)
