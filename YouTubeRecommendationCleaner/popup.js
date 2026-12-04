const toggleFiltering = document.getElementById("enabled-filtering");
const statusFiltering = document.getElementById("status-filtering");

const toggleDebug = document.getElementById("enabled-debug");
const statusDebug = document.getElementById("status-debug");

// Update the status text for filtering.
function updateStatusFiltering(value) {
  statusFiltering.textContent = value
    ? "On — filtering active"
    : "Off — recommendations unchanged";

  statusFiltering.style.color = value ? "#188038" : "#5f6368";
}

// Update the status text for debugging.
function updateStatusDebug(value) {
  statusDebug.textContent = value
    ? "On — debugging active"
    : "Off — debugging inactive";

  statusDebug.style.color = value ? "#188038" : "#5f6368";
}

// Load both settings when the popup opens.
chrome.storage.local.get({
  enabledFiltering: true,
  enabledDebug: false
}, result => {
  toggleFiltering.checked = result.enabledFiltering;
  toggleDebug.checked = result.enabledDebug;

  updateStatusFiltering(toggleFiltering.checked);
  updateStatusDebug(toggleDebug.checked);
});

// Save filtering changes.
toggleFiltering.addEventListener("change", () => {
  const enabled = toggleFiltering.checked;

  chrome.storage.local.set({
    enabledFiltering: enabled
  });

  updateStatusFiltering(enabled);
});

// Save debug changes.
toggleDebug.addEventListener("change", () => {
  const enabled = toggleDebug.checked;

  chrome.storage.local.set({
    enabledDebug: enabled
  });

  updateStatusDebug(enabled);
});