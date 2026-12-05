(() => {
  "use strict";

  const CONFIG = {
    sidebarSelector: "ytd-item-section-renderer.ytd-watch-next-secondary-results-renderer",
    cardSelector: "yt-lockup-view-model",
    minAgeHours: 1,
    maxAgeDays: 14,
    maxViewsPerDay: 1500,
    relativeMedianFraction: 0.05,
    filterVods: true
  };

  const HIDDEN_CLASS = "yt-recommendation-cleaner-hidden";
  let enabledfiltering = true;
  let enableddebug = false;
  let scheduled = false;
  let observer = null;

  function debugLog(...args) {
    if (enableddebug) console.log("[Recommendation Cleaner]", ...args);
  }

  function applySettings(settings) {
    const minAgeHours = Number(settings.minAgeHours);
    const maxAgeDays = Number(settings.maxAgeDays);
    const maxViewsPerDay = Number(settings.maxViewsPerDay);
    const relativeMedianFraction = Number(settings.relativeMedianFraction);

    CONFIG.minAgeHours = Number.isFinite(minAgeHours) ? Math.max(0, minAgeHours) : 1;
    CONFIG.maxAgeDays = Number.isFinite(maxAgeDays) ? Math.max(CONFIG.minAgeHours / 24, maxAgeDays) : 14;
    CONFIG.maxViewsPerDay = Number.isFinite(maxViewsPerDay) ? Math.max(0, maxViewsPerDay) : 1500;
    CONFIG.relativeMedianFraction = Number.isFinite(relativeMedianFraction)
      ? Math.min(0.5, Math.max(0, relativeMedianFraction))
      : 0.05;
    CONFIG.filterVods = settings.filterVods !== false;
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
        (badge.getAttribute("aria-label") || "")
      ).toLowerCase())
      .join(" ");
  }

  // Current livestreams are always excluded, independently of the VOD setting.
  function isLiveStream(card) {
    return /\blive\b/.test(getBadgeText(card));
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
      debugLog("Metadata parse failed", {
        title: card.querySelector("h3")?.textContent?.trim() ?? "Unknown title",
        metadataRowsFound: metadataRows.length,
        textSources: textSources.slice(0, 8).map(text => text.trim()).filter(Boolean)
      });
      return null;
    }

    return { views, ageHours, viewsPerDay: views / (ageHours / 24) };
  }
  function getCards() {
    const sidebar = document.querySelector(CONFIG.sidebarSelector);
    return sidebar ? [...sidebar.querySelectorAll(CONFIG.cardSelector)] : [];
  }

  function median(values) {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2
      ? sorted[middle]
      : (sorted[middle - 1] + sorted[middle]) / 2;
  }

  function evaluate() {
    scheduled = false;
    const cards = getCards();

    debugLog("Evaluation started", {
      enabled: enabledfiltering,
      cardsFound: cards.length,
      settings: { ...CONFIG }
    });

    if (!enabledfiltering) {
      cards.forEach(card => card.classList.remove(HIDDEN_CLASS));
      return;
    }

    cards.forEach(card => card.classList.remove(HIDDEN_CLASS));

    const comparisonCards = cards.filter(card => {
      if (isLiveStream(card)) {
        card.classList.add(HIDDEN_CLASS);
        debugLog("Hid current livestream");
        return false;
      }

      if (CONFIG.filterVods && isVod(card)) {
        card.classList.add(HIDDEN_CLASS);
        debugLog("Hid past livestream VOD");
        return false;
      }

      return true;
    });

    const records = comparisonCards.map(card => ({ card, data: getCardMetadata(card) }));
    const comparisonPopulation = records.filter(record => record.data !== null);

    debugLog("Metadata results", {
      total: records.length,
      parsed: comparisonPopulation.length,
      excludedStreams: cards.length - comparisonCards.length
    });

    const maxAgeHours = CONFIG.maxAgeDays * 24;

    // Explain every age-range decision while debug mode is enabled.
    comparisonPopulation.forEach(({ card, data }) => {
      const withinMinimum = data.ageHours >= CONFIG.minAgeHours;
      const withinMaximum = data.ageHours <= maxAgeHours;

      debugLog("Age range check", {
        title: card.querySelector("h3")?.textContent?.trim() ?? "Unknown title",
        views: data.views,
        ageHoursExact: Number(data.ageHours.toFixed(3)),
        minAgeHours: CONFIG.minAgeHours,
        maxAgeHours,
        withinMinimum,
        withinMaximum,
        eligible: withinMinimum && withinMaximum
      });
    });

    const eligible = comparisonPopulation.filter(({ data }) =>
      data.ageHours >= CONFIG.minAgeHours &&
      data.ageHours <= maxAgeHours
    );

    debugLog("Eligible videos:", eligible.length, {
      parsed: comparisonPopulation.length,
      minAgeHours: CONFIG.minAgeHours,
      maxAgeHours
    });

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
        debugLog("Hid low-performing recommendation", {
          views: record.data.views,
          ageHours: Math.round(record.data.ageHours),
          viewsPerDay: Math.round(rate),
          peerMedianViewsPerDay: Math.round(peerMedian)
        });
      }
    });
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
    minAgeHours: 1,
    maxAgeDays: 14,
    maxViewsPerDay: 1500,
    relativeMedianFraction: 0.05,
    filterVods: true
  }, result => {
    enabledfiltering = result.enabledFiltering !== false;
    enableddebug = result.enabledDebug === true;
    applySettings(result);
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
      "minAgeHours", "maxAgeDays", "maxViewsPerDay",
      "relativeMedianFraction", "filterVods"
    ];
    if (settingKeys.some(key => changes[key])) {
      chrome.storage.local.get({
        minAgeHours: 1,
        maxAgeDays: 14,
        maxViewsPerDay: 1500,
        relativeMedianFraction: 0.05,
        filterVods: true
      }, applySettings);
    }

    if (changes.enabledFiltering || settingKeys.some(key => changes[key])) {
      scheduleEvaluation();
    }
  });

  document.addEventListener("yt-navigate-finish", scheduleEvaluation);
  window.addEventListener("popstate", scheduleEvaluation);
})();