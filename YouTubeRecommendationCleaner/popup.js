const toggleFiltering = document.getElementById("enabled-filtering");
const statusFiltering = document.getElementById("status-filtering");
const debugToggles = [...document.querySelectorAll(".enabled-debug")];
const debugStatuses = [...document.querySelectorAll(".status-debug")];
const tabButtons = [...document.querySelectorAll(".tab-button")];
const tabPanels = [...document.querySelectorAll(".tab-panel")];
const settingsWindow = document.getElementById("settings-window");
const openSettingsButton = document.getElementById("open-settings");
const closeSettingsButton = document.getElementById("close-settings");
const themePreference = document.getElementById("theme-preference");
const hidePlayablesNavigation = document.getElementById("hide-playables-navigation");
const hideExploreMusicNavigation = document.getElementById("hide-explore-music-navigation");
const hideExploreMoviesNavigation = document.getElementById("hide-explore-movies-navigation");
const hideExploreLiveNavigation = document.getElementById("hide-explore-live-navigation");
const hideExploreGamingNavigation = document.getElementById("hide-explore-gaming-navigation");
const hideExplorePodcastsNavigation = document.getElementById("hide-explore-podcasts-navigation");
const hideExploreMembershipsNavigation = document.getElementById("hide-explore-memberships-navigation");
const hideYoutubeMusicNavigation = document.getElementById("hide-youtube-music-navigation");
const hideYoutubeKidsNavigation = document.getElementById("hide-youtube-kids-navigation");
const hideYoutubeLabsNavigation = document.getElementById("hide-youtube-labs-navigation");

const minAgeSlider = document.getElementById("age-min-position");
const maxAgeSlider = document.getElementById("age-max-position");
const ageRangeValue = document.getElementById("age-range-value");
const maxViewsInput = document.getElementById("max-views-per-day");
const relativeSlider = document.getElementById("relative-threshold");
const relativeValue = document.getElementById("relative-value");
const filterVods = document.getElementById("filter-vods");
const livestreamPolicy = document.getElementById("livestream-policy");
const livestreamPolicyValue = document.getElementById("livestream-policy-value");
const livestreamPolicyDescription = document.getElementById("livestream-policy-description");
const livestreamWhitelistList = document.getElementById("livestream-whitelist");
const livestreamWhitelistCount = document.getElementById("whitelist-count");
const shortsWhitelistList = document.getElementById("shorts-whitelist");
const shortsWhitelistCount = document.getElementById("shorts-whitelist-count");
const settingsWhitelistList = document.getElementById("settings-whitelist");
const settingsWhitelistCount = document.getElementById("settings-whitelist-count");
const settingsMainView = document.getElementById("settings-main-view");
const statsScreen = document.getElementById("stats-screen");
const openStatsButton = document.getElementById("open-stats");
const backToSettingsButton = document.getElementById("back-to-settings");
const statsVideos = document.getElementById("stats-videos");
const statsShorts = document.getElementById("stats-shorts");
const statsLivestreams = document.getElementById("stats-livestreams");
const statsTotal = document.getElementById("stats-total");

const whitelistContextMenu = document.getElementById("whitelist-context-menu");
const removeWhitelistContextButton = document.getElementById("remove-whitelist-context");
let currentWhitelist = [];
let contextMenuChannelId = null;
const useCustomRules = document.getElementById("use-custom-rules");
const customRuleControls = document.getElementById("custom-rule-controls");
const customRulesStatus = document.getElementById("custom-rules-status");
const shortsFiltering = document.getElementById("enabled-shorts-filtering");
const shortsFilteringStatus = document.getElementById("shorts-filtering-status");
const shortsPolicyControls = document.getElementById("shorts-policy-controls");
const shortsPolicy = document.getElementById("shorts-policy");
const shortsPolicyValue = document.getElementById("shorts-policy-value");
const shortsPolicyDescription = document.getElementById("shorts-policy-description");
const hideShortsNavigation = document.getElementById("hide-shorts-navigation");
const shortsNavigationStatus = document.getElementById("shorts-navigation-status");

const LIVESTREAM_LEVELS = [
  { label: "Allow all", description: "Show current livestreams and Stations from every channel." },
  { label: "Subscribed", description: "Allow current livestreams and Stations from channels shown in your YouTube subscriptions list." },
  { label: "Whitelist", description: "Allow current livestreams and Stations only from channels you have explicitly whitelisted." },
  { label: "Block all", description: "Hide all current livestreams and Stations in the Homepage and Subscriptions feed." }
];

const SHORTS_POLICY_LEVELS = [
  { label: "Allow all", description: "Show Shorts from every channel." },
  { label: "Subscribed", description: "Allow Shorts only from channels shown in your YouTube subscriptions list." },
  { label: "Whitelist", description: "Allow Shorts only from channels you have explicitly whitelisted." },
  { label: "Block all", description: "Hide Shorts from every channel." }
];

// Persist the same policy values consumed by the content script:
// 4=Allow all, 2=Subscribed, 3=Whitelist, 1=Block all.
const SHORTS_POLICY_STORAGE_VALUES = [4, 2, 3, 1];
const SHORTS_POLICY_SLIDER_VALUES = { 4: 1, 2: 2, 3: 3, 1: 4 };

const DEFAULTS = {
  selectedPopupTab: "livestreams",
  enabledFiltering: true,
  enabledDebug: false,
  themePreference: "system",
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
  hideShortsNavigation: false
};

const MIN_AGE_GAP_HOURS = 1;

function positionToHours(position) {
  const value = Number(position);
  let hours;

  if (value <= 100) hours = value * 24 / 100;
  else if (value <= 200) hours = 24 + (value - 100) * 144 / 100;
  else hours = 168 + (value - 200) * 552 / 100;

  // The control selects whole hours only, even though its visual scale is nonlinear.
  return Math.round(hours);
}

function hoursToPosition(hours) {
  const value = Math.max(0, Math.min(720, Number(hours)));
  if (value <= 24) return value * 100 / 24;
  if (value <= 168) return 100 + (value - 24) * 100 / 144;
  return 200 + (value - 168) * 100 / 552;
}

function formatAge(hours) {
  const wholeHours = Math.round(hours);
  const days = Math.floor(wholeHours / 24);
  const remainingHours = wholeHours % 24;

  if (days === 0) return `${wholeHours} ${wholeHours === 1 ? "hour" : "hours"}`;
  if (remainingHours === 0) return `${days} ${days === 1 ? "day" : "days"}`;

  return `${days}d ${remainingHours}h`;
}

function updateAgeLabel() {
  ageRangeValue.textContent = `${formatAge(positionToHours(minAgeSlider.value))} – ${formatAge(positionToHours(maxAgeSlider.value))}`;
}

function updateStatusFiltering(value) {
  statusFiltering.textContent = value
    ? "On — filtering active"
    : "Off — recommendations unchanged";
  statusFiltering.style.color = value ? "var(--status-on)" : "var(--muted)";
}

function updateStatusDebug(value) {
  debugToggles.forEach(toggle => { toggle.checked = value; });
  debugStatuses.forEach(status => {
    status.textContent = value ? "On — developer tools enabled" : "Off — developer tools disabled";
    status.style.color = value ? "var(--status-on)" : "var(--muted)";
  });
}

function applyTheme(theme) {
  const preference = ["light", "dark", "system"].includes(theme) ? theme : "system";
  document.documentElement.dataset.theme = preference;
  document.documentElement.style.colorScheme = preference === "system" ? "light dark" : preference;
  themePreference.value = preference;
}

function getTallestTabHeight() {
  const activePanel = tabPanels.find(panel => !panel.hidden);
  if (!activePanel) return 0;

  const currentBodyHeight = document.body.getBoundingClientRect().height;
  const activePanelHeight = activePanel.getBoundingClientRect().height;
  const panelHeights = tabPanels.map(panel => {
    if (!panel.hidden) return panel.getBoundingClientRect().height;

    panel.hidden = false;
    panel.style.visibility = "hidden";
    panel.style.position = "absolute";
    const height = panel.getBoundingClientRect().height;
    panel.hidden = true;
    panel.style.removeProperty("visibility");
    panel.style.removeProperty("position");
    return height;
  });

  return Math.ceil(currentBodyHeight - activePanelHeight + Math.max(...panelHeights));
}

function showSettingsMainView() {
  settingsMainView.hidden = false;
  statsScreen.hidden = true;
}

function renderRecommendationStats(counts = {}) {
  const videos = Math.max(0, Number(counts.videos) || 0);
  const shorts = Math.max(0, Number(counts.shorts) || 0);
  const livestreams = Math.max(0, Number(counts.livestreams) || 0);
  statsVideos.textContent = videos.toLocaleString();
  statsShorts.textContent = shorts.toLocaleString();
  statsLivestreams.textContent = livestreams.toLocaleString();
  statsTotal.textContent = (videos + shorts + livestreams).toLocaleString();
}

function openStats() {
  settingsMainView.hidden = true;
  statsScreen.hidden = false;
  chrome.storage.local.get({
    blockedRecommendationCounts: { videos: 0, shorts: 0, livestreams: 0 }
  }, result => renderRecommendationStats(result.blockedRecommendationCounts));
  backToSettingsButton.focus();
}

openStatsButton.addEventListener("click", openStats);
backToSettingsButton.addEventListener("click", () => {
  showSettingsMainView();
  openStatsButton.focus();
});

function openSettings() {
  showSettingsMainView();
  document.body.style.minHeight = `${getTallestTabHeight()}px`;
  settingsWindow.hidden = false;
  closeSettingsButton.focus();
}

function closeSettings() {
  settingsWindow.hidden = true;
  document.body.style.removeProperty("min-height");
  openSettingsButton.focus();
}

openSettingsButton.addEventListener("click", openSettings);
closeSettingsButton.addEventListener("click", closeSettings);
settingsWindow.addEventListener("click", event => {
  if (event.target.matches("[data-close-settings]")) closeSettings();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !settingsWindow.hidden) closeSettings();
});
themePreference.addEventListener("change", () => {
  chrome.storage.local.set({ themePreference: themePreference.value });
  applyTheme(themePreference.value);
});

function selectTab(tabName) {
  tabButtons.forEach(button => {
    const selected = button.dataset.tab === tabName;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
  });
  tabPanels.forEach(panel => { panel.hidden = panel.id !== `panel-${tabName}`; });
  chrome.storage.local.set({ selectedPopupTab: tabName });
}

tabButtons.forEach(button => button.addEventListener("click", () => selectTab(button.dataset.tab)));

function updateCustomRulesState(value) {
  // Keep the switch visible, but remove the custom controls entirely when defaults are active.
  customRuleControls.hidden = !value;
  customRuleControls.disabled = !value;
  customRulesStatus.textContent = value
    ? "Using your saved custom rules"
    : "Using defaults: 1h–14d, 1,500 views/day, 15%";
  customRulesStatus.style.color = value ? "var(--status-on)" : "var(--muted)";
}

function updateLivestreamPolicy() {
  const level = Math.max(1, Math.min(4, Math.round(Number(livestreamPolicy.value) || 1)));
  const selected = LIVESTREAM_LEVELS[level - 1];
  livestreamPolicyValue.textContent = `${level} — ${selected.label}`;
  livestreamPolicyDescription.textContent = selected.description;
}

function renderWhitelist(entries, feed) {
  const channels = Array.isArray(entries) ? entries : [];
  const list = feed === "shorts" ? shortsWhitelistList : livestreamWhitelistList;
  const count = feed === "shorts" ? shortsWhitelistCount : livestreamWhitelistCount;
  const enabledCount = channels.filter(channel => channel[feed] !== false).length;
  count.textContent = `${enabledCount} of ${channels.length} channels`;
  list.replaceChildren();
  if (!channels.length) {
    const empty = document.createElement("li");
    empty.className = "whitelist-empty";
    empty.textContent = "No channels whitelisted yet.";
    list.append(empty);
    return;
  }
  channels.forEach(channel => {
    const item = document.createElement("li");
    item.className = "whitelist-item";
    item.dataset.channelId = channel.channelId;
    const name = document.createElement("span");
    name.textContent = channel.channelName || channel.channelId;
    name.title = channel.channelId;
    const permission = document.createElement("label");
    permission.className = "whitelist-permission";
    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    toggle.checked = channel[feed] !== false;
    toggle.setAttribute("aria-label", `Allow ${name.textContent} in ${feed === "shorts" ? "Shorts" : "Livestreams"}`);
    toggle.addEventListener("change", () => {
      const updated = channels.map(entry => entry.channelId === channel.channelId ? { ...entry, [feed]: toggle.checked } : entry)
        .filter(entry => entry.shorts || entry.livestreams);
      saveWhitelist(updated);
    });
    permission.append(toggle, document.createTextNode(feed === "shorts" ? "Shorts" : "Livestreams"));
    item.append(name, permission);
    list.append(item);
  });
}

function renderSettingsWhitelist(entries) {
  settingsWhitelistCount.textContent = `${entries.length} ${entries.length === 1 ? "channel" : "channels"}`;
  settingsWhitelistList.replaceChildren();
  if (!entries.length) {
    const empty = document.createElement("li");
    empty.className = "whitelist-empty";
    empty.textContent = "No channels whitelisted yet.";
    settingsWhitelistList.append(empty);
    return;
  }
  entries.forEach(channel => {
    const item = document.createElement("li");
    item.className = "whitelist-item";
    const name = document.createElement("span");
    name.textContent = channel.channelName || channel.channelId;
    name.title = channel.channelId;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "whitelist-remove";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", `Remove ${name.textContent} from whitelist`);
    remove.addEventListener("click", () => {
      saveWhitelist(currentWhitelist.filter(entry => entry.channelId !== channel.channelId));
    });
    item.append(name, remove);
    settingsWhitelistList.append(item);
  });
}

function saveWhitelist(entries) {
  currentWhitelist = entries.filter(entry => entry.shorts || entry.livestreams);
  chrome.storage.local.set({ channelWhitelist: currentWhitelist, livestreamWhitelist: currentWhitelist });
  renderWhitelist(currentWhitelist, "livestreams");
  renderWhitelist(currentWhitelist, "shorts");
  renderSettingsWhitelist(currentWhitelist);
}

function showWhitelistContextMenu(event) {
  const item = event.target.closest(".whitelist-item[data-channel-id]");
  if (!item) return;
  event.preventDefault();
  contextMenuChannelId = item.dataset.channelId;
  whitelistContextMenu.style.left = `${Math.max(4, Math.min(event.clientX, window.innerWidth - 155))}px`;
  whitelistContextMenu.style.top = `${Math.max(4, Math.min(event.clientY, window.innerHeight - 42))}px`;
  whitelistContextMenu.hidden = false;
}

[livestreamWhitelistList, shortsWhitelistList].forEach(list => {
  list.addEventListener("contextmenu", showWhitelistContextMenu);
});

removeWhitelistContextButton.addEventListener("click", () => {
  if (!contextMenuChannelId) return;
  saveWhitelist(currentWhitelist.filter(entry => entry.channelId !== contextMenuChannelId));
  contextMenuChannelId = null;
  whitelistContextMenu.hidden = true;
});

document.addEventListener("click", event => {
  if (!whitelistContextMenu.contains(event.target)) whitelistContextMenu.hidden = true;
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape") whitelistContextMenu.hidden = true;
});

function updateShortsNavigationStatus(enabled) {
  shortsNavigationStatus.style.color = enabled ? "var(--status-on)" : "var(--muted)";
}

function updateShortsFilteringState(enabled) {
  shortsPolicyControls.hidden = !enabled;
  shortsPolicyControls.disabled = !enabled;
  shortsFilteringStatus.textContent = enabled
    ? "On — Shorts filtering active"
    : "Off — Shorts are unchanged";
  shortsFilteringStatus.style.color = enabled ? "var(--status-on)" : "var(--muted)";
}

function updateShortsPolicy() {
  const level = Math.max(1, Math.min(4, Math.round(Number(shortsPolicy.value) || 1)));
  const selected = SHORTS_POLICY_LEVELS[level - 1];
  shortsPolicyValue.textContent = `${level} — ${selected.label}`;
  shortsPolicyDescription.textContent = selected.description;
}

function saveAgeRange() {
  const minHours = positionToHours(minAgeSlider.value);
  const maxHours = positionToHours(maxAgeSlider.value);
  chrome.storage.local.set({
    minAgeHours: minHours,
    maxAgeDays: maxHours / 24
  });
  updateAgeLabel();
}

function loadSettings(settings) {
  applyTheme(settings.themePreference);
  toggleFiltering.checked = settings.enabledFiltering !== false;
  updateStatusDebug(settings.enabledDebug === true);
  hidePlayablesNavigation.checked = settings.hidePlayablesNavigation !== false;
  hideExploreMusicNavigation.checked = settings.hideExploreMusicNavigation === true;
  hideExploreMoviesNavigation.checked = settings.hideExploreMoviesNavigation === true;
  hideExploreLiveNavigation.checked = settings.hideExploreLiveNavigation === true;
  hideExploreGamingNavigation.checked = settings.hideExploreGamingNavigation === true;
  hideExplorePodcastsNavigation.checked = settings.hideExplorePodcastsNavigation === true;
  hideExploreMembershipsNavigation.checked = settings.hideExploreMembershipsNavigation === true;
  hideYoutubeMusicNavigation.checked = settings.hideYoutubeMusicNavigation === true;
  hideYoutubeKidsNavigation.checked = settings.hideYoutubeKidsNavigation === true;
  hideYoutubeLabsNavigation.checked = settings.hideYoutubeLabsNavigation === true;
  const savedTab = ["homepage", "subscriptions"].includes(settings.selectedPopupTab) ? "livestreams" : settings.selectedPopupTab;
  selectTab(["livestreams", "watch-next", "shorts"].includes(savedTab) ? savedTab : "livestreams");
  useCustomRules.checked = settings.useCustomRules === true;
  updateCustomRulesState(useCustomRules.checked);
  filterVods.checked = settings.filterVods !== false;
  // The UI runs Allow all → Block all, while storage/content.js retain the original policy values.
  const storedLivestreamPolicy = Math.max(1, Math.min(4, Math.round(Number(settings.livestreamPolicy) || 1)));
  livestreamPolicy.value = 5 - storedLivestreamPolicy;
  updateLivestreamPolicy();
  // An explicitly saved empty channelWhitelist is authoritative; only migrate the legacy key when the new key is absent.
  const channels = Array.isArray(settings.channelWhitelist)
    ? settings.channelWhitelist
    : (settings.livestreamWhitelist || []).map(channel => ({ ...channel, shorts: true, livestreams: true }));
  currentWhitelist = channels.filter(channel => channel.shorts || channel.livestreams);
  renderWhitelist(currentWhitelist, "livestreams");
  renderWhitelist(currentWhitelist, "shorts");
  renderSettingsWhitelist(currentWhitelist);
  shortsFiltering.checked = settings.enabledShortsFiltering === true;
  hideShortsNavigation.checked = settings.hideShortsNavigation === true;
  updateShortsNavigationStatus(hideShortsNavigation.checked);
  const storedShortsPolicy = Math.max(1, Math.min(4, Math.round(Number(settings.shortsPolicy) || 1)));
  shortsPolicy.value = SHORTS_POLICY_SLIDER_VALUES[storedShortsPolicy];
  updateShortsFilteringState(shortsFiltering.checked);
  updateShortsPolicy();

  const minHours = Math.round(Math.max(0, Math.min(719, Number(settings.minAgeHours))));
  const maxHours = Math.round(Math.max(minHours + MIN_AGE_GAP_HOURS, Math.min(720, Number(settings.maxAgeDays) * 24)));
  minAgeSlider.value = hoursToPosition(minHours);
  maxAgeSlider.value = hoursToPosition(maxHours);

  maxViewsInput.value = Math.max(0, Number(settings.maxViewsPerDay) || 0);
  const relativePercent = Math.max(0, Math.min(50, Math.round(Number(settings.relativeMedianFraction) * 100)));
  relativeSlider.value = relativePercent;
  relativeValue.textContent = `${relativePercent}%`;

  updateAgeLabel();
  updateStatusFiltering(toggleFiltering.checked);
}

chrome.storage.local.get(DEFAULTS, loadSettings);

toggleFiltering.addEventListener("change", () => {
  chrome.storage.local.set({ enabledFiltering: toggleFiltering.checked });
  updateStatusFiltering(toggleFiltering.checked);
});

debugToggles.forEach(toggle => toggle.addEventListener("change", () => {
  chrome.storage.local.set({ enabledDebug: toggle.checked });
  updateStatusDebug(toggle.checked);
}));

useCustomRules.addEventListener("change", () => {
  chrome.storage.local.set({ useCustomRules: useCustomRules.checked });
  updateCustomRulesState(useCustomRules.checked);
});

livestreamPolicy.addEventListener("input", () => {
  const value = Number(livestreamPolicy.value);
  chrome.storage.local.set({ livestreamPolicy: 5 - value });
  updateLivestreamPolicy();
});

hidePlayablesNavigation.addEventListener("change", () => {
  chrome.storage.local.set({ hidePlayablesNavigation: hidePlayablesNavigation.checked });
});
hideExploreMusicNavigation.addEventListener("change", () => chrome.storage.local.set({ hideExploreMusicNavigation: hideExploreMusicNavigation.checked }));
hideExploreMoviesNavigation.addEventListener("change", () => chrome.storage.local.set({ hideExploreMoviesNavigation: hideExploreMoviesNavigation.checked }));
hideExploreLiveNavigation.addEventListener("change", () => chrome.storage.local.set({ hideExploreLiveNavigation: hideExploreLiveNavigation.checked }));
hideExploreGamingNavigation.addEventListener("change", () => chrome.storage.local.set({ hideExploreGamingNavigation: hideExploreGamingNavigation.checked }));
hideExplorePodcastsNavigation.addEventListener("change", () => chrome.storage.local.set({ hideExplorePodcastsNavigation: hideExplorePodcastsNavigation.checked }));
hideExploreMembershipsNavigation.addEventListener("change", () => chrome.storage.local.set({ hideExploreMembershipsNavigation: hideExploreMembershipsNavigation.checked }));
hideYoutubeMusicNavigation.addEventListener("change", () => chrome.storage.local.set({ hideYoutubeMusicNavigation: hideYoutubeMusicNavigation.checked }));
hideYoutubeKidsNavigation.addEventListener("change", () => chrome.storage.local.set({ hideYoutubeKidsNavigation: hideYoutubeKidsNavigation.checked }));
hideYoutubeLabsNavigation.addEventListener("change", () => chrome.storage.local.set({ hideYoutubeLabsNavigation: hideYoutubeLabsNavigation.checked }));

filterVods.addEventListener("change", () => {
  chrome.storage.local.set({ filterVods: filterVods.checked });
});

shortsFiltering.addEventListener("change", () => {
  chrome.storage.local.set({ enabledShortsFiltering: shortsFiltering.checked });
  updateShortsFilteringState(shortsFiltering.checked);
});

shortsPolicy.addEventListener("input", () => {
  const value = Number(shortsPolicy.value);
  chrome.storage.local.set({ shortsPolicy: SHORTS_POLICY_STORAGE_VALUES[value - 1] });
  updateShortsPolicy();
});

hideShortsNavigation.addEventListener("change", () => {
  chrome.storage.local.set({ hideShortsNavigation: hideShortsNavigation.checked });
  updateShortsNavigationStatus(hideShortsNavigation.checked);
});

minAgeSlider.addEventListener("input", () => {
  const proposedHours = positionToHours(minAgeSlider.value);
  const maxHours = positionToHours(maxAgeSlider.value);
  if (proposedHours > maxHours - MIN_AGE_GAP_HOURS) {
    minAgeSlider.value = hoursToPosition(Math.max(0, maxHours - MIN_AGE_GAP_HOURS));
  }
  saveAgeRange();
});

maxAgeSlider.addEventListener("input", () => {
  const proposedHours = positionToHours(maxAgeSlider.value);
  const minHours = positionToHours(minAgeSlider.value);
  if (proposedHours < minHours + MIN_AGE_GAP_HOURS) {
    maxAgeSlider.value = hoursToPosition(Math.min(720, minHours + MIN_AGE_GAP_HOURS));
  }
  saveAgeRange();
});

maxViewsInput.addEventListener("change", () => {
  const value = Math.max(0, Math.min(100000000, Number(maxViewsInput.value) || 0));
  maxViewsInput.value = value;
  chrome.storage.local.set({ maxViewsPerDay: value });
});

relativeSlider.addEventListener("input", () => {
  const value = Number(relativeSlider.value);
  relativeValue.textContent = `${value}%`;
  chrome.storage.local.set({ relativeMedianFraction: value / 100 });
});
