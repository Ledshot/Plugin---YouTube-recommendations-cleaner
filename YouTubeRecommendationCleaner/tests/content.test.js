import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let api;

async function loadContentScript() {
  globalThis.__YT_RECOMMENDATION_CLEANER_TEST__ = true;
  globalThis.chrome = {
    storage: {
      local: {
        get: vi.fn((defaults, callback) => callback({ ...defaults })),
        set: vi.fn()
      },
      onChanged: {
        addListener: vi.fn()
      }
    }
  };

  await import("../content.js");
  api = globalThis.__YT_RECOMMENDATION_CLEANER_TEST_API__;
}

function makeCard({ views = "100 views", age = "2 days ago", badge = "" } = {}) {
  const card = document.createElement("yt-lockup-view-model");
  const metadata = document.createElement("div");
  metadata.className = "ytContentMetadataViewModelMetadataRow";
  metadata.innerText = `${views}\n${age}`;
  card.innerText = `${views}\n${age}\n${badge}`;

  if (badge) {
    const badgeElement = document.createElement("badge-shape");
    badgeElement.innerText = badge;
    card.append(badgeElement);
  }

  card.append(metadata);
  return card;
}

beforeEach(async () => {
  vi.useFakeTimers();
  document.getElementById("yt-recommendation-cleaner-channel-menu")?.remove();
  document.body.innerHTML = "";
  delete globalThis.__YT_RECOMMENDATION_CLEANER_TEST_API__;
  await vi.resetModules();
  await loadContentScript();
});

afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  document.body.innerHTML = "";
  delete globalThis.__YT_RECOMMENDATION_CLEANER_TEST__;
  delete globalThis.__YT_RECOMMENDATION_CLEANER_TEST_API__;
  delete globalThis.chrome;
});

describe("parseCount", () => {
  it.each([
    ["1,234 views", 1234],
    ["729k views", 729000],
    ["1.5M views", 1500000],
    ["2 billion views", 2000000000],
    ["42 views", 42]
  ])("parses %s", (input, expected) => {
    expect(api.parseCount(input)).toBe(expected);
  });

  it.each([null, "", "No views yet", "1.2k subscribers"])(
    "returns null for invalid input: %s",
    input => expect(api.parseCount(input)).toBeNull()
  );
});

describe("parseAgeHours", () => {
  it.each([
    ["30 minutes ago", 0.5],
    ["2 hours ago", 2],
    ["1 day ago", 24],
    ["2 weeks ago", 336],
    ["1 month ago", 720],
    ["1 year ago", 8760],
    ["1,5 hours ago", 1.5]
  ])("converts %s to hours", (input, expected) => {
    expect(api.parseAgeHours(input)).toBeCloseTo(expected);
  });

  it.each([null, "", "yesterday", "2 days"])(
    "returns null for invalid input: %s",
    input => expect(api.parseAgeHours(input)).toBeNull()
  );
});

describe("card classification", () => {
  it("reads badge text and aria labels", () => {
    const card = document.createElement("div");
    const badge = document.createElement("badge-shape");
    badge.setAttribute("aria-label", "LIVE");
    card.append(badge);

    expect(api.getBadgeText(card)).toContain("live");
  });

  it("identifies current livestreams and Stations", () => {
    expect(api.isLiveStream(makeCard({ badge: "LIVE" }))).toBe(true);
    expect(api.isLiveStream(makeCard({ badge: "STATION" }))).toBe(true);

    const stationCard = document.createElement("yt-lockup-view-model");
    const stationBadge = document.createElement("badge-shape");
    const stationLabel = document.createElement("div");
    stationLabel.className = "ytBadgeShapeText";
    stationLabel.textContent = "STATION";
    stationBadge.append(stationLabel);
    stationCard.append(stationBadge);
    expect(api.isLiveStream(stationCard)).toBe(true);

    expect(api.isLiveStream(makeCard({ badge: "2:15" }))).toBe(false);
  });

  it("identifies past livestream recordings", () => {
    expect(api.isVod(makeCard({ badge: "Streamed 3 days ago" }))).toBe(true);
    expect(api.isVod(makeCard())).toBe(false);
  });
});

describe("getCardMetadata", () => {
  it("extracts views, age and estimated views per day", () => {
    const result = api.getCardMetadata(makeCard({
      views: "1,200 views",
      age: "2 days ago"
    }));

    expect(result).toEqual({
      views: 1200,
      ageHours: 48,
      viewsPerDay: 600
    });
  });

  it("returns null when metadata is missing or unusable", () => {
    expect(api.getCardMetadata(makeCard({ views: "unknown", age: "2 days ago" }))).toBeNull();
    expect(api.getCardMetadata(makeCard({ views: "100 views", age: "0 hours ago" }))).toBeNull();
  });
});

describe("DOM and calculation helpers", () => {
  it("gets recommendation cards from the watch sidebar", () => {
    const sidebar = document.createElement("ytd-item-section-renderer");
    sidebar.className = "ytd-watch-next-secondary-results-renderer";
    const card = document.createElement("yt-lockup-view-model");
    sidebar.append(card);
    document.body.append(sidebar);

    expect(api.getCards()).toEqual([card]);
  });

  it("returns null for an empty median and calculates odd and even medians", () => {
    expect(api.median([])).toBeNull();
    expect(api.median([9, 1, 5])).toBe(5);
    expect(api.median([10, 2, 6, 4])).toBe(5);
  });
});

describe("settings", () => {
  it("uses built-in defaults when custom rules are disabled", () => {
    api.applySettings({
      useCustomRules: false,
      minAgeHours: 8,
      maxAgeDays: 2,
      maxViewsPerDay: 20,
      relativeMedianFraction: 0.4,
      filterVods: false
    });

    expect(api.CONFIG).toMatchObject({
      minAgeHours: 1,
      maxAgeDays: 14,
      maxViewsPerDay: 1500,
      relativeMedianFraction: 0.15,
      filterVods: false
    });
  });

  it("keeps the VOD preference independent when custom rules are disabled", () => {
    api.applySettings({
      useCustomRules: false,
      minAgeHours: 8,
      maxAgeDays: 2,
      maxViewsPerDay: 20,
      relativeMedianFraction: 0.4,
      filterVods: true
    });

    expect(api.CONFIG.filterVods).toBe(true);
  });

  it("applies and bounds custom rule values", () => {
    api.applySettings({
      useCustomRules: true,
      minAgeHours: 12,
      maxAgeDays: 0,
      maxViewsPerDay: -5,
      relativeMedianFraction: 0.9,
      filterVods: false
    });

    expect(api.CONFIG).toMatchObject({
      minAgeHours: 12,
      maxAgeDays: 0.5,
      maxViewsPerDay: 0,
      relativeMedianFraction: 0.5,
      filterVods: false
    });
  });
});

describe("livestream policy and whitelist", () => {
  function addChannelCard(channelPath = "/channel/UCabc123", name = "Example Channel") {
    const card = makeCard({ badge: "LIVE" });
    const link = document.createElement("a");
    link.href = channelPath;
    link.textContent = name;
    card.append(link);
    return card;
  }

  it("normalises whitelist entries by channel ID and retains the saved display name", () => {
    expect(api.normaliseWhitelist([
      { channelId: "UC1", channelName: "Original name" },
      { channelId: "UC1", channelName: "Changed name" },
      { channelId: "", channelName: "Invalid" }
    ])).toEqual([{ channelId: "UC1", channelName: "Original name", shorts: true, livestreams: true }]);
  });

  it("extracts channel ID and display name from a channel link", () => {
    const card = addChannelCard();
    expect(api.getCardChannel(card)).toEqual({
      channelId: "UCabc123",
      channelName: "Example Channel"
    });
  });

  it("adds a channel once and persists both ID and name", () => {
    const channel = { channelId: "UCabc123", channelName: "Example Channel" };
    expect(api.addWhitelistedChannel(channel)).toBe(true);
    expect(api.addWhitelistedChannel(channel)).toBe(false);
    expect(api.CONFIG.channelWhitelist).toEqual([{ ...channel, shorts: true, livestreams: true }]);
    expect(chrome.storage.local.set).toHaveBeenCalledWith({ channelWhitelist: [{ ...channel, shorts: true, livestreams: true }], livestreamWhitelist: [{ ...channel, shorts: true, livestreams: true }] });
  });


  it("offers a remove action when right-clicking an already-whitelisted channel", () => {
    api.CONFIG.channelWhitelist = [
      { channelId: "UCabc123", channelName: "Example Channel", shorts: true, livestreams: true }
    ];
    const card = addChannelCard();
    document.body.append(card);
    const channelLink = card.querySelector("a[href]");
    const event = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: 30,
      clientY: 30
    });

    channelLink.dispatchEvent(event);

    const menu = document.getElementById("yt-recommendation-cleaner-channel-menu");
    expect(menu.querySelector('[data-action="add"]').hidden).toBe(true);
    expect(menu.querySelector('[data-action="remove"]').hidden).toBe(false);
    menu.querySelector('[data-action="remove"]').click();
    expect(api.CONFIG.channelWhitelist).toEqual([]);
  });

  it("removes a channel from both feed whitelists and persists the change", () => {
    api.CONFIG.channelWhitelist = [
      { channelId: "UCremove", channelName: "Remove me", shorts: true, livestreams: true },
      { channelId: "UCkeep", channelName: "Keep me", shorts: true, livestreams: false }
    ];
    expect(api.removeWhitelistedChannel("UCremove")).toBe(true);
    expect(api.CONFIG.channelWhitelist).toEqual([
      { channelId: "UCkeep", channelName: "Keep me", shorts: true, livestreams: false }
    ]);
    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      channelWhitelist: [{ channelId: "UCkeep", channelName: "Keep me", shorts: true, livestreams: false }],
      livestreamWhitelist: [{ channelId: "UCkeep", channelName: "Keep me", shorts: true, livestreams: false }]
    });
    expect(api.removeWhitelistedChannel("UCmissing")).toBe(false);
  });

  it("persists an empty legacy whitelist when the final channel is removed", () => {
    api.CONFIG.channelWhitelist = [
      { channelId: "UClast", channelName: "Last channel", shorts: true, livestreams: true }
    ];

    expect(api.removeWhitelistedChannel("UClast")).toBe(true);
    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      channelWhitelist: [],
      livestreamWhitelist: []
    });
  });

  it("enables a channel for both feeds when added from either feed", () => {
    const channel = { channelId: "UCshorts", channelName: "Shorts Channel" };
    expect(api.addWhitelistedChannel(channel)).toBe(true);
    expect(api.CONFIG.channelWhitelist).toEqual([{ ...channel, shorts: true, livestreams: true }]);
    api.CONFIG.shortsPolicy = 3;
    expect(api.isShortsChannelAllowed(addChannelCard("/channel/UCshorts"))).toBe(true);
  });

  it("retains independently disabled feed permissions when normalising entries", () => {
    expect(api.normaliseWhitelist([
      { channelId: "UC1", channelName: "Channel", shorts: false, livestreams: true }
    ])).toEqual([
      { channelId: "UC1", channelName: "Channel", shorts: false, livestreams: true }
    ]);
  });

  it("applies the saved Shorts channel policy", () => {
    api.applySettings({ shortsPolicy: 3 });
    expect(api.CONFIG.shortsPolicy).toBe(3);
  });

  it("migrates legacy livestream whitelist entries as enabled for both feeds", () => {
    api.applySettings({
      livestreamWhitelist: [{ channelId: "UClegacy", channelName: "Legacy Channel" }]
    });
    expect(api.CONFIG.channelWhitelist).toEqual([
      { channelId: "UClegacy", channelName: "Legacy Channel", shorts: true, livestreams: true }
    ]);
  });

  it.each([
    [1, [], false],
    [2, [], false],
    [3, [{ channelId: "UCabc123", channelName: "Saved name", shorts: true, livestreams: true }], true],
    [4, [], true]
  ])("applies livestream policy level %s", (policy, whitelist, expectedAllowed) => {
    const card = addChannelCard();
    api.CONFIG.livestreamPolicy = policy;
    api.CONFIG.channelWhitelist = api.normaliseWhitelist(whitelist);
    expect(api.isLivestreamAllowed(card)).toBe(expectedAllowed);
  });

  it("allows subscribed channels at policy level two", () => {
    const card = addChannelCard();
    const guide = document.createElement("ytd-guide-entry-renderer");
    const link = document.createElement("a");
    link.href = "/channel/UCabc123";
    guide.append(link);
    document.body.append(guide);
    api.CONFIG.livestreamPolicy = 2;
    expect(api.isLivestreamAllowed(card)).toBe(true);
  });

  it("matches a subscribed handle when the recommendation exposes a canonical channel ID", () => {
    const card = addChannelCard("/@ExampleChannel", "Example Channel");
    const channelLink = card.querySelector("a[href]");
    channelLink.setAttribute("data-channel-external-id", "UCabc123");

    const guide = document.createElement("ytd-guide-renderer");
    const subscriptionEntry = document.createElement("ytd-guide-collapsible-section-entry-renderer");
    const link = document.createElement("a");
    link.href = "/@examplechannel";
    subscriptionEntry.append(link);
    guide.append(subscriptionEntry);
    document.body.append(guide);

    api.CONFIG.livestreamPolicy = 2;
    expect(api.isLivestreamAllowed(card)).toBe(true);
  });

  it("recognises channel IDs stored on a subscription renderer ancestor", () => {
    const card = addChannelCard("/channel/UCabc123");
    const guide = document.createElement("ytd-guide-renderer");
    const entry = document.createElement("ytd-guide-entry-renderer");
    entry.setAttribute("data-channel-external-id", "UCabc123");
    const link = document.createElement("a");
    link.href = "/@examplechannel";
    entry.append(link);
    guide.append(entry);
    document.body.append(guide);

    expect(api.getSubscribedChannelIds().has("id:UCabc123")).toBe(true);
    api.CONFIG.livestreamPolicy = 2;
    expect(api.isLivestreamAllowed(card)).toBe(true);
  });

  it("does not treat unrelated guide links as subscriptions", () => {
    const guide = document.createElement("ytd-guide-renderer");
    const link = document.createElement("a");
    link.href = "/feed/subscriptions";
    guide.append(link);
    document.body.append(guide);

    expect(api.getSubscribedChannelIds().size).toBe(0);
    api.CONFIG.livestreamPolicy = 2;
    expect(api.isLivestreamAllowed(addChannelCard())).toBe(false);
  });
});

describe("Playables navigation filtering", () => {
  function addPlayablesNavigationEntry({ href = "/playables", label = "Playables" } = {}) {
    const entry = document.createElement("ytd-guide-entry-renderer");
    const link = document.createElement("a");
    link.id = "endpoint";
    link.setAttribute("href", href);
    const title = document.createElement("yt-formatted-string");
    title.textContent = label;
    link.append(title);
    entry.append(link);
    document.body.append(entry);
    return entry;
  }

  it("detects the Playables navigation entry by URL or label", () => {
    const byUrl = addPlayablesNavigationEntry();
    const byLabel = addPlayablesNavigationEntry({ href: "/custom", label: "Playables" });
    addPlayablesNavigationEntry({ href: "/gaming", label: "Gaming" });

    expect(api.getPlayablesNavigationLinks()).toEqual([byUrl, byLabel]);
  });

  it("hides Playables by default independently of Shorts filtering", () => {
    const entry = addPlayablesNavigationEntry();
    api.applySettings({ hidePlayablesNavigation: true, useCustomRules: false });
    api.CONFIG.enabledShortsFiltering = false;
    api.CONFIG.hideShortsNavigation = false;

    api.applyShortsFiltering();

    expect(entry.classList.contains(api.HIDDEN_CLASS)).toBe(true);
  });

  it("restores Playables navigation when the setting is disabled", () => {
    const entry = addPlayablesNavigationEntry();
    api.applySettings({ hidePlayablesNavigation: false, useCustomRules: false });

    api.applyShortsFiltering();

    expect(entry.classList.contains(api.HIDDEN_CLASS)).toBe(false);
  });
});

describe("Shorts filtering", () => {
  function addShortsSidebarCard(channelId = "UCshorts") {
    let sidebar = document.querySelector("ytd-item-section-renderer.ytd-watch-next-secondary-results-renderer");
    if (!sidebar) {
      sidebar = document.createElement("ytd-item-section-renderer");
      sidebar.className = "ytd-watch-next-secondary-results-renderer";
      document.body.append(sidebar);
    }
    const card = document.createElement("yt-lockup-view-model");
    const shortsLink = document.createElement("a");
    shortsLink.href = "/shorts/example";
    const channelLink = document.createElement("a");
    channelLink.href = `/channel/${channelId}`;
    channelLink.textContent = "Example channel";
    card.append(shortsLink, channelLink);
    sidebar.append(card);
    return card;
  }

  function addShortsShelf(channelId = "UCshorts") {
    const shelf = document.createElement("ytd-rich-section-renderer");
    const title = document.createElement("h2");
    title.id = "title";
    title.textContent = "Shorts";
    const card = document.createElement("yt-lockup-view-model");
    const shortsLink = document.createElement("a");
    shortsLink.href = "/shorts/example";
    const channelLink = document.createElement("a");
    channelLink.href = `/channel/${channelId}`;
    channelLink.textContent = "Example channel";
    card.append(shortsLink, channelLink);
    shelf.append(title, card);
    document.body.append(shelf);
    return { shelf, card };
  }

  function addSubscription(channelId) {
    const entry = document.createElement("ytd-guide-entry-renderer");
    const link = document.createElement("a");
    link.href = `/channel/${channelId}`;
    link.textContent = "Subscribed channel";
    entry.append(link);
    document.body.append(entry);
  }

  it("identifies Shorts URLs and shelves", () => {
    const { shelf } = addShortsShelf();
    expect(api.isShortsUrl("/shorts/example")).toBe(true);
    expect(api.isShortsUrl("/watch?v=example")).toBe(false);
    expect(api.isShortsShelf(shelf)).toBe(true);
  });

  it("filters reel shelves inside the watch sidebar without hiding the sidebar", () => {
    const sidebar = document.createElement("ytd-item-section-renderer");
    sidebar.className = "ytd-watch-next-secondary-results-renderer";
    const container = document.createElement("ytd-item-section-renderer");
    const shelf = document.createElement("ytd-reel-shelf-renderer");
    const title = document.createElement("h2");
    title.id = "title";
    title.textContent = "Shorts";
    const card = document.createElement("ytm-shorts-lockup-view-model-v2");
    const shortsLink = document.createElement("a");
    shortsLink.href = "/shorts/example";
    const channelLink = document.createElement("a");
    channelLink.href = "/channel/UCblocked";
    card.append(shortsLink, channelLink);
    shelf.append(title, card);
    container.append(shelf);
    sidebar.append(container);
    document.body.append(sidebar);

    api.CONFIG.enabledShortsFiltering = true;
    api.CONFIG.shortsPolicy = 1;
    api.applyShortsFiltering();

    expect(container.classList.contains(api.HIDDEN_CLASS)).toBe(true);
    expect(sidebar.classList.contains(api.HIDDEN_CLASS)).toBe(false);
  });

  it("detects the current YouTube grid Shorts shelf host", () => {
    const shelf = document.createElement("ytd-item-section-renderer");
    shelf.className = "ytGridShelfViewModelHost ytd-item-section-renderer grid-shelf-with-top-margin ytGridShelfViewModelHostHasBottomButton";
    const link = document.createElement("a");
    link.href = "/shorts/example";
    shelf.append(link);
    document.body.append(shelf);
    expect(api.getShortsShelves()).toContain(shelf);
  });

  it("detects the Shorts search chip through its ytChipShapeText label", () => {
    window.history.pushState({}, "", "/results?search_query=test");
    const chip = document.createElement("yt-chip-cloud-chip-renderer");
    const label = document.createElement("div");
    label.className = "ytChipShapeText";
    label.textContent = "Shorts";
    chip.append(label);
    const chips = document.createElement("div");
    chips.id = "chips";
    chips.append(chip);
    document.body.append(chips);
    expect(api.getShortsSearchFilter()).toEqual([chip]);
  });

  it("allows Shorts from every channel with Allow all", () => {
    const card = addShortsSidebarCard();
    api.CONFIG.enabledShortsFiltering = true;
    api.CONFIG.shortsPolicy = 4;
    api.applyShortsFiltering();
    expect(card.classList.contains(api.HIDDEN_CLASS)).toBe(false);
  });

  it("allows only subscribed channels with Subscribed", () => {
    const subscribedCard = addShortsSidebarCard("UCsubscribed");
    const otherCard = addShortsSidebarCard("UCother");
    addSubscription("UCsubscribed");
    api.CONFIG.enabledShortsFiltering = true;
    api.CONFIG.shortsPolicy = 2;
    api.applyShortsFiltering();
    expect(subscribedCard.classList.contains(api.HIDDEN_CLASS)).toBe(false);
    expect(otherCard.classList.contains(api.HIDDEN_CLASS)).toBe(true);
  });

  it("allows Shorts on a subscribed channel's Shorts tab using the current channel handle", () => {
    window.history.pushState({}, "", "/@subscribedchannel/shorts");
    const grid = document.createElement("ytd-rich-grid-renderer");
    grid.setAttribute("is-shorts-grid", "");
    const card = document.createElement("ytd-rich-item-renderer");
    const shortsLink = document.createElement("a");
    shortsLink.href = "/shorts/channel-short-1";
    card.append(shortsLink);
    grid.append(card);
    document.body.append(grid);
    const guide = document.createElement("ytd-guide-renderer");
    const entry = document.createElement("a");
    entry.href = "/@SubscribedChannel";
    guide.append(entry);
    document.body.append(guide);

    api.CONFIG.enabledShortsFiltering = true;
    api.CONFIG.shortsPolicy = 2;
    api.applyShortsFiltering();

    expect(api.getShortsChannelPageCards()).toContain(card);
    expect(card.classList.contains(api.HIDDEN_CLASS)).toBe(false);
  });

  it("allows Shorts on the current channel when YouTube exposes its subscribed notification button", () => {
    window.history.pushState({}, "", "/@midwinterminis/shorts");
    const grid = document.createElement("ytd-rich-grid-renderer");
    grid.setAttribute("is-shorts-grid", "");
    const card = document.createElement("ytd-rich-item-renderer");
    const shortsLink = document.createElement("a");
    shortsLink.href = "/shorts/channel-short-1";
    card.append(shortsLink);
    grid.append(card);
    document.body.append(grid);

    const subscribeButton = document.createElement("button");
    subscribeButton.textContent = "Subscribed";
    subscribeButton.setAttribute("aria-label", "Current setting is personalised notifications. Tap to change your notification setting for Midwinter Minis");
    document.body.append(subscribeButton);

    api.CONFIG.enabledShortsFiltering = true;
    api.CONFIG.shortsPolicy = 2;
    api.applyShortsFiltering();

    expect(api.getSubscribedChannelIds().has("handle:midwinterminis")).toBe(true);
    expect(card.classList.contains(api.HIDDEN_CLASS)).toBe(false);
  });

  it("does not mistake unrelated buttons for a subscribed channel", () => {
    window.history.pushState({}, "", "/@midwinterminis/shorts");
    const subscribeButton = document.createElement("button");
    subscribeButton.textContent = "Subscribed";
    subscribeButton.setAttribute("aria-label", "Subscribed");
    document.body.append(subscribeButton);

    // Assert through the exposed subscription API rather than reaching into
    // the private current-channel detection helper.
    expect(api.getSubscribedChannelIds().has("handle:midwinterminis")).toBe(false);
  });

  it("matches a channel page handle to a canonical subscribed channel ID", () => {
    window.history.pushState({}, "", "/@subscribedchannel/shorts");
    const grid = document.createElement("ytd-rich-grid-renderer");
    grid.setAttribute("is-shorts-grid", "");
    const card = document.createElement("ytd-rich-item-renderer");
    const shortsLink = document.createElement("a");
    shortsLink.href = "/shorts/channel-short-id";
    card.append(shortsLink);
    grid.append(card);
    document.body.append(grid);
    const header = document.createElement("ytd-c4-tabbed-header-renderer");
    header.setAttribute("channel-id", "UCsubscribed");
    document.body.append(header);
    const guide = document.createElement("ytd-guide-renderer");
    const entry = document.createElement("a");
    entry.href = "/channel/UCsubscribed";
    guide.append(entry);
    document.body.append(guide);

    api.CONFIG.enabledShortsFiltering = true;
    api.CONFIG.shortsPolicy = 2;
    api.applyShortsFiltering();

    expect(card.classList.contains(api.HIDDEN_CLASS)).toBe(false);
  });

  it("blocks Shorts on an unsubscribed channel's Shorts tab", () => {
    window.history.pushState({}, "", "/@unsubscribedchannel/shorts");
    const grid = document.createElement("ytd-rich-grid-renderer");
    grid.setAttribute("is-shorts-grid", "");
    const card = document.createElement("ytd-rich-item-renderer");
    const shortsLink = document.createElement("a");
    shortsLink.href = "/shorts/channel-short-2";
    card.append(shortsLink);
    grid.append(card);
    document.body.append(grid);
    const guide = document.createElement("ytd-guide-renderer");
    const entry = document.createElement("a");
    entry.href = "/@anotherchannel";
    guide.append(entry);
    document.body.append(guide);

    api.CONFIG.enabledShortsFiltering = true;
    api.CONFIG.shortsPolicy = 2;
    api.applyShortsFiltering();

    expect(card.classList.contains(api.HIDDEN_CLASS)).toBe(true);
  });

  it("matches subscribed handles in Shorts cards against channel IDs in the guide", () => {
    const card = addShortsSidebarCard("UCsubscribed");
    const channelLink = card.querySelector('a[href^="/channel/"]');
    channelLink.href = "/@subscribedchannel";
    channelLink.setAttribute("data-channel-external-id", "UCsubscribed");
    const guide = document.createElement("ytd-mini-guide-renderer");
    const link = document.createElement("a");
    link.href = "/@SubscribedChannel";
    guide.append(link);
    document.body.append(guide);

    api.CONFIG.enabledShortsFiltering = true;
    api.CONFIG.shortsPolicy = 2;
    api.applyShortsFiltering();

    expect(card.classList.contains(api.HIDDEN_CLASS)).toBe(false);
  });

  it("allows only whitelisted channels with Whitelist", () => {
    const allowedCard = addShortsSidebarCard("UCallowed");
    const blockedCard = addShortsSidebarCard("UCblocked");
    api.CONFIG.enabledShortsFiltering = true;
    api.CONFIG.shortsPolicy = 3;
    api.CONFIG.channelWhitelist = [
      { channelId: "UCallowed", channelName: "Allowed", shorts: true, livestreams: false }
    ];
    api.applyShortsFiltering();
    expect(allowedCard.classList.contains(api.HIDDEN_CLASS)).toBe(false);
    expect(blockedCard.classList.contains(api.HIDDEN_CLASS)).toBe(true);
  });

  it("hides all Shorts with Block all", () => {
    const card = addShortsSidebarCard();
    api.CONFIG.enabledShortsFiltering = true;
    api.CONFIG.shortsPolicy = 1;
    api.applyShortsFiltering();
    expect(card.classList.contains(api.HIDDEN_CLASS)).toBe(true);
  });

  it("filters individual Shorts cards within shelves", () => {
    const { shelf, card: blockedCard } = addShortsShelf("UCblocked");
    const allowedCard = document.createElement("yt-lockup-view-model");
    const shortsLink = document.createElement("a");
    shortsLink.href = "/shorts/allowed";
    const channelLink = document.createElement("a");
    channelLink.href = "/channel/UCallowed";
    allowedCard.append(shortsLink, channelLink);
    shelf.append(allowedCard);
    api.CONFIG.enabledShortsFiltering = true;
    api.CONFIG.shortsPolicy = 3;
    api.CONFIG.channelWhitelist = [
      { channelId: "UCallowed", channelName: "Allowed", shorts: true, livestreams: false }
    ];
    api.applyShortsFiltering();
    expect(blockedCard.classList.contains(api.HIDDEN_CLASS)).toBe(true);
    expect(allowedCard.classList.contains(api.HIDDEN_CLASS)).toBe(false);
    expect(shelf.classList.contains(api.HIDDEN_CLASS)).toBe(false);
  });

  it("restores Shorts when filtering is disabled", () => {
    const card = addShortsSidebarCard();
    api.CONFIG.enabledShortsFiltering = true;
    api.CONFIG.shortsPolicy = 1;
    api.applyShortsFiltering();
    api.CONFIG.enabledShortsFiltering = false;
    api.applyShortsFiltering();
    expect(card.classList.contains(api.HIDDEN_CLASS)).toBe(false);
  });

  it("detects the Shorts entry in the main guide menu by its visible label", () => {
    const items = document.createElement("div");
    items.id = "items";
    const entry = document.createElement("ytd-guide-entry-renderer");
    const endpoint = document.createElement("div");
    endpoint.id = "endpoint";
    const paperItem = document.createElement("tp-yt-paper-item");
    const label = document.createElement("yt-formatted-string");
    label.textContent = "Shorts";
    paperItem.append(label);
    endpoint.append(paperItem);
    entry.append(endpoint);
    items.append(entry);
    document.body.append(items);
    expect(api.getShortsNavigationLinks()).toEqual([entry]);
  });

  it("hides the Shorts navigation independently of filtering", () => {
    const entry = document.createElement("ytd-guide-entry-renderer");
    const link = document.createElement("a");
    link.href = "/shorts";
    entry.append(link);
    document.body.append(entry);
    api.CONFIG.enabledShortsFiltering = false;
    api.CONFIG.hideShortsNavigation = true;
    api.applyShortsFiltering();
    expect(entry.classList.contains(api.HIDDEN_CLASS)).toBe(true);
  });

  it("restores hidden Shorts when policy changes to Allow all", () => {
    const card = addShortsSidebarCard();
    api.CONFIG.enabledShortsFiltering = true;
    api.CONFIG.shortsPolicy = 1;
    api.applyShortsFiltering();
    api.CONFIG.shortsPolicy = 4;
    api.applyShortsFiltering();
    expect(card.classList.contains(api.HIDDEN_CLASS)).toBe(false);
  });
});


describe("blocked recommendation statistics", () => {
  function addBlockedCard(href, badge = "") {
    const card = makeCard({ badge });
    const link = document.createElement("a");
    link.href = href;
    link.textContent = "Recommendation";
    card.append(link);
    card.classList.add(api.HIDDEN_CLASS);
    document.body.append(card);
    return card;
  }

  it("counts each blocked video only once across repeated evaluations", () => {
    chrome.storage.local.set.mockClear();
    addBlockedCard("/watch?v=video-1");

    expect(api.countBlockedRecommendations()).toEqual({
      videos: 1, shorts: 0, livestreams: 0
    });
    expect(api.countBlockedRecommendations()).toEqual({
      videos: 0, shorts: 0, livestreams: 0
    });
    expect(chrome.storage.local.set).toHaveBeenCalledTimes(1);
    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      blockedRecommendationCounts: { videos: 1, shorts: 0, livestreams: 0 }
    });
  });

  it("does not throw when the extension context is invalidated during stats persistence", () => {
    chrome.storage.local.set.mockImplementationOnce(() => {
      throw new Error("Extension context invalidated.");
    });

    const card = makeCard();
    expect(() => api.recordBlockedRecommendation(card, "videos")).not.toThrow();
  });

  it("classifies blocked Shorts and livestreams separately", () => {
    chrome.storage.local.set.mockClear();
    addBlockedCard("/shorts/short-1");
    addBlockedCard("/watch?v=live-1", "LIVE");

    expect(api.countBlockedRecommendations()).toEqual({
      videos: 0, shorts: 1, livestreams: 1
    });
  });

  it("counts livestreams at the point feed filtering blocks them", () => {
    chrome.storage.local.set.mockClear();
    const card = makeCard({ badge: "LIVE" });
    const link = document.createElement("a");
    link.href = "/watch?v=live-feed-1";
    card.append(link);

    api.filterFeedCards([card]);

    expect(card.classList.contains(api.HIDDEN_CLASS)).toBe(true);
    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      blockedRecommendationCounts: { videos: 0, shorts: 0, livestreams: 1 }
    });
  });

  it("counts a blocked livestream even when its renderer has no video link or ID", () => {
    chrome.storage.local.set.mockClear();
    const card = makeCard({ badge: "LIVE" });

    api.filterFeedCards([card]);

    expect(card.classList.contains(api.HIDDEN_CLASS)).toBe(true);
    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      blockedRecommendationCounts: { videos: 0, shorts: 0, livestreams: 1 }
    });
  });

  it("counts a blocked VOD as a video without requiring a video ID", () => {
    chrome.storage.local.set.mockClear();
    const card = makeCard({ badge: "Streamed 3 days ago" });

    api.filterFeedCards([card]);

    expect(card.classList.contains(api.HIDDEN_CLASS)).toBe(true);
    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      blockedRecommendationCounts: { videos: 1, shorts: 0, livestreams: 0 }
    });
  });

  it("counts a blocked Shorts card without an extractable video ID", () => {
    chrome.storage.local.set.mockClear();
    const card = document.createElement("ytd-reel-item-renderer");

    expect(api.recordBlockedRecommendation(card, "shorts")).toBe(true);
    expect(api.recordBlockedRecommendation(card, "shorts")).toBe(false);
    expect(chrome.storage.local.set).toHaveBeenCalledTimes(1);
    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      blockedRecommendationCounts: { videos: 0, shorts: 1, livestreams: 0 }
    });
  });

  it("filters and counts Shorts rendered as reel items in search results", () => {
    chrome.storage.local.set.mockClear();
    window.history.pushState({}, "", "/results?search_query=example");
    const card = document.createElement("ytd-reel-item-renderer");
    const shortsLink = document.createElement("a");
    shortsLink.href = "/shorts/search-short-1";
    const channelLink = document.createElement("a");
    channelLink.href = "/channel/UCblocked";
    channelLink.textContent = "Blocked channel";
    card.append(shortsLink, channelLink);
    document.body.append(card);

    api.CONFIG.enabledShortsFiltering = true;
    api.CONFIG.shortsPolicy = 1;
    api.applyShortsFiltering();

    expect(card.classList.contains(api.HIDDEN_CLASS)).toBe(true);
    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      blockedRecommendationCounts: { videos: 0, shorts: 1, livestreams: 0 }
    });
  });

  it("filters and counts reel-item Shorts inside the homepage Shorts shelf", () => {
    chrome.storage.local.set.mockClear();
    window.history.pushState({}, "", "/");
    const shelf = document.createElement("ytd-reel-shelf-renderer");
    const title = document.createElement("h2");
    title.id = "title";
    title.textContent = "Shorts";
    const card = document.createElement("ytd-reel-item-renderer");
    const shortsLink = document.createElement("a");
    shortsLink.href = "/shorts/home-short-1";
    const channelLink = document.createElement("a");
    channelLink.href = "/channel/UCblocked";
    channelLink.textContent = "Blocked channel";
    card.append(shortsLink, channelLink);
    shelf.append(title, card);
    document.body.append(shelf);

    api.CONFIG.enabledShortsFiltering = true;
    api.CONFIG.shortsPolicy = 1;
    api.applyShortsFiltering();

    expect(card.classList.contains(api.HIDDEN_CLASS)).toBe(true);
    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      blockedRecommendationCounts: { videos: 0, shorts: 1, livestreams: 0 }
    });
  });

  it("counts Shorts links when a shelf uses an unrecognised card renderer", () => {
    chrome.storage.local.set.mockClear();
    window.history.pushState({}, "", "/");
    const shelf = document.createElement("ytd-rich-section-renderer");
    const title = document.createElement("h2");
    title.id = "title";
    title.textContent = "Shorts";
    const shortsLink = document.createElement("a");
    shortsLink.href = "/shorts/unrecognised-renderer-short";
    shelf.append(title, shortsLink);
    document.body.append(shelf);

    api.CONFIG.enabledShortsFiltering = true;
    api.CONFIG.shortsPolicy = 1;
    api.applyShortsFiltering();

    expect(shelf.classList.contains(api.HIDDEN_CLASS)).toBe(true);
    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      blockedRecommendationCounts: { videos: 0, shorts: 1, livestreams: 0 }
    });
  });

  it("counts the same video again after navigating to a different page", () => {
    chrome.storage.local.set.mockClear();
    addBlockedCard("/watch?v=video-1");
    api.countBlockedRecommendations();

    window.history.pushState({}, "", "/feed/subscriptions");
    api.evaluate();
    const recommendationOnNewPage = addBlockedCard("/watch?v=video-1");
    api.countBlockedRecommendations();

    expect(recommendationOnNewPage.classList.contains(api.HIDDEN_CLASS)).toBe(true);
    expect(chrome.storage.local.set).toHaveBeenCalledTimes(2);
    expect(chrome.storage.local.set).toHaveBeenLastCalledWith({
      blockedRecommendationCounts: { videos: 2, shorts: 0, livestreams: 0 }
    });
  });
});

describe("diagnostics and scheduling", () => {
  it("only writes debug output when debug logging is enabled", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    api.debugLog("hidden");
    expect(log).not.toHaveBeenCalled();

    api.setEnabledDebug(true);
    api.debugLog("visible");
    expect(log).toHaveBeenCalledWith("[Recommendation Cleaner]", "visible");
  });

  it("coalesces repeated evaluation requests into one timer", () => {
    vi.clearAllTimers();
    api.evaluate();
    api.scheduleEvaluation();
    api.scheduleEvaluation();

    expect(vi.getTimerCount()).toBe(1);
  });

  it("restarts the mutation observer cleanly", () => {
    const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");
    api.startObserver();

    expect(disconnect).toHaveBeenCalled();
  });
});

describe("end-screen recommendation filtering", () => {
  function addEndScreenCard(videoId) {
    const endScreen = document.createElement("div");
    endScreen.className = "ytp-endscreen-content";
    const card = document.createElement("a");
    card.className = "ytp-videowall-still";
    card.href = `/watch?v=${videoId}`;
    endScreen.append(card);
    document.body.append(endScreen);
    return card;
  }

  it("hides an end-screen card when its video was blocked in Watch next", () => {
    const blockedRecommendation = makeCard();
    const blockedLink = document.createElement("a");
    blockedLink.href = "/watch?v=blocked-video";
    blockedRecommendation.append(blockedLink);
    blockedRecommendation.classList.add(api.HIDDEN_CLASS);
    document.body.append(blockedRecommendation);

    const blockedEndScreenCard = addEndScreenCard("blocked-video");
    const allowedEndScreenCard = addEndScreenCard("allowed-video");

    api.applyEndScreenFiltering();

    expect(blockedEndScreenCard.classList.contains(api.HIDDEN_CLASS)).toBe(true);
    expect(allowedEndScreenCard.classList.contains(api.HIDDEN_CLASS)).toBe(false);
  });

  it("restores an end-screen card when its matching recommendation is no longer blocked", () => {
    const blockedRecommendation = makeCard();
    const blockedLink = document.createElement("a");
    blockedLink.href = "/watch?v=previously-blocked";
    blockedRecommendation.append(blockedLink);
    blockedRecommendation.classList.add(api.HIDDEN_CLASS);
    document.body.append(blockedRecommendation);

    const endScreenCard = addEndScreenCard("previously-blocked");
    api.applyEndScreenFiltering();
    expect(endScreenCard.classList.contains(api.HIDDEN_CLASS)).toBe(true);

    blockedRecommendation.classList.remove(api.HIDDEN_CLASS);
    api.applyEndScreenFiltering();
    expect(endScreenCard.classList.contains(api.HIDDEN_CLASS)).toBe(false);
  });

  it("filters an end-screen recommendation using its own metadata when it is absent from Watch next", () => {
    const peerOne = { card: document.createElement("div"), data: { viewsPerDay: 100000 } };
    const peerTwo = { card: document.createElement("div"), data: { viewsPerDay: 30000 } };
    const endScreen = document.createElement("div");
    endScreen.className = "ytp-endscreen-content";
    const card = document.createElement("a");
    card.className = "ytp-videowall-still";
    card.href = "/watch?v=six-flags-video";
    card.innerText = "Six Flags' $2.4 Billion Theme Park Empire Went Bankrupt\n62 views\n1 day ago";
    endScreen.append(card);
    document.body.append(endScreen);

    api.CONFIG.minAgeHours = 1;
    api.CONFIG.maxAgeDays = 14;
    api.CONFIG.maxViewsPerDay = 1500;
    api.CONFIG.relativeMedianFraction = 0.15;
    api.setEnabledFiltering(true);
    api.applyEndScreenFiltering([peerOne, peerTwo]);

    expect(card.classList.contains(api.HIDDEN_CLASS)).toBe(true);
  });

  it("handles end-screen cards that expose their video ID as a data attribute", () => {
    const blockedRecommendation = makeCard();
    blockedRecommendation.setAttribute("video-id", "blocked-data-video");
    blockedRecommendation.classList.add(api.HIDDEN_CLASS);
    document.body.append(blockedRecommendation);

    const endScreen = document.createElement("div");
    endScreen.className = "ytp-endscreen-content";
    const card = document.createElement("div");
    card.className = "ytp-videowall-still";
    card.setAttribute("data-video-id", "blocked-data-video");
    endScreen.append(card);
    document.body.append(endScreen);

    api.applyEndScreenFiltering();

    expect(card.classList.contains(api.HIDDEN_CLASS)).toBe(true);
  });
});

describe("evaluate", () => {
  function addSidebar(...cards) {
    const sidebar = document.createElement("ytd-item-section-renderer");
    sidebar.className = "ytd-watch-next-secondary-results-renderer";
    sidebar.append(...cards);
    document.body.append(sidebar);
  }

  it("removes previously hidden classes when filtering is disabled", () => {
    const card = makeCard();
    card.classList.add(api.HIDDEN_CLASS);
    addSidebar(card);

    api.setEnabledFiltering(false);
    api.evaluate();

    expect(card.classList.contains(api.HIDDEN_CLASS)).toBe(false);
  });

  it("always hides current livestreams", () => {
    const liveCard = makeCard({ badge: "LIVE" });
    addSidebar(liveCard);

    api.evaluate();

    expect(liveCard.classList.contains(api.HIDDEN_CLASS)).toBe(true);
  });

  it("hides VODs when the VOD filter is enabled", () => {
    const vodCard = makeCard({ badge: "Streamed 3 days ago" });
    addSidebar(vodCard);
    api.CONFIG.filterVods = true;

    api.evaluate();

    expect(vodCard.classList.contains(api.HIDDEN_CLASS)).toBe(true);
  });

  function addFeedCard(path, badge) {
    window.history.pushState({}, "", path);
    const renderer = document.createElement(path === "/results" ? "ytd-video-renderer" : "ytd-rich-item-renderer");
    const card = makeCard({ badge });
    renderer.append(card);
    document.body.append(renderer);
    return renderer;
  }

  it.each(["/", "/feed/subscriptions", "/results"])(
    "hides VODs on the %s feed when the VOD filter is enabled",
    path => {
      const vodCard = addFeedCard(path, "Streamed 3 days ago");
      api.CONFIG.filterVods = true;

      api.evaluate();

      expect(api.getFeedCards()).toEqual([vodCard]);
      expect(vodCard.classList.contains(api.HIDDEN_CLASS)).toBe(true);
    }
  );

  it.each(["/", "/feed/subscriptions"])(
    "keeps VODs visible on the %s feed when the VOD filter is disabled",
    path => {
      const vodCard = addFeedCard(path, "Streamed 3 days ago");
      api.CONFIG.filterVods = false;

      api.evaluate();

      expect(vodCard.classList.contains(api.HIDDEN_CLASS)).toBe(false);
    }
  );

  it.each(["/", "/feed/subscriptions"])(
    "always hides current livestreams on the %s feed",
    path => {
      const liveCard = addFeedCard(path, "LIVE");
      api.CONFIG.filterVods = false;

      api.evaluate();

      expect(liveCard.classList.contains(api.HIDDEN_CLASS)).toBe(true);
    }
  );

  it.each(["/", "/feed/subscriptions"])(
    "blocks Stations on the %s feed using the Livestream policy",
    path => {
      const stationCard = addFeedCard(path, "STATION");
      api.CONFIG.livestreamPolicy = 1;
      api.CONFIG.filterVods = false;

      api.evaluate();

      expect(stationCard.classList.contains(api.HIDDEN_CLASS)).toBe(true);
    }
  );

  it("allows a Station when the Livestream policy is set to allow all", () => {
    const stationCard = addFeedCard("/", "STATION");
    api.CONFIG.livestreamPolicy = 4;
    api.CONFIG.filterVods = false;

    api.evaluate();

    expect(stationCard.classList.contains(api.HIDDEN_CLASS)).toBe(false);
  });

  it("allows a whitelisted livestream on the feed without changing VOD filtering", () => {
    const liveCard = addFeedCard("/", "LIVE");
    const channel = document.createElement("a");
    channel.href = "/channel/UCabc123";
    channel.textContent = "Example Channel";
    liveCard.append(channel);
    api.CONFIG.livestreamPolicy = 3;
    api.CONFIG.channelWhitelist = [{ channelId: "UCabc123", channelName: "Saved channel name", shorts: true, livestreams: true }];
    api.CONFIG.filterVods = true;

    api.evaluate();

    expect(liveCard.classList.contains(api.HIDDEN_CLASS)).toBe(false);
  });
});



describe("More navigation blocking", () => {
  function addExploreEntry(href, label) {
    let section = document.querySelector("ytd-guide-section-renderer");
    if (!section) {
      section = document.createElement("ytd-guide-section-renderer");
      const heading = document.createElement("h3");
      heading.id = "guide-section-title";
      heading.textContent = "More";
      section.append(heading);
      document.body.append(section);
    }
    const entry = document.createElement("ytd-guide-entry-renderer");
    const endpoint = document.createElement("a");
    endpoint.id = "endpoint";
    endpoint.setAttribute("href", href);
    const title = document.createElement("yt-formatted-string");
    title.textContent = label;
    endpoint.append(title);
    entry.append(endpoint);
    section.append(entry);
    return { section, entry };
  }

  function addMoreServiceEntry(href, label, section) {
    const entry = document.createElement("ytd-guide-entry-renderer");
    const endpoint = document.createElement("a");
    endpoint.id = "endpoint";
    endpoint.setAttribute("href", href);
    const title = document.createElement("yt-formatted-string");
    title.textContent = label;
    endpoint.append(title);
    entry.append(endpoint);
    section.append(entry);
    return entry;
  }

  it.each([
    ["explore-music", "/feed/music", "Music", "hideExploreMusicNavigation"],
    ["explore-movies", "/feed/storefront", "Movies & TV", "hideExploreMoviesNavigation"],
    ["explore-live", "/live", "Live", "hideExploreLiveNavigation"],
    ["explore-gaming", "/gaming", "Gaming", "hideExploreGamingNavigation"],
    ["explore-podcasts", "/podcasts", "Podcasts", "hideExplorePodcastsNavigation"],
    ["explore-memberships", "/paid_memberships", "Memberships", "hideExploreMembershipsNavigation"]
  ])("detects and blocks %s", (service, href, label, setting) => {
    const { entry } = addExploreEntry(href, label);
    api.applySettings({ [setting]: true, hidePlayablesNavigation: false });
    api.applyShortsFiltering();
    expect(api.getMoreFromYouTubeNavigationLinks(service)).toContain(entry);
    expect(entry.classList.contains(api.HIDDEN_CLASS)).toBe(true);
  });

  it("hides only the More collapsible section when every More toggle is enabled", () => {
    const outerSection = document.createElement("ytd-guide-section-renderer");
    const homeEntry = document.createElement("ytd-guide-entry-renderer");
    homeEntry.textContent = "Home";
    outerSection.append(homeEntry);

    const moreSection = document.createElement("ytd-guide-collapsible-section-entry-renderer");
    const header = document.createElement("div");
    header.id = "header";
    const headerEntry = document.createElement("ytd-guide-entry-renderer");
    headerEntry.id = "header-entry";
    const endpoint = document.createElement("a");
    endpoint.id = "endpoint";
    endpoint.setAttribute("title", "More");
    const title = document.createElement("yt-formatted-string");
    title.className = "title";
    title.textContent = "More";
    endpoint.append(title);
    headerEntry.append(endpoint);
    header.append(headerEntry);
    moreSection.append(header);

    const itemsWrapper = document.createElement("div");
    itemsWrapper.id = "section-items-wrapper";
    const items = document.createElement("div");
    items.id = "section-items";
    itemsWrapper.append(items);
    moreSection.append(itemsWrapper);
    outerSection.append(moreSection);
    document.body.append(outerSection);

    addMoreServiceEntry("/feed/music", "Music", items);
    addMoreServiceEntry("/music", "YouTube Music", items);
    addMoreServiceEntry("/kids", "YouTube Kids", items);
    addMoreServiceEntry("/labs", "YouTube Labs", items);

    api.applySettings({
      hidePlayablesNavigation: true,
      hideExploreMusicNavigation: true,
      hideExploreMoviesNavigation: true,
      hideExploreLiveNavigation: true,
      hideExploreGamingNavigation: true,
      hideExplorePodcastsNavigation: true,
      hideExploreMembershipsNavigation: true,
      hideYoutubeMusicNavigation: true,
      hideYoutubeKidsNavigation: true,
      hideYoutubeLabsNavigation: true
    });
    api.applyShortsFiltering();

    expect(moreSection.classList.contains(api.HIDDEN_CLASS)).toBe(true);
    expect(outerSection.classList.contains(api.HIDDEN_CLASS)).toBe(false);
    expect(homeEntry.classList.contains(api.HIDDEN_CLASS)).toBe(false);
  });

  it("keeps the More collapsible section visible when any More toggle is disabled", () => {
    const outerSection = document.createElement("ytd-guide-section-renderer");
    const moreSection = document.createElement("ytd-guide-collapsible-section-entry-renderer");
    const headerEntry = document.createElement("ytd-guide-entry-renderer");
    headerEntry.id = "header-entry";
    const endpoint = document.createElement("a");
    endpoint.id = "endpoint";
    endpoint.setAttribute("title", "More");
    headerEntry.append(endpoint);
    moreSection.append(headerEntry);
    outerSection.append(moreSection);
    document.body.append(outerSection);

    const allHidden = {
      hidePlayablesNavigation: true,
      hideExploreMusicNavigation: true,
      hideExploreMoviesNavigation: true,
      hideExploreLiveNavigation: true,
      hideExploreGamingNavigation: true,
      hideExplorePodcastsNavigation: true,
      hideExploreMembershipsNavigation: true,
      hideYoutubeMusicNavigation: true,
      hideYoutubeKidsNavigation: true,
      hideYoutubeLabsNavigation: true
    };
    api.applySettings(allHidden);
    api.applyShortsFiltering();
    expect(moreSection.classList.contains(api.HIDDEN_CLASS)).toBe(true);

    api.applySettings({ ...allHidden, hideYoutubeKidsNavigation: false });
    api.applyShortsFiltering();
    expect(moreSection.classList.contains(api.HIDDEN_CLASS)).toBe(false);
    expect(outerSection.classList.contains(api.HIDDEN_CLASS)).toBe(false);
  });


});

describe("YouTube service navigation within More", () => {
  function addServiceEntry(href, label) {
    let section = document.querySelector("ytd-guide-section-renderer");
    if (!section) {
      section = document.createElement("ytd-guide-section-renderer");
      const heading = document.createElement("h3");
      heading.id = "guide-section-title";
      heading.textContent = "More";
      section.append(heading);
      document.body.append(section);
    }
    const entry = document.createElement("ytd-guide-entry-renderer");
    const endpoint = document.createElement("a");
    endpoint.id = "endpoint";
    endpoint.href = href;
    const title = document.createElement("yt-formatted-string");
    title.textContent = label;
    endpoint.append(title);
    entry.append(endpoint);
    section.append(entry);
    return { section, entry };
  }

  it.each([
    ["music", "/music", "YouTube Music", "hideYoutubeMusicNavigation"],
    ["kids", "/kids", "YouTube Kids", "hideYoutubeKidsNavigation"],
    ["labs", "/labs", "YouTube Labs", "hideYoutubeLabsNavigation"]
  ])("detects and independently blocks %s in More", (service, href, label, setting) => {
    const { entry } = addServiceEntry(href, label);
    const unrelated = addServiceEntry("/premium", "YouTube Premium").entry;
    api.applySettings({ [setting]: true, hidePlayablesNavigation: false });
    api.applyShortsFiltering();
    expect(api.getMoreFromYouTubeNavigationLinks(service)).toContain(entry);
    expect(entry.classList.contains(api.HIDDEN_CLASS)).toBe(true);
    expect(unrelated.classList.contains(api.HIDDEN_CLASS)).toBe(false);
  });

  it("restores a YouTube service entry when its setting is disabled", () => {
    const { entry } = addServiceEntry("/music", "YouTube Music");
    api.applySettings({ hideYoutubeMusicNavigation: true, hidePlayablesNavigation: false });
    api.applyShortsFiltering();
    expect(entry.classList.contains(api.HIDDEN_CLASS)).toBe(true);
    api.applySettings({ hideYoutubeMusicNavigation: false, hidePlayablesNavigation: false });
    api.applyShortsFiltering();
    expect(entry.classList.contains(api.HIDDEN_CLASS)).toBe(false);
  });

  it("matches YouTube Kids by label when the route differs", () => {
    const { entry } = addServiceEntry("/custom-kids", "YouTube Kids");
    expect(api.getMoreFromYouTubeNavigationLinks("kids")).toContain(entry);
  });

  it("reapplies the latest saved Explore settings before evaluating navigation", () => {
    const savedSettings = {
      hideExploreMusicNavigation: true,
      hideExploreMoviesNavigation: true,
      hideExploreLiveNavigation: true,
      hideExploreGamingNavigation: true,
      hideExplorePodcastsNavigation: true,
      hideExploreMembershipsNavigation: true
    };
    chrome.storage.local.get.mockImplementation((defaults, callback) => {
      callback({ ...defaults, ...savedSettings });
    });

    const onChanged = chrome.storage.onChanged.addListener.mock.calls[0][0];
    onChanged({ hideExploreMusicNavigation: { newValue: true } }, "local");

    Object.entries(savedSettings).forEach(([key, value]) => {
      expect(api.CONFIG[key]).toBe(value);
    });
  });
});
