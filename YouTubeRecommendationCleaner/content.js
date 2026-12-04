(() => {
  "use strict";

  //console.log("[Recommendation Cleaner] Content script loaded");

  // Initial tuning values. These are intentionally kept in one place.
  const CONFIG = {
    //sidebarSelector: "ytd-watch-next-secondary-results-renderer",ytd-item-section-renderer.ytd-watch-next-secondary-results-renderer
    sidebarSelector: "ytd-item-section-renderer.ytd-watch-next-secondary-results-renderer",
    cardSelector: "yt-lockup-view-model",
    minAgeHours: 1,
    maxAgeDays: 14,
    maxViewsPerDay: 1500,
    relativeMedianFraction: 0.15
  };

  const HIDDEN_CLASS = "yt-recommendation-cleaner-hidden";
  let enabledfiltering = true;
  let enableddebug = false;
  let scheduled = false;
  let observer = null;

  function debugLog(...args) {
    if (enableddebug) {
      console.log("[Recommendation Cleaner]", ...args);
    }
  }

  function parseCount(value) {
    if (!value) return null;

    const normalised = value
      .toLowerCase()
      .replace(/,/g, "")
      .trim();

    const match = normalised.match(
      /([\d.]+)\s*(thousand|million|billion|k|m|b)?/i
    );

    if (!match) return null;

    const number = parseFloat(match[1]);
    const suffix = (match[2] || "").toLowerCase();

    const multipliers = {
      k: 1_000,
      thousand: 1_000,
      m: 1_000_000,
      million: 1_000_000,
      b: 1_000_000_000,
      billion: 1_000_000_000
    };

    return number * (multipliers[suffix] || 1);
  }

  function parseAgeHours(text) {
    if (!text) return null;
    const value = text.trim().toLowerCase();

    // YouTube commonly uses: 1 hour ago, 2 days ago, 1 week ago.
    const match = value.match(/(\d+(?:[.,]\d+)?)\s*(minute|hour|day|week|month|year)s?\s*ago/);
    if (!match) return null;

    const amount = Number(match[1].replace(",", "."));
    if (!Number.isFinite(amount)) return null;

    const unit = match[2];
    const multipliers = {
      minute: 1 / 60,
      hour: 1,
      day: 24,
      week: 24 * 7,
      month: 24 * 30,
      year: 24 * 365
    };
    return amount * multipliers[unit];
  }

  function isStream(card) {
    const cardText = (card.innerText || "").toLowerCase();

    // Check YouTube's thumbnail badges.
    const badges = [
      ...card.querySelectorAll(
        "badge-shape, yt-thumbnail-badge-view-model"
      )
    ];

    const badgeText = badges
      .map(badge => (
        (badge.innerText || "") + " " +
        (badge.getAttribute("aria-label") || "")
      ).toLowerCase())
      .join(" ");

    // Current livestreams.
    if (/\blive\b/.test(badgeText)) {
      return true;
    }

    // Past livestreams and stream recordings.
    if (/\bstreamed\b/.test(cardText)) {
      return true;
    }

    return false;
  }

  function getCardMetadata(card) {
    const metadataRows = [
      ...card.querySelectorAll(
        ".ytContentMetadataViewModelMetadataRow"
      )
    ];

    // Find the row containing both view count and upload age.
    const metadataRow = metadataRows.find(row => {
      const labels = [
        ...row.querySelectorAll("[aria-label]")
      ].map(node => node.getAttribute("aria-label") || "");

      return labels.some(label => /views?/i.test(label)) &&
        labels.some(label => /ago/i.test(label));
    });

    if (!metadataRow) return null;

    const labels = [
      ...metadataRow.querySelectorAll("[aria-label]")
    ].map(node => node.getAttribute("aria-label") || "");

    const viewLabel = labels.find(label => /views?/i.test(label));
    const ageLabel = labels.find(label => /ago/i.test(label));

    const views = parseCount(viewLabel);
    const ageHours = parseAgeHours(ageLabel);

    if (views === null || ageHours === null || ageHours <= 0) {
      return null;
    }

    return {
      views,
      ageHours,
      viewsPerDay: views / (ageHours / 24)
    };
  }

  function getCards() {
    const sidebar = document.querySelector(CONFIG.sidebarSelector);

    if (!sidebar) return [];

    return [
      ...sidebar.querySelectorAll("yt-lockup-view-model")
    ];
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
      enabled,
      cardsFound: cards.length
    });

    // If filtering is disabled, restore anything previously hidden.
    if (!enabledfiltering) {
      cards.forEach(card => card.classList.remove(HIDDEN_CLASS));
      return;
    }

    // Clear previous decisions before recalculating.
    cards.forEach(card => card.classList.remove(HIDDEN_CLASS));

    // Identify and hide livestreams and past livestream VODs.
    const nonStreamCards = cards.filter(card => {
      if (isStream(card)) {
        card.classList.add(HIDDEN_CLASS);

        debugLog("Hid stream recommendation");
        return false;
      }

      return true;
    });

    // Extract metadata from non-stream recommendations only.
    const records = nonStreamCards.map(card => ({
      card,
      data: getCardMetadata(card)
    }));

    // Use all parseable non-stream recommendations as the comparison
    // population, including those outside the evaluation age range.
    const comparisonPopulation = records.filter(
      record => record.data !== null
    );

    debugLog("Metadata results", {
      total: records.length,
      parsed: comparisonPopulation.length,
      streams: cards.length - records.length
    });

    // Only evaluate recommendations between the configured age limits.
    const eligible = comparisonPopulation.filter(record => {
      const age = record.data.ageHours;

      return age >= CONFIG.minAgeHours &&
        age <= CONFIG.maxAgeDays * 24;
    });


    debugLog("Eligible videos:", eligible.length);

    eligible.forEach(record => {
      const peers = comparisonPopulation
        .filter(other => other !== record)
        .map(other => other.data.viewsPerDay);

      if (peers.length < 2) return;

      const peerMedian = median(peers);
      const rate = record.data.viewsPerDay;

      const belowAbsoluteThreshold =
        rate < CONFIG.maxViewsPerDay;

      const belowRelativeThreshold =
        rate < peerMedian * CONFIG.relativeMedianFraction;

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
    // A short delay lets YouTube finish inserting/updating a card.
    setTimeout(evaluate, 250);
  }

  function startObserver() {
    if (observer) observer.disconnect();

    observer = new MutationObserver(() => scheduleEvaluation());
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true
    });
    scheduleEvaluation();
  }

  // Load both settings before starting the observer.
  chrome.storage.local.get({
    enabledFiltering: true,
    enabledDebug: false
  }, result => {
    enabledfiltering = result.enabledFiltering !== false;
    enableddebug = result.enabledDebug === true;

    startObserver();
  });

  // Listen for changes from the popup.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;

    if (changes.enabledFiltering) {
      enabledfiltering =
        changes.enabledFiltering.newValue !== false;

      scheduleEvaluation();
    }

    if (changes.enabledDebug) {
      enableddebug =
        changes.enabledDebug.newValue === true;

      debugLog("Debug logging enabled");
    }
  });

  // chrome.storage.local.get({ enabledfiltering: true }, result => {
  //   enabled = result.enabledfiltering !== false;
  //   startObserver();
  // });

  // chrome.storage.onChanged.addListener((changes, area) => {
  //   if (area === "local" && changes.enabledfiltering) {
  //     enabled = changes.enabledfiltering.newValue !== false;
  //     scheduleEvaluation();
  //   }
  // });

  // chrome.storage.local.get({ enableddebug: true }, result => {
  //   enabled = result.enableddebug !== false;
  //   startObserver();
  // });

  // chrome.storage.onChanged.addListener((changes, area) => {
  //   if (area === "local" && changes.enableddebug) {
  //     enabled = changes.enableddebug.newValue !== false;
  //     scheduleEvaluation();
  //   }
  // });

  // YouTube is a single-page application; these events cover in-site navigation.
  document.addEventListener("yt-navigate-finish", scheduleEvaluation);
  window.addEventListener("popstate", scheduleEvaluation);
})();