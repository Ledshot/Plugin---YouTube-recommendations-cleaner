# YouTube Recommendation Cleaner

Version 0.1.261205.2 — an early test build for Chrome (Manifest V3).

## What it does

On YouTube watch pages, the extension checks recommendations in the right-hand sidebar. It hides a recommendation only when all of the following are true:

- Its age is between 1 hours and 14 days. (was initially 6hrs but too many vids were newer than that.)
- Its estimated view rate is below 1500 views per day.
- Its view rate is below 15% of the median view rate of the other eligible sidebar recommendations.

The extension does not contact an external service. It reads the view-count and publication-age text already displayed by YouTube.

## Install in Chrome

1. Extract `YouTubeRecommendationCleaner.zip` to a normal folder.
2. Open `chrome://extensions`.
3. Turn on **Developer mode**.
4. Select **Load unpacked**.
5. Choose the extracted `YouTubeRecommendationCleaner` folder.
6. Open a YouTube watch page and refresh it once.

To share with colleagues, send them the ZIP. They can extract it and follow the same steps. For wider distribution, publish it through the Chrome Web Store.

## Test and troubleshoot

- Open a YouTube watch page with several recommendations.
- Click the extension icon to turn filtering on or off.
- Open Chrome DevTools (F12), select Console, and look for messages beginning `[Recommendation Cleaner]`.
- If no videos are hidden, it may simply mean none meet the rules, or YouTube has changed its page markup.

## Current limitations

- This is an initial prototype. YouTube's DOM and displayed metadata can change.
- It relies on the age and view-count text rendered by YouTube. If YouTube abbreviates or localises that text in an unexpected way, a card may not be evaluated.
- Videos younger than 6 hours or older than 14 days are not evaluated.
- At least three eligible recommendations are required for a meaningful peer comparison.
- It does not attempt to identify AI-generated thumbnails.
- The thresholds are fixed in `content.js` for this first test build.

## Tuning

Edit the `CONFIG` object near the top of `content.js`:

- `minAgeHours`
- `maxAgeDays`
- `maxViewsPerDay`
- `relativeMedianFraction`

After editing, return to `chrome://extensions` and click the extension's reload icon, then refresh the YouTube tab.
