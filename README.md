# YouTube Recommendation Cleaner

Version 0.4.26.12.23.1 — a Chrome extension built with Manifest V3.

YouTube Recommendation Cleaner adds local controls for reducing low-performing recommendations and unwanted content across YouTube's Homepage, Subscriptions feed, search results, and watch page.

## Features

### Watch-next performance filtering

On YouTube watch pages, the extension can hide low-performing recommendations in the right-hand sidebar. Custom rules are optional; built-in defaults are:

- Video age: 1 hour to 14 days
- Absolute performance: fewer than 1,500 estimated views per day
- Relative performance: fewer than 15% of the median estimated views-per-day of peer recommendations

A sidebar recommendation is hidden only when it is within the configured age range and falls below both performance thresholds. The extension requires at least three eligible, parseable recommendations before it has enough peers for the median comparison.

Filtering is enabled by default and can be turned on or off from the extension popup.

### Livestream and VOD controls

- Choose whether livestreams and YouTube Stations are allowed in YouTube search results, the Homepage, and the Subscriptions feed: allow all, subscribed channels, explicitly whitelisted channels, or block all.
- Hide past livestream recordings (VODs) independently of the livestream policy.
- Right-click a channel name on YouTube to add it to the shared channel whitelist.
- Livestreams and their recordings are also excluded according to the Watch-next controls.

### Shorts filtering

Shorts filtering is optional and can be enabled in the popup. Its levels are cumulative:

1. Hide Shorts in video-page sidebars.
2. Also hide the Shorts search filter and Shorts sections in search results.
3. Also hide Shorts sections in the Subscriptions feed.
4. Also hide Shorts sections on the Homepage.

Channels in the shared whitelist can be allowed separately for Shorts and livestreams. The popup can also hide the Shorts navigation link.

### Other controls

- Hide the YouTube Playables navigation entry.
- Use light, dark, or system appearance in the popup.
- Enable developer mode for `[Recommendation Cleaner]` console logging.
- Save and restore custom filtering rules with `chrome.storage.local`.

## Installation

1. Download or clone this repository.
2. Open `chrome://extensions` in Chrome.
3. Enable **Developer mode**.
4. Select **Load unpacked**.
5. Choose the `YouTubeRecommendationCleaner` directory from this repository.
6. Open YouTube and use the extension popup to configure filtering.

After updating a local copy, return to `chrome://extensions` and use the extension's **Reload** control, then refresh open YouTube tabs.

## Configuration

Open the extension icon and use the tabs for Livestreams, Shorts, and Watch next. Open the gear icon for appearance, navigation, and developer settings.

Custom Watch-next rules can be adjusted for:

- Minimum and maximum video age
- Maximum estimated views per day
- Percentage of the peer median

Custom rules do not replace the independent livestream, VOD, or Shorts preferences.

## Limitations

- YouTube can change its DOM, metadata text, or card layout, so some cards may not be detected or evaluated.
- View counts and publication ages depend on text currently rendered by YouTube. Localized or abbreviated metadata may not parse.
- The plugin does not contact an external filtering service; it reads visible YouTube metadata and stores settings locally in Chrome.
- Estimated views-per-day and peer comparisons are heuristic, not a definitive measure of video quality or relevance.
- Shorts and livestream whitelisting require a recognizable channel link or channel ID.
- This extension is not published through the Chrome Web Store.

## Development

The extension source is in `YouTubeRecommendationCleaner/`. Content-script behavior is implemented in `content.js`, while `popup.html`, `popup.css`, and `popup.js` provide the settings interface.

Run the unit tests from the extension directory:

```bash
cd YouTubeRecommendationCleaner
npm install
npm test
```
