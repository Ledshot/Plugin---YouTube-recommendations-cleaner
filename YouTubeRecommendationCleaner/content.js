(() => {
  "use strict";

  const DEFAULT_RULES = {
    minAgeHours: 1,
    maxAgeDays: 14,
    maxViewsPerDay: 1500,
    relativeMedianFraction: 0.15,
    filterVods: true,
    livestreamPolicy: 1,
    livestreamWhitelist: [],
    channelWhitelist: [],
    enabledShortsFiltering: false,
    shortsPolicy: 1,
    hideShortsNavigation: false,
    hideExploreMusicNavigation: false,
    hideExploreMoviesNavigation: false,
    hideExploreLiveNavigation: false,
    hideExploreGamingNavigation: false,
    hideExplorePodcastsNavigation: false,
    hideExploreMembershipsNavigation: false,
    hideYoutubeMusicNavigation: false,
    hideYoutubeKidsNavigation: false,
    hideYoutubeLabsNavigation: false
  };

  const CONFIG = {
    sidebarSelector: "ytd-item-section-renderer.ytd-watch-next-secondary-results-renderer",
    cardSelector: "yt-lockup-view-model",
    feedCardSelector: "ytd-rich-item-renderer, ytd-video-renderer, yt-lockup-view-model",
    shortsShelfSelector: "ytd-reel-shelf-renderer, ytd-rich-shelf-renderer, ytd-rich-section-renderer, ytd-item-section-renderer.ytGridShelfViewModelHost, .ytGridShelfViewModelHost",
    shortsCardSelector: "yt-lockup-view-model, ytd-compact-video-renderer, ytd-video-renderer, ytd-reel-item-renderer, ytm-shorts-lockup-view-model-v2",
    ...DEFAULT_RULES
  };

  const HIDDEN_CLASS = "yt-recommendation-cleaner-hidden";
  let enabledfiltering = true;
  let enableddebug = false;
  let scheduled = false;
  let observer = null;
  let countedRecommendationIds = new Set();
  let countedRecommendationElements = new WeakSet();
  let countedPageUrl = location.href;
  let storedBlockedCounts = { videos: 0, shorts: 0, livestreams: 0 };
  let blockedCountsLoaded = false;
  let pendingBlockedCounts = { videos: 0, shorts: 0, livestreams: 0 };
  // Ignore older asynchronous storage reads if a newer settings change arrives first.
  let settingsRevision = 0;

  function debugLog(...args) {
    if (enableddebug) console.log("[Recommendation Cleaner]", ...args);
  }

  function applySettings(settings) {
    // Stored custom values are retained even while custom rules are disabled.
    // Only the effective CONFIG switches back to the built-in defaults.
    const rules = settings.useCustomRules ? settings : DEFAULT_RULES;
    const minAgeHours = Number(rules.minAgeHours);
    const maxAgeDays = Number(rules.maxAgeDays);
    const maxViewsPerDay = Number(rules.maxViewsPerDay);
    const relativeMedianFraction = Number(rules.relativeMedianFraction);

    CONFIG.minAgeHours = Number.isFinite(minAgeHours) ? Math.max(0, minAgeHours) : DEFAULT_RULES.minAgeHours;
    CONFIG.maxAgeDays = Number.isFinite(maxAgeDays) ? Math.max(CONFIG.minAgeHours / 24, maxAgeDays) : DEFAULT_RULES.maxAgeDays;
    CONFIG.maxViewsPerDay = Number.isFinite(maxViewsPerDay) ? Math.max(0, maxViewsPerDay) : DEFAULT_RULES.maxViewsPerDay;
    CONFIG.relativeMedianFraction = Number.isFinite(relativeMedianFraction)
      ? Math.min(0.5, Math.max(0, relativeMedianFraction))
      : DEFAULT_RULES.relativeMedianFraction;
    // VOD filtering is a standalone preference shared by the Homepage,
    // Subscriptions feed, and Watch next. It is not part of custom performance rules.
    CONFIG.filterVods = settings.filterVods !== false;
    CONFIG.hidePlayablesNavigation = settings.hidePlayablesNavigation !== false;
    CONFIG.hideExploreMusicNavigation = settings.hideExploreMusicNavigation === true;
    CONFIG.hideExploreMoviesNavigation = settings.hideExploreMoviesNavigation === true;
    CONFIG.hideExploreLiveNavigation = settings.hideExploreLiveNavigation === true;
    CONFIG.hideExploreGamingNavigation = settings.hideExploreGamingNavigation === true;
    CONFIG.hideExplorePodcastsNavigation = settings.hideExplorePodcastsNavigation === true;
    CONFIG.hideExploreMembershipsNavigation = settings.hideExploreMembershipsNavigation === true;
    CONFIG.hideYoutubeMusicNavigation = settings.hideYoutubeMusicNavigation === true;
    CONFIG.hideYoutubeKidsNavigation = settings.hideYoutubeKidsNavigation === true;
    CONFIG.hideYoutubeLabsNavigation = settings.hideYoutubeLabsNavigation === true;
    CONFIG.livestreamPolicy = Math.max(1, Math.min(4, Math.round(Number(settings.livestreamPolicy) || 1)));
    CONFIG.shortsPolicy = Math.max(1, Math.min(4, Math.round(Number(settings.shortsPolicy) || 1)));
    const legacyWhitelist = Array.isArray(settings.livestreamWhitelist) ? settings.livestreamWhitelist : [];
    CONFIG.channelWhitelist = normaliseWhitelist(Array.isArray(settings.channelWhitelist) ? settings.channelWhitelist : legacyWhitelist);
    CONFIG.livestreamWhitelist = CONFIG.channelWhitelist;
  }

  function normaliseWhitelist(entries) {
    if (!Array.isArray(entries)) return [];
    const unique = new Map();
    entries.forEach(entry => {
      const channelId = String(entry?.channelId || "").trim();
      const channelName = String(entry?.channelName || "").trim();
      if (channelId && channelName && !unique.has(channelId)) unique.set(channelId, { channelId, channelName, shorts: entry.shorts !== false, livestreams: entry.livestreams !== false });
    });
    return [...unique.values()];
  }

  function getChannelIdentity(link) {
    if (!link) return null;
    const href = link.getAttribute("href") || "";
    const url = new URL(href, location.origin);
    const path = url.pathname.replace(/\/$/, "");
    const channelId = link.getAttribute("data-channel-external-id") ||
      link.closest("[data-channel-external-id]")?.getAttribute("data-channel-external-id") ||
      link.getAttribute("data-ytid") ||
      link.closest("[data-ytid]")?.getAttribute("data-ytid") ||
      link.getAttribute("channel-id") ||
      link.closest("[channel-id]")?.getAttribute("channel-id") ||
      link.closest("[external-id]")?.getAttribute("external-id") ||
      path.match(/^\/channel\/(UC[\w-]+)/)?.[1] ||
      (path.startsWith("/@") ? path : null);
    if (!channelId) return null;
    const channelName = (link.textContent || link.getAttribute("aria-label") || "").trim();
    return { channelId, channelName: channelName || channelId };
  }

  function getCardChannel(card) {
    const links = [...card.querySelectorAll('a[href]')];
    const channelLink = links.find(link => {
      const href = link.getAttribute("href") || "";
      return /^\/(?:channel\/UC[\w-]+|@[\w.-]+)/.test(new URL(href, location.origin).pathname);
    });
    return getChannelIdentity(channelLink);
  }

  // Keep every identifier available on a channel link. YouTube may expose a
  // canonical UC ID on one renderer and only the channel handle on another.
  function getChannelIdentifiers(link) {
    if (!link) return new Set();
    const identifiers = new Set();
    const addIdentifier = (value, allowHandle = false) => {
      const identifier = String(value || "").trim();
      if (/^UC[\w-]+$/.test(identifier)) identifiers.add(`id:${identifier}`);
      else if (allowHandle && /^@?[\w.-]+$/.test(identifier)) {
        identifiers.add(`handle:${identifier.replace(/^@/, "").toLowerCase()}`);
      }
    };

    const href = link.getAttribute("href") || "";
    try {
      const path = new URL(href, location.origin).pathname.replace(/\/$/, "");
      const channelId = path.match(/^\/channel\/(UC[\w-]+)/)?.[1];
      const handle = path.match(/^\/@([\w.-]+)/)?.[1];
      if (channelId) addIdentifier(channelId);
      if (handle) addIdentifier(handle, true);
    } catch {
      // Ignore malformed hrefs and continue using any renderer attributes.
    }

    const attributeNames = ["data-channel-external-id", "data-ytid", "channel-id", "external-id"];
    for (const element of [link, ...attributeNames.map(name => link.closest(`[${name}]`)).filter(Boolean)]) {
      for (const name of attributeNames) addIdentifier(element.getAttribute(name));
    }
    return identifiers;
  }

  function getCardChannelIdentifiers(card) {
    const identifiers = new Set();
    for (const link of card.querySelectorAll('a[href]')) {
      const href = link.getAttribute("href") || "";
      let isChannelLink = false;
      try {
        isChannelLink = /^\/(?:channel\/UC[\w-]+|@[\w.-]+)/.test(new URL(href, location.origin).pathname);
      } catch {
        // Ignore malformed links.
      }
      if (!isChannelLink) continue;
      getChannelIdentifiers(link).forEach(identifier => identifiers.add(identifier));
    }
    return identifiers;
  }

  function getSubscribedChannelIds() {
    const subscriptionLinks = document.querySelectorAll(
      "ytd-guide-renderer a[href], ytd-mini-guide-renderer a[href], " +
      "ytd-guide-entry-renderer a[href], ytd-mini-guide-entry-renderer a[href]"
    );
    const identifiers = new Set();
    subscriptionLinks.forEach(link => {
      const href = link.getAttribute("href") || "";
      let isChannelLink = false;
      try {
        isChannelLink = /^\/(?:channel\/UC[\w-]+|@[\w.-]+)/.test(new URL(href, location.origin).pathname);
      } catch {
        // Ignore malformed links.
      }
      if (isChannelLink) getChannelIdentifiers(link).forEach(identifier => identifiers.add(identifier));
    });
    // The guide does not always render individual subscription links. On a
    // channel page, YouTube exposes the current channel's subscription state
    // through its subscribe button, so use that as an authoritative fallback.
    if (isCurrentChannelSubscribed()) {
      getCurrentChannelIdentifiers().forEach(identifier => identifiers.add(identifier));
    }
    debugLog("Detected subscribed channel identifiers", [...identifiers]);
    return identifiers;
  }

  function isCurrentChannelSubscribed() {
    // YouTube's current channel header uses a notification button whose
    // visible text is "Subscribed"; the older subscribe renderer is absent.
    // Require the notification-setting label as well to avoid matching
    // unrelated buttons elsewhere on the page.
    return [...document.querySelectorAll("button")].some(button => {
      const buttonText = (button.textContent || "").trim();
      const ariaLabel = button.getAttribute("aria-label") || "";
      return /^subscribed$/i.test(buttonText) && /notification setting/i.test(ariaLabel);
    });
  }

  function getCurrentChannelIdentifiers() {
    const identifiers = new Set();
    const addChannelId = value => {
      const channelId = String(value || "").trim();
      if (/^UC[\w-]+$/.test(channelId)) identifiers.add("id:" + channelId);
    };
    const path = location.pathname.replace(/\/$/, "");
    const channelId = path.match(/^\/channel\/(UC[\w-]+)/)?.[1];
    const handle = path.match(/^\/@([\w.-]+)(?:\/|$)/)?.[1];
    addChannelId(channelId);
    if (handle) identifiers.add("handle:" + handle.toLowerCase());

    // Channel pages can expose the canonical ID in metadata or their header,
    // even when the visible URL uses a handle.
    addChannelId(document.querySelector('meta[itemprop="channelId"], meta[name="channelId"]')?.content);
    const header = document.querySelector(
      "ytd-c4-tabbed-header-renderer, ytd-page-header-renderer, yt-page-header-renderer"
    );
    for (const element of [header, ...(header?.querySelectorAll(
      "[data-channel-external-id], [data-ytid], [channel-id], [external-id]"
    ) || [])].filter(Boolean)) {
      addChannelId(element.getAttribute("data-channel-external-id"));
      addChannelId(element.getAttribute("data-ytid"));
      addChannelId(element.getAttribute("channel-id"));
      addChannelId(element.getAttribute("external-id"));
    }
    return identifiers;
  }

  function isChannelSubscribed(card) {
    const cardIdentifiers = getCardChannelIdentifiers(card);
    // Shorts on a channel's own Shorts tab omit the creator link from each
    // card, so use the channel identity in the page URL for those cards.
    if (!cardIdentifiers.size && card?.closest("ytd-rich-grid-renderer[is-shorts-grid]")) {
      getCurrentChannelIdentifiers().forEach(identifier => cardIdentifiers.add(identifier));
    }
    const subscribedIdentifiers = getSubscribedChannelIds();
    const subscribed = [...cardIdentifiers].some(identifier => subscribedIdentifiers.has(identifier));
    debugLog("Subscription match", {
      channel: getCardChannel(card),
      cardIdentifiers: [...cardIdentifiers],
      matched: subscribed
    });
    return subscribed;
  }

  function isLivestreamAllowed(card) {
    const policy = CONFIG.livestreamPolicy;
    if (policy === 4) return true;
    if (policy === 1) return false;
    const channel = getCardChannel(card);
    if (!channel) return false;
    if (policy === 2) return isChannelSubscribed(card);
    return CONFIG.channelWhitelist.some(entry => entry.channelId === channel.channelId && entry.livestreams);
  }

  function addWhitelistedChannel(channel) {
    if (!channel?.channelId || !channel?.channelName) return false;
    const existing = CONFIG.channelWhitelist.find(entry => entry.channelId === channel.channelId);
    if (existing?.shorts && existing?.livestreams) return false;
    const entry = existing ? { ...existing, shorts: true, livestreams: true } : { channelId: channel.channelId, channelName: channel.channelName, shorts: true, livestreams: true };
    CONFIG.channelWhitelist = [...CONFIG.channelWhitelist.filter(item => item.channelId !== channel.channelId), entry];
    CONFIG.livestreamWhitelist = CONFIG.channelWhitelist;
    chrome.storage.local.set({ channelWhitelist: CONFIG.channelWhitelist, livestreamWhitelist: CONFIG.channelWhitelist });
    return true;
  }

  function removeWhitelistedChannel(channel) {
    const channelId = typeof channel === "string" ? channel : channel?.channelId;
    if (!channelId) return false;
    const updated = CONFIG.channelWhitelist.filter(entry => entry.channelId !== channelId);
    if (updated.length === CONFIG.channelWhitelist.length) return false;
    CONFIG.channelWhitelist = updated;
    CONFIG.livestreamWhitelist = updated;
    chrome.storage.local.set({ channelWhitelist: updated, livestreamWhitelist: updated });
    return true;
  }
  function isShortsChannelAllowed(card) {
    const policy = CONFIG.shortsPolicy;
    if (policy === 4) return true;
    if (policy === 1) return false;
    // Shorts on a channel's own Shorts tab do not expose a creator link
    // inside the card, so subscription matching must run before requiring
    // a card-level channel identity.
    if (policy === 2) return isChannelSubscribed(card);
    const channel = getCardChannel(card);
    if (!channel) return false;
    return CONFIG.channelWhitelist.some(entry => entry.channelId === channel.channelId && entry.shorts);
  }

  function installChannelContextMenu() {
    let menu = document.getElementById("yt-recommendation-cleaner-channel-menu");
    if (!menu) {
      menu = document.createElement("div");
      menu.id = "yt-recommendation-cleaner-channel-menu";
      Object.assign(menu.style, {
        position: "fixed", zIndex: "999999", display: "none",
        minWidth: "190px", padding: "5px", borderRadius: "8px",
        background: "#282828", color: "#fff", font: "13px Arial, sans-serif",
        boxShadow: "0 2px 8px rgba(0,0,0,.35)"
      });
      const addOption = document.createElement("button");
      addOption.type = "button";
      addOption.dataset.action = "add";
      addOption.textContent = "Whitelist channel for Shorts & Livestreams";
      const removeOption = document.createElement("button");
      removeOption.type = "button";
      removeOption.dataset.action = "remove";
      removeOption.textContent = "Remove whitelist";
      [addOption, removeOption].forEach(button => Object.assign(button.style, {
        display: "block", width: "100%", padding: "9px 10px", border: "0",
        borderRadius: "5px", color: "inherit", background: "transparent",
        font: "inherit", textAlign: "left", cursor: "pointer"
      }));
      menu.append(addOption, removeOption);
      document.documentElement.append(menu);
      menu.addEventListener("click", event => {
        const action = event.target.closest("button[data-action]")?.dataset.action;
        if (!action || !menu._channel) return;
        if (action === "add") addWhitelistedChannel(menu._channel);
        if (action === "remove") removeWhitelistedChannel(menu._channel);
        menu.style.display = "none";
        scheduleEvaluation();
      });
      menu.addEventListener("mouseover", event => {
        const button = event.target.closest("button[data-action]");
        if (button) button.style.background = "#3f3f3f";
      });
      menu.addEventListener("mouseout", event => {
        const button = event.target.closest("button[data-action]");
        if (button) button.style.background = "transparent";
      });
    }
    document.addEventListener("contextmenu", event => {
      const link = event.target.closest?.('a[href]');
      const channel = getChannelIdentity(link);
      if (!channel || !channel.channelName || channel.channelName === channel.channelId) {
        menu.style.display = "none";
        return;
      }
      event.preventDefault();
      menu._channel = channel;
      const whitelisted = CONFIG.channelWhitelist.some(entry => entry.channelId === channel.channelId);
      const addOption = menu.querySelector('[data-action="add"]');
      const removeOption = menu.querySelector('[data-action="remove"]');
      addOption.hidden = whitelisted;
      removeOption.hidden = !whitelisted;
      if (whitelisted) {
        let status = menu.querySelector('[data-action="already"]');
        if (!status) {
          status = document.createElement("div");
          status.dataset.action = "already";
          status.textContent = "Already whitelisted";
          Object.assign(status.style, { padding: "8px 10px", color: "#bdbdbd", font: "inherit" });
          menu.insertBefore(status, removeOption);
        }
      } else {
        menu.querySelector('[data-action="already"]')?.remove();
      }
      menu.style.left = `${Math.max(4, Math.min(event.clientX, window.innerWidth - 205))}px`;
      menu.style.top = `${Math.max(4, Math.min(event.clientY, window.innerHeight - 90))}px`;
      menu.style.display = "block";
    });
    document.addEventListener("click", event => {
      if (!menu.contains(event.target)) menu.style.display = "none";
    });
    document.addEventListener("scroll", () => { menu.style.display = "none"; }, true);
  }

  function parseCount(value) {
    if (!value) return null;

    const normalised = String(value).toLowerCase().replace(/,/g, "").trim();
    const match = normalised.match(/([\d.]+)\s*(thousand|million|billion|k|m|b)?\s*views?/i);
    if (!match) return null;

    const number = parseFloat(match[1]);
    const suffix = (match[2] || "").toLowerCase();
    const multipliers = {
      k: 1_000, thousand: 1_000,
      m: 1_000_000, million: 1_000_000,
      b: 1_000_000_000, billion: 1_000_000_000
    };
    return number * (multipliers[suffix] || 1);
  }

  function parseAgeHours(text) {
    if (!text) return null;

    const match = String(text).trim().toLowerCase().match(
      /(\d+(?:[.,]\d+)?)\s*(minutes?|hours?|days?|weeks?|months?|years?)\s+ago/i
    );
    if (!match) return null;

    const amount = Number(match[1].replace(",", "."));
    if (!Number.isFinite(amount)) return null;

    const unit = match[2].replace(/s$/, "");
    const multipliers = {
      minute: 1 / 60, hour: 1, day: 24,
      week: 24 * 7, month: 24 * 30, year: 24 * 365
    };
    return amount * multipliers[unit];
  }

  function getBadgeText(card) {
    return [...card.querySelectorAll("badge-shape, yt-thumbnail-badge-view-model")]
      .map(badge => (
        (badge.innerText || "") + " " +
        (badge.querySelector(".ytBadgeShapeText")?.textContent || "") + " " +
        (badge.getAttribute("aria-label") || "")
      ).toLowerCase())
      .join(" ");
  }

  // Current livestreams and YouTube Stations share the Livestream policy.
  // Stations use a distinct thumbnail badge rather than the usual LIVE badge.
  function isLiveStream(card) {
    return /\b(?:live|station)\b/.test(getBadgeText(card));
  }

  // Past livestream recordings can be included or excluded by the popup setting.
  function isVod(card) {
    const text = ((card.innerText || "") + " " + getBadgeText(card)).toLowerCase();
    return /\bstreamed\b/.test(text);
  }

  function getCardMetadata(card) {
    const metadataRows = [
      ...card.querySelectorAll(".ytContentMetadataViewModelMetadataRow, #metadata-line")
    ];

    // YouTube has used both aria-label metadata and visible text in different
    // lockup layouts. Read both so a markup change does not silently break parsing.
    const textSources = [];
    for (const row of metadataRows) {
      if (row.innerText) textSources.push(row.innerText);
      for (const node of row.querySelectorAll("[aria-label]")) {
        const label = node.getAttribute("aria-label");
        if (label) textSources.push(label);
      }
    }

    for (const node of card.querySelectorAll("#metadata-line span, #metadata-line yt-formatted-string")) {
      if (node.innerText) textSources.push(node.innerText);
      const label = node.getAttribute("aria-label");
      if (label) textSources.push(label);
    }

    // Last-resort fallback: inspect individual visible text lines on the card.
    if (card.innerText) textSources.push(...card.innerText.split(/\n/));

    const viewText = textSources.find(text => /views?/i.test(text) && parseCount(text) !== null);
    const ageText = textSources.find(text => /\bago\b/i.test(text) && parseAgeHours(text) !== null);

    const views = parseCount(viewText);
    const ageHours = parseAgeHours(ageText);

    if (views === null || ageHours === null || ageHours <= 0) {
      return null;
    }

    return { views, ageHours, viewsPerDay: views / (ageHours / 24) };
  }
  function getCards() {
    const sidebar = document.querySelector(CONFIG.sidebarSelector);
    return sidebar ? [...sidebar.querySelectorAll(CONFIG.cardSelector)] : [];
  }

  function isFeedPage() {
    return location.pathname === "/" || location.pathname === "/feed/subscriptions" || location.pathname === "/results";
  }

  function getFeedCards() {
    if (!isFeedPage()) return [];

    return [...document.querySelectorAll(CONFIG.feedCardSelector)].filter(card => {
      if (card.closest(CONFIG.sidebarSelector)) return false;
      // Prefer the outer YouTube renderer to avoid evaluating nested lockup models twice.
      if (card.matches("yt-lockup-view-model") &&
          card.closest("ytd-rich-item-renderer, ytd-video-renderer")) return false;
      return true;
    });
  }

  function filterFeedCards(cards) {
    cards.forEach(card => {
      card.classList.remove(HIDDEN_CLASS);

      if (isLiveStream(card) && !isLivestreamAllowed(card)) {
        card.classList.add(HIDDEN_CLASS);
        recordBlockedRecommendation(card, "livestreams");
        debugLog("Hid current livestream or Station from feed", getCardChannel(card));
      } else if (CONFIG.filterVods && isVod(card)) {
        card.classList.add(HIDDEN_CLASS);
        recordBlockedRecommendation(card, "videos");
        debugLog("Hid past livestream VOD from feed");
      }
    });
  }

  function isShortsUrl(url) {
    if (!url) return false;
    try {
      const parsed = new URL(url, location.origin);
      return parsed.pathname.startsWith("/shorts/");
    } catch {
      return false;
    }
  }

  function hasShortsLink(element) {
    return [...element.querySelectorAll('a[href]')].some(link =>
      isShortsUrl(link.getAttribute("href"))
    );
  }

  function getShortsTitle(element) {
    const title = element.querySelector(
      "#title, #title-text, h2, yt-formatted-string, .title"
    );
    return (title?.textContent || "").trim().toLowerCase();
  }

  function isShortsShelf(element) {
    const title = getShortsTitle(element);
    const isKnownShortsShelf = element.matches(
      "ytd-reel-shelf-renderer, .ytGridShelfViewModelHost"
    );
    return title === "shorts" || title.startsWith("shorts ") ||
      (isKnownShortsShelf && hasShortsLink(element));
  }

  function getShortsShelves() {
    return [...new Set(document.querySelectorAll(CONFIG.shortsShelfSelector))]
      .filter(isShortsShelf)
      .filter(element => !element.closest(CONFIG.sidebarSelector));
  }

  function getShortsSidebarCards() {
    const sidebar = document.querySelector(CONFIG.sidebarSelector);
    if (!sidebar) return [];
    return [...sidebar.querySelectorAll(CONFIG.shortsCardSelector)]
      .filter(card => hasShortsLink(card));
  }

  function getShortsSearchCards() {
    if (location.pathname !== "/results") return [];
    return [...document.querySelectorAll(
      "ytd-reel-item-renderer, ytd-rich-item-renderer, ytd-video-renderer, yt-lockup-view-model, ytm-shorts-lockup-view-model-v2"
    )].filter(card => !card.closest(CONFIG.sidebarSelector) && hasShortsLink(card));
  }

  function getShortsChannelPageCards() {
    const grid = document.querySelector("ytd-rich-grid-renderer[is-shorts-grid]");
    if (!grid) return [];
    return [...grid.querySelectorAll("ytd-rich-item-renderer")]
      .filter(card => hasShortsLink(card));
  }

  // Shorts can be rendered as a reel shelf in Watch next rather than as
  // standard video lockups. These shelves need to be evaluated separately.
  function getShortsSidebarShelves() {
    const sidebar = document.querySelector(CONFIG.sidebarSelector);
    if (!sidebar) return [];

    // YouTube may wrap the reel shelf in a separate item-section renderer.
    // Hide that wrapper as well, but never hide the Watch next sidebar itself.
    const shelves = [...new Set(sidebar.querySelectorAll(CONFIG.shortsShelfSelector))]
      .filter(isShortsShelf);

    return [...new Set(shelves.map(shelf => {
      const container = shelf.closest("ytd-item-section-renderer");
      return container && container !== sidebar ? container : shelf;
    }))];
  }

  function getShortsSearchFilter() {
    if (location.pathname !== "/results") return [];

    // Current YouTube search chips expose their visible label in
    // .ytChipShapeText rather than reliably on the chip host itself.
    const labels = [...document.querySelectorAll(
      "#chips .ytChipShapeText, yt-chip-cloud-chip-renderer .ytChipShapeText"
    )];

    const chips = labels
      .filter(label => (label.textContent || "").trim().toLowerCase() === "shorts")
      .map(label => label.closest("yt-chip-cloud-chip-renderer"))
      .filter(Boolean);

    // Retain compatibility with older YouTube filter-chip markup.
    const legacy = [...document.querySelectorAll("ytd-search-filter-renderer")]
      .filter(element => (element.textContent || "").trim().toLowerCase() === "shorts");

    return [...new Set([...chips, ...legacy])];
  }

  function getShortsNavigationLinks() {
    const entries = [...document.querySelectorAll(
      "#items > ytd-guide-entry-renderer, ytd-guide-entry-renderer, ytd-mini-guide-entry-renderer"
    )];

    return [...new Set(entries.filter(entry => {
      const endpoint = entry.querySelector("#endpoint");
      const href = endpoint?.getAttribute("href") ||
        endpoint?.querySelector('a[href]')?.getAttribute("href") ||
        entry.querySelector('a[href]')?.getAttribute("href");
      const label = entry.querySelector(
        "#endpoint yt-formatted-string, #endpoint tp-yt-paper-item yt-formatted-string, yt-formatted-string"
      )?.textContent?.trim().toLowerCase();

      return isShortsUrl(href) || href === "/shorts" || label === "shorts";
    }))];
  }

  function getPlayablesNavigationLinks() {
    const entries = [...document.querySelectorAll(
      "#items > ytd-guide-entry-renderer, ytd-guide-entry-renderer, ytd-mini-guide-entry-renderer"
    )];

    return [...new Set(entries.filter(entry => {
      const endpoint = entry.querySelector("#endpoint");
      const href = endpoint?.getAttribute("href") ||
        endpoint?.querySelector("a[href]")?.getAttribute("href") ||
        entry.querySelector("a[href]")?.getAttribute("href");
      const label = entry.querySelector(
        "#endpoint yt-formatted-string, #endpoint tp-yt-paper-item yt-formatted-string, yt-formatted-string"
      )?.textContent?.trim().toLowerCase();

      return href === "/playables" || label === "playables";
    }))];
  }

  function getMoreFromYouTubeNavigationLinks(service) {
    const definitions = {
      "explore-music": { labels: ["music"], paths: ["/feed/music", "/music"] },
      "explore-movies": { labels: ["movies & tv", "movies and tv"], paths: ["/feed/storefront", "/movies"] },
      "explore-live": { labels: ["live"], paths: ["/channel/live"] },
      "explore-gaming": { labels: ["gaming"], paths: ["/gaming", "/feed/gaming"] },
      "explore-podcasts": { labels: ["podcasts"], paths: ["/podcasts", "/feed/podcasts"] },
      "explore-memberships": { labels: ["memberships"], paths: ["/paid_memberships", "/feed/memberships"] },
      music: { labels: ["youtube music"], paths: ["/music"] },
      kids: { labels: ["youtube kids"], paths: ["/kids"] },
      labs: { labels: ["youtube labs"], paths: ["/labs", "/new"] }
    };
    const definition = definitions[service];
    if (!definition) return [];
    const entries = [...document.querySelectorAll("#items > ytd-guide-entry-renderer, ytd-guide-entry-renderer, ytd-mini-guide-entry-renderer")];
    return [...new Set(entries.filter(entry => {
      const endpoint = entry.querySelector("#endpoint");
      const href = endpoint?.getAttribute("href") || endpoint?.querySelector("a[href]")?.getAttribute("href") || entry.querySelector("a[href]")?.getAttribute("href");
      const label = entry.querySelector("#endpoint yt-formatted-string, #endpoint tp-yt-paper-item yt-formatted-string, yt-formatted-string")?.textContent?.trim().toLowerCase();
      return definition.paths.includes((href || "").split("?")[0].replace(/\/$/, "")) || definition.labels.includes(label);
    }))];
  }


  function getMoreNavigationSection() {
    // Current YouTube markup puts More and its children inside a dedicated
    // collapsible-section renderer. Hide that renderer, not its outer guide
    // section (which can contain the rest of the sidebar).
    const collapsibleSections = [...document.querySelectorAll(
      "ytd-guide-collapsible-section-entry-renderer"
    )];
    const moreCollapsibleSection = collapsibleSections.find(section => {
      const header = section.querySelector("#header-entry");
      const endpoint = header?.querySelector("#endpoint");
      const title = endpoint?.getAttribute("title") ||
        header?.querySelector("yt-formatted-string.title")?.textContent ||
        header?.querySelector("yt-formatted-string")?.textContent;
      return title?.trim().toLowerCase() === "more";
    });

    if (moreCollapsibleSection) return moreCollapsibleSection;

    // Compatibility with older YouTube layouts that used a standalone
    // guide-section heading instead of a collapsible More group.
    return [...document.querySelectorAll("ytd-guide-section-renderer")]
      .find(section =>
        section.querySelector("#guide-section-title")?.textContent?.trim().toLowerCase() === "more"
      ) || null;
  }

  function updateMoreSectionVisibility() {
    const section = getMoreNavigationSection();
    if (!section) return;
    const allHidden = [
      CONFIG.hidePlayablesNavigation,
      CONFIG.hideExploreMusicNavigation,
      CONFIG.hideExploreMoviesNavigation,
      CONFIG.hideExploreLiveNavigation,
      CONFIG.hideExploreGamingNavigation,
      CONFIG.hideExplorePodcastsNavigation,
      CONFIG.hideExploreMembershipsNavigation,
      CONFIG.hideYoutubeMusicNavigation,
      CONFIG.hideYoutubeKidsNavigation,
      CONFIG.hideYoutubeLabsNavigation
    ].every(Boolean);
    section.classList.toggle(HIDDEN_CLASS, allHidden);
  }

  function applyShortsFiltering() {
    const enabled = CONFIG.enabledShortsFiltering;
    const policy = CONFIG.shortsPolicy;
    const sidebarCards = getShortsSidebarCards();
    const searchCards = getShortsSearchCards();
    const channelPageCards = getShortsChannelPageCards();
    const sidebarShelves = getShortsSidebarShelves();
    const shelves = getShortsShelves();
    const navLinks = getShortsNavigationLinks();
    const playablesLinks = getPlayablesNavigationLinks();
    const exploreMusicLinks = getMoreFromYouTubeNavigationLinks("explore-music");
    const exploreMoviesLinks = getMoreFromYouTubeNavigationLinks("explore-movies");
    const exploreLiveLinks = getMoreFromYouTubeNavigationLinks("explore-live");
    const exploreGamingLinks = getMoreFromYouTubeNavigationLinks("explore-gaming");
    const explorePodcastsLinks = getMoreFromYouTubeNavigationLinks("explore-podcasts");
    const exploreMembershipsLinks = getMoreFromYouTubeNavigationLinks("explore-memberships");
    const musicLinks = getMoreFromYouTubeNavigationLinks("music");
    const kidsLinks = getMoreFromYouTubeNavigationLinks("kids");
    const labsLinks = getMoreFromYouTubeNavigationLinks("labs");

    // Clear previous decisions first so changing policy or disabling filtering
    // restores elements that are still present in the DOM.
    [...sidebarCards, ...searchCards, ...channelPageCards, ...sidebarShelves, ...shelves, ...navLinks, ...playablesLinks, ...exploreMusicLinks, ...exploreMoviesLinks, ...exploreLiveLinks, ...exploreGamingLinks, ...explorePodcastsLinks, ...exploreMembershipsLinks, ...musicLinks, ...kidsLinks, ...labsLinks].forEach(element => {
      element.classList.remove(HIDDEN_CLASS);
    });

    if (enabled) {
      [...sidebarCards, ...searchCards, ...channelPageCards].forEach(card => {
        if (!isShortsChannelAllowed(card)) {
          card.classList.add(HIDDEN_CLASS);
          recordBlockedRecommendation(card, "shorts");
        }
      });
      [...sidebarShelves, ...shelves].forEach(shelf => {
        const shortsCards = [...shelf.querySelectorAll(CONFIG.shortsCardSelector)]
          .filter(card => hasShortsLink(card));
        shortsCards.forEach(card => {
          if (!isShortsChannelAllowed(card)) {
            card.classList.add(HIDDEN_CLASS);
            recordBlockedRecommendation(card, "shorts");
          }
        });
        if (!shortsCards.length) {
          // Some Shorts shelves have changed their card renderer without
          // changing their /shorts/ links. If the shelf is blocked, count
          // those individual recommendations directly from their anchors.
          [...shelf.querySelectorAll('a[href]')]
            .filter(link => isShortsUrl(link.getAttribute("href")))
            .forEach(link => recordBlockedRecommendation(link, "shorts"));
        }
        if (!shortsCards.some(isShortsChannelAllowed)) shelf.classList.add(HIDDEN_CLASS);
      });
    }

    if (CONFIG.hideShortsNavigation) navLinks.forEach(link => link.classList.add(HIDDEN_CLASS));
    if (CONFIG.hidePlayablesNavigation) playablesLinks.forEach(link => link.classList.add(HIDDEN_CLASS));
    if (CONFIG.hideExploreMusicNavigation) exploreMusicLinks.forEach(link => link.classList.add(HIDDEN_CLASS));
    if (CONFIG.hideExploreMoviesNavigation) exploreMoviesLinks.forEach(link => link.classList.add(HIDDEN_CLASS));
    if (CONFIG.hideExploreLiveNavigation) exploreLiveLinks.forEach(link => link.classList.add(HIDDEN_CLASS));
    if (CONFIG.hideExploreGamingNavigation) exploreGamingLinks.forEach(link => link.classList.add(HIDDEN_CLASS));
    if (CONFIG.hideExplorePodcastsNavigation) explorePodcastsLinks.forEach(link => link.classList.add(HIDDEN_CLASS));
    if (CONFIG.hideExploreMembershipsNavigation) exploreMembershipsLinks.forEach(link => link.classList.add(HIDDEN_CLASS));
    if (CONFIG.hideYoutubeMusicNavigation) musicLinks.forEach(link => link.classList.add(HIDDEN_CLASS));
    if (CONFIG.hideYoutubeKidsNavigation) kidsLinks.forEach(link => link.classList.add(HIDDEN_CLASS));
    if (CONFIG.hideYoutubeLabsNavigation) labsLinks.forEach(link => link.classList.add(HIDDEN_CLASS));
    updateMoreSectionVisibility();

    debugLog("Shorts filtering evaluated", {
      enabled, policy, hideNavigation: CONFIG.hideShortsNavigation,
      sidebarCards: sidebarCards.length, sidebarShelves: sidebarShelves.length,
      shelves: shelves.length, navigationLinks: navLinks.length,
      playablesNavigationLinks: playablesLinks.length,
      searchShortsCards: searchCards.length,
      channelPageShortsCards: channelPageCards.length,
      hidePlayablesNavigation: CONFIG.hidePlayablesNavigation
    });
  }

  function median(values) {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2
      ? sorted[middle]
      : (sorted[middle - 1] + sorted[middle]) / 2;
  }

  function getRecommendationIdentity(card) {
    const directId = card.getAttribute("video-id") ||
      card.getAttribute("data-video-id") ||
      card.querySelector("[video-id], [data-video-id]")?.getAttribute("video-id") ||
      card.querySelector("[data-video-id]")?.getAttribute("data-video-id");
    if (directId) return directId;

    const links = [
      ...(card.matches?.("a[href]") ? [card] : []),
      ...card.querySelectorAll("a[href]")
    ];
    for (const link of links) {
      try {
        const url = new URL(link.getAttribute("href"), location.origin);
        const videoId = url.searchParams.get("v") ||
          url.pathname.match(/^\/(?:shorts|live|embed)\/([^/?]+)/)?.[1];
        if (videoId) return videoId;
      } catch {
        // Ignore malformed YouTube links and inspect the remaining anchors.
      }
    }
    return null;
  }

  function persistBlockedRecommendationCounts(increments) {
    Object.keys(pendingBlockedCounts).forEach(category => {
      pendingBlockedCounts[category] += Math.max(0, Number(increments[category]) || 0);
    });
    if (!blockedCountsLoaded || !Object.values(pendingBlockedCounts).some(value => value > 0)) return;

    Object.keys(storedBlockedCounts).forEach(category => {
      storedBlockedCounts[category] += pendingBlockedCounts[category];
    });
    pendingBlockedCounts = { videos: 0, shorts: 0, livestreams: 0 };

    // A content script can outlive the extension context briefly during an
    // extension reload/update. Treat that specific storage failure as benign.
    const handleStorageError = error => {
      if (/extension context invalidated/i.test(error?.message || String(error))) return;
      console.error("[Recommendation Cleaner] Failed to persist blocked recommendation counts:", error);
    };

    try {
      const write = chrome.storage.local.set({
        blockedRecommendationCounts: { ...storedBlockedCounts }
      });
      if (write && typeof write.catch === "function") write.catch(handleStorageError);
    } catch (error) {
      handleStorageError(error);
    }
  }

  function recordBlockedRecommendation(card, category) {
    if (!card || !["videos", "shorts", "livestreams"].includes(category)) return false;

    const videoId = getRecommendationIdentity(card);
    if (videoId) {
      if (countedRecommendationIds.has(videoId)) return false;
      countedRecommendationIds.add(videoId);
    } else {
      // Some YouTube renderer variants expose no usable video link or ID.
      // Still count the blocked card, deduplicating repeated evaluations of
      // the same DOM element rather than silently dropping the statistic.
      if (countedRecommendationElements.has(card)) return false;
      countedRecommendationElements.add(card);
    }

    const increments = { videos: 0, shorts: 0, livestreams: 0 };
    increments[category] = 1;
    persistBlockedRecommendationCounts(increments);
    debugLog("Recorded blocked recommendation", { category, videoId, renderer: card.tagName });
    return true;
  }

  function countBlockedRecommendations() {
    const selectors = [
      "yt-lockup-view-model", "ytd-rich-item-renderer", "ytd-video-renderer",
      "ytd-compact-video-renderer", "ytd-reel-item-renderer", "ytm-shorts-lockup-view-model-v2"
    ].join(", ");
    const cards = [...document.querySelectorAll(selectors)];
    const increments = { videos: 0, shorts: 0, livestreams: 0 };

    cards.forEach(card => {
      const hiddenCard = card.classList.contains(HIDDEN_CLASS)
        ? card
        : card.closest("." + HIDDEN_CLASS);
      if (!hiddenCard) return;

      const videoId = getRecommendationIdentity(card);
      if ((videoId && countedRecommendationIds.has(videoId)) ||
          (!videoId && countedRecommendationElements.has(card))) return;
      const links = [...card.querySelectorAll('a[href]')];
      const isShort = links.some(link => isShortsUrl(link.getAttribute("href")));
      const category = isLiveStream(card) || isLiveStream(hiddenCard)
        ? "livestreams"
        : isShort ? "shorts" : "videos";
      if (recordBlockedRecommendation(card, category)) increments[category]++;
    });

    // recordBlockedRecommendation persists each newly discovered item itself.
    // Do not persist the aggregate again here or every discovered item is doubled.
    return increments;
  }

  function applyEndScreenFiltering(comparisonPopulation = []) {
    const blockedVideoIds = new Set();
    const recommendationSelectors = [
      "yt-lockup-view-model", "ytd-rich-item-renderer", "ytd-video-renderer",
      "ytd-compact-video-renderer", "ytd-reel-item-renderer", "ytm-shorts-lockup-view-model-v2"
    ].join(", ");

    document.querySelectorAll(recommendationSelectors).forEach(card => {
      const hiddenCard = card.classList.contains(HIDDEN_CLASS)
        ? card
        : card.closest("." + HIDDEN_CLASS);
      if (!hiddenCard) return;

      const videoId = getRecommendationIdentity(card);
      if (videoId) blockedVideoIds.add(videoId);
    });

    const endScreenCards = document.querySelectorAll(
      ".ytp-endscreen-content .ytp-videowall-still, " +
      ".ytp-endscreen-content .ytp-ce-element, " +
      ".ytp-endscreen-content a[href*='/watch'], " +
      ".ytp-endscreen-content [data-video-id]"
    );
    const processedTargets = new Set();

    endScreenCards.forEach(card => {
      const target = card.closest(".ytp-videowall-still, .ytp-ce-element") || card;
      if (processedTargets.has(target)) return;
      processedTargets.add(target);
      target.classList.remove(HIDDEN_CLASS);

      const videoId = getRecommendationIdentity(card) || getRecommendationIdentity(target);
      if (videoId && blockedVideoIds.has(videoId)) {
        target.classList.add(HIDDEN_CLASS);
        debugLog("Hid blocked video from end screen by recommendation ID", { videoId });
        return;
      }

      // End-screen suggestions can be present even when YouTube has not
      // rendered the same video in the Watch next list. Evaluate their own
      // views/age metadata against the Watch next comparison population.
      if (!enabledfiltering) return;
      const data = getCardMetadata(target);
      if (!data || data.ageHours < CONFIG.minAgeHours || data.ageHours > CONFIG.maxAgeDays * 24) return;

      const peers = comparisonPopulation
        .filter(record => !videoId || getRecommendationIdentity(record.card) !== videoId)
        .map(record => record.data.viewsPerDay);
      if (peers.length < 2) return;

      const peerMedian = median(peers);
      const belowAbsoluteThreshold = data.viewsPerDay < CONFIG.maxViewsPerDay;
      const belowRelativeThreshold = data.viewsPerDay < peerMedian * CONFIG.relativeMedianFraction;
      if (belowAbsoluteThreshold && belowRelativeThreshold) {
        target.classList.add(HIDDEN_CLASS);
        debugLog("Hid low-performing end-screen recommendation", {
          videoId,
          views: data.views,
          ageHours: Math.round(data.ageHours),
          viewsPerDay: Math.round(data.viewsPerDay),
          peerMedian: Math.round(peerMedian)
        });
      }
    });

    return blockedVideoIds;
  }

  function evaluate() {
    scheduled = false;
    if (countedPageUrl !== location.href) {
      countedPageUrl = location.href;
      countedRecommendationIds.clear();
      countedRecommendationElements = new WeakSet();
    }
    const cards = getCards();
    const feedCards = getFeedCards();

    debugLog("Evaluation started", {
      enabled: enabledfiltering,
      watchNextCardsFound: cards.length,
      feedCardsFound: feedCards.length,
      page: location.pathname,
      settings: { ...CONFIG }
    });

    // Livestream exclusions are independent of the Watch next performance filter.
    // Feed livestreams follow the policy; VOD visibility remains a separate preference.
    filterFeedCards(feedCards);
    // Reset Watch Next recommendation decisions before applying Shorts rules,
    // otherwise the generic reset would undo Shorts sidebar hiding.
    cards.forEach(card => card.classList.remove(HIDDEN_CLASS));
    applyShortsFiltering();
    countBlockedRecommendations();

    const comparisonCards = cards.filter(card => {
      if (isLiveStream(card)) {
        card.classList.add(HIDDEN_CLASS);
        recordBlockedRecommendation(card, "livestreams");
        debugLog("Hid current livestream or Station");
        return false;
      }

      if (CONFIG.filterVods && isVod(card)) {
        card.classList.add(HIDDEN_CLASS);
        recordBlockedRecommendation(card, "videos");
        debugLog("Hid past livestream VOD");
        return false;
      }

      return true;
    });

    // The master Filtering switch controls performance-based Watch next filtering only.
    if (!enabledfiltering) {
      countBlockedRecommendations();
      applyEndScreenFiltering();
      return;
    }

    const records = comparisonCards.map(card => ({ card, data: getCardMetadata(card) }));
    const comparisonPopulation = records.filter(record => record.data !== null);

    debugLog("Metadata results", {
      total: records.length,
      parsed: comparisonPopulation.length,
      excludedStreams: cards.length - comparisonCards.length
    });

    const maxAgeHours = CONFIG.maxAgeDays * 24;

    const eligible = comparisonPopulation.filter(({ data }) =>
      data.ageHours >= CONFIG.minAgeHours &&
      data.ageHours <= maxAgeHours
    );

    debugLog("Eligible videos:", eligible.length);

    eligible.forEach(record => {
      const peers = comparisonPopulation
        .filter(other => other !== record)
        .map(other => other.data.viewsPerDay);

      if (peers.length < 2) return;

      const peerMedian = median(peers);
      const rate = record.data.viewsPerDay;
      const belowAbsoluteThreshold = rate < CONFIG.maxViewsPerDay;
      const belowRelativeThreshold = rate < peerMedian * CONFIG.relativeMedianFraction;

      debugLog("Performance check", {
        title: record.card.querySelector("h3")?.textContent?.trim() ?? "Unknown title",
        views: record.data.views,
        ageHours: Math.round(record.data.ageHours),
        viewsPerDay: Math.round(rate),
        peerMedian: Math.round(peerMedian),
        absoluteThreshold: CONFIG.maxViewsPerDay,
        relativeThreshold: Math.round(peerMedian * CONFIG.relativeMedianFraction),
        belowAbsoluteThreshold,
        belowRelativeThreshold,
        willHide: belowAbsoluteThreshold && belowRelativeThreshold
      });

      if (belowAbsoluteThreshold && belowRelativeThreshold) {
        record.card.classList.add(HIDDEN_CLASS);
        recordBlockedRecommendation(record.card, "videos");
        debugLog("Hid low-performing recommendation", {
          views: record.data.views,
          ageHours: Math.round(record.data.ageHours),
          viewsPerDay: Math.round(rate),
          peerMedianViewsPerDay: Math.round(peerMedian)
        });
      }
    });
    countBlockedRecommendations();
    applyEndScreenFiltering(comparisonPopulation);
  }

  function scheduleEvaluation() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(evaluate, 250);
  }

  function startObserver() {
    if (observer) observer.disconnect();
    observer = new MutationObserver(scheduleEvaluation);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true
    });
    scheduleEvaluation();
  }

  chrome.storage.local.get({
    enabledFiltering: true,
    enabledDebug: false,
    useCustomRules: false,
    minAgeHours: 1,
    maxAgeDays: 14,
    maxViewsPerDay: 1500,
    relativeMedianFraction: 0.15,
    filterVods: true,
    livestreamPolicy: 1,
    livestreamWhitelist: [],
    enabledShortsFiltering: false,
    shortsPolicy: 1,
    hideShortsNavigation: false,
    hidePlayablesNavigation: true,
    hideExploreMusicNavigation: false,
    hideExploreMoviesNavigation: false,
    hideExploreLiveNavigation: false,
    hideExploreGamingNavigation: false,
    hideExplorePodcastsNavigation: false,
    hideExploreMembershipsNavigation: false,
    hideYoutubeMusicNavigation: false,
    hideYoutubeKidsNavigation: false,
    hideYoutubeLabsNavigation: false,
    blockedRecommendationCounts: { videos: 0, shorts: 0, livestreams: 0 }
  }, result => {
    if (settingsRevision !== 0) return;
    const savedCounts = result.blockedRecommendationCounts || {};
    storedBlockedCounts = {
      videos: Math.max(0, Number(savedCounts.videos) || 0),
      shorts: Math.max(0, Number(savedCounts.shorts) || 0),
      livestreams: Math.max(0, Number(savedCounts.livestreams) || 0)
    };
    blockedCountsLoaded = true;
    if (Object.values(pendingBlockedCounts).some(value => value > 0)) {
      const pending = pendingBlockedCounts;
      pendingBlockedCounts = { videos: 0, shorts: 0, livestreams: 0 };
      persistBlockedRecommendationCounts(pending);
    }
    enabledfiltering = result.enabledFiltering !== false;
    enableddebug = result.enabledDebug === true;
    applySettings(result);
    if (!Array.isArray(result.channelWhitelist) && Array.isArray(result.livestreamWhitelist)) chrome.storage.local.set({ channelWhitelist: CONFIG.channelWhitelist });
    CONFIG.enabledShortsFiltering = result.enabledShortsFiltering === true;
    CONFIG.shortsPolicy = Math.max(1, Math.min(4, Math.round(Number(result.shortsPolicy) || 1)));
    CONFIG.hideShortsNavigation = result.hideShortsNavigation === true;
    installChannelContextMenu();
    startObserver();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;

    if (changes.enabledFiltering) {
      enabledfiltering = changes.enabledFiltering.newValue !== false;
    }
    if (changes.enabledDebug) {
      enableddebug = changes.enabledDebug.newValue === true;
      debugLog("Debug logging enabled");
    }

    const settingKeys = [
      "useCustomRules", "minAgeHours", "maxAgeDays", "maxViewsPerDay",
      "relativeMedianFraction", "filterVods", "enabledShortsFiltering",
      "shortsPolicy", "hideShortsNavigation", "hidePlayablesNavigation", "hideExploreMusicNavigation", "hideExploreMoviesNavigation", "hideExploreLiveNavigation", "hideExploreGamingNavigation", "hideExplorePodcastsNavigation", "hideExploreMembershipsNavigation", "hideYoutubeMusicNavigation", "hideYoutubeKidsNavigation", "hideYoutubeLabsNavigation", "livestreamPolicy", "livestreamWhitelist", "channelWhitelist"
    ];
    if (settingKeys.some(key => changes[key])) {
      const revision = ++settingsRevision;
      chrome.storage.local.get({
        minAgeHours: 1,
        maxAgeDays: 14,
        maxViewsPerDay: 1500,
        relativeMedianFraction: 0.15,
        filterVods: true,
        enabledShortsFiltering: false,
        shortsPolicy: 1,
        hideShortsNavigation: false,
        hidePlayablesNavigation: true,
        hideExploreMusicNavigation: false,
        hideExploreMoviesNavigation: false,
        hideExploreLiveNavigation: false,
        hideExploreGamingNavigation: false,
        hideExplorePodcastsNavigation: false,
        hideExploreMembershipsNavigation: false,
        hideYoutubeMusicNavigation: false,
        hideYoutubeKidsNavigation: false,
        hideYoutubeLabsNavigation: false,
        livestreamPolicy: 1,
        livestreamWhitelist: [],
        channelWhitelist: []
      }, settings => {
        if (revision !== settingsRevision) return;
        applySettings(settings);
        CONFIG.enabledShortsFiltering = settings.enabledShortsFiltering === true;
        CONFIG.shortsPolicy = Math.max(1, Math.min(4, Math.round(Number(settings.shortsPolicy) || 1)));
        CONFIG.hideShortsNavigation = settings.hideShortsNavigation === true;
        // Evaluate only after the latest settings snapshot has been applied.
        scheduleEvaluation();
      });
    }

    if (changes.enabledFiltering) {
      scheduleEvaluation();
    }
  });

  document.addEventListener("yt-navigate-finish", scheduleEvaluation);
  window.addEventListener("popstate", scheduleEvaluation);

  // Expose internals only when explicitly enabled by the unit-test environment.
  // This keeps the production content-script surface unchanged.
  if (globalThis.__YT_RECOMMENDATION_CLEANER_TEST__ === true) {
    globalThis.__YT_RECOMMENDATION_CLEANER_TEST_API__ = {
      DEFAULT_RULES,
      CONFIG,
      HIDDEN_CLASS,
      debugLog,
      applySettings,
      parseCount,
      parseAgeHours,
      getBadgeText,
      isLiveStream,
      isVod,
      getCardMetadata,
      getCards,
      getFeedCards,
      filterFeedCards,
      normaliseWhitelist,
      getChannelIdentity,
      getCardChannel,
      getSubscribedChannelIds,
      getChannelIdentifiers,
      getCardChannelIdentifiers,
      isChannelSubscribed,
      isLivestreamAllowed,
      addWhitelistedChannel,
      removeWhitelistedChannel,
      isShortsChannelAllowed,
      isShortsUrl,
      hasShortsLink,
      getShortsTitle,
      isShortsShelf,
      getShortsShelves,
      getShortsSidebarCards,
      getShortsSearchCards,
      getShortsChannelPageCards,
      getShortsSidebarShelves,
      getShortsSearchFilter,
      getShortsNavigationLinks,
      getPlayablesNavigationLinks,
      getMoreFromYouTubeNavigationLinks,
      getMoreNavigationSection,
      updateMoreSectionVisibility,
      applyShortsFiltering,
      median,
      getRecommendationIdentity,
      recordBlockedRecommendation,
      countBlockedRecommendations,
      applyEndScreenFiltering,
      evaluate,
      scheduleEvaluation,
      startObserver,
      setEnabledFiltering(value) { enabledfiltering = value; },
      setEnabledDebug(value) { enableddebug = value; }
    };
  }
})();