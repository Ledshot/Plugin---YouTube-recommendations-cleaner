const toggleFiltering = document.getElementById("enabled-filtering");
const statusFiltering = document.getElementById("status-filtering");
const toggleDebug = document.getElementById("enabled-debug");
const statusDebug = document.getElementById("status-debug");

const minAgeSlider = document.getElementById("age-min-position");
const maxAgeSlider = document.getElementById("age-max-position");
const ageRangeValue = document.getElementById("age-range-value");
const maxViewsInput = document.getElementById("max-views-per-day");
const relativeSlider = document.getElementById("relative-threshold");
const relativeValue = document.getElementById("relative-value");
const filterVods = document.getElementById("filter-vods");

const DEFAULTS = {
  enabledFiltering: true,
  enabledDebug: false,
  minAgeHours: 1,
  maxAgeDays: 14,
  maxViewsPerDay: 1500,
  relativeMedianFraction: 0.05,
  filterVods: true
};

const MIN_AGE_GAP_HOURS = 1;

function positionToHours(position) {
  const value = Number(position);
  if (value <= 100) return value * 24 / 100;
  if (value <= 200) return 24 + (value - 100) * 144 / 100;
  return 168 + (value - 200) * 552 / 100;
}

function hoursToPosition(hours) {
  const value = Math.max(0, Math.min(720, Number(hours)));
  if (value <= 24) return value * 100 / 24;
  if (value <= 168) return 100 + (value - 24) * 100 / 144;
  return 200 + (value - 168) * 100 / 552;
}

function formatAge(hours) {
  if (hours < 1) return `${Math.round(hours * 60)} min`;
  if (hours < 24) {
    const rounded = Math.round(hours * 10) / 10;
    return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)} ${rounded === 1 ? "hour" : "hours"}`;
  }
  const days = hours / 24;
  const rounded = Math.round(days * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)} ${rounded === 1 ? "day" : "days"}`;
}

function updateAgeLabel() {
  ageRangeValue.textContent = `${formatAge(positionToHours(minAgeSlider.value))} – ${formatAge(positionToHours(maxAgeSlider.value))}`;
}

function updateStatusFiltering(value) {
  statusFiltering.textContent = value
    ? "On — filtering active"
    : "Off — recommendations unchanged";
  statusFiltering.style.color = value ? "#188038" : "#5f6368";
}

function updateStatusDebug(value) {
  statusDebug.textContent = value
    ? "On — debugging active"
    : "Off — debugging inactive";
  statusDebug.style.color = value ? "#188038" : "#5f6368";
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
  toggleFiltering.checked = settings.enabledFiltering !== false;
  toggleDebug.checked = settings.enabledDebug === true;
  filterVods.checked = settings.filterVods !== false;

  const minHours = Math.max(0, Math.min(719, Number(settings.minAgeHours)));
  const maxHours = Math.max(minHours + MIN_AGE_GAP_HOURS, Math.min(720, Number(settings.maxAgeDays) * 24));
  minAgeSlider.value = hoursToPosition(minHours);
  maxAgeSlider.value = hoursToPosition(maxHours);

  maxViewsInput.value = Math.max(0, Number(settings.maxViewsPerDay) || 0);
  const relativePercent = Math.max(0, Math.min(50, Math.round(Number(settings.relativeMedianFraction) * 100)));
  relativeSlider.value = relativePercent;
  relativeValue.textContent = `${relativePercent}%`;

  updateAgeLabel();
  updateStatusFiltering(toggleFiltering.checked);
  updateStatusDebug(toggleDebug.checked);
}

chrome.storage.local.get(DEFAULTS, loadSettings);

toggleFiltering.addEventListener("change", () => {
  chrome.storage.local.set({ enabledFiltering: toggleFiltering.checked });
  updateStatusFiltering(toggleFiltering.checked);
});

toggleDebug.addEventListener("change", () => {
  chrome.storage.local.set({ enabledDebug: toggleDebug.checked });
  updateStatusDebug(toggleDebug.checked);
});

filterVods.addEventListener("change", () => {
  chrome.storage.local.set({ filterVods: filterVods.checked });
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