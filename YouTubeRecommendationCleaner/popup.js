const toggleFiltering = document.getElementById("enabled-filtering");
const statusFiltering = document.getElementById("status-filtering");
const toggleDebug = document.getElementById("enabled-Debug");
const statusDebug = document.getElementById("status-Debug");

function updateStatusFiltering(value) {
  statusFiltering.textContent = value ? "On — filtering active" : "Off — recommendations unchanged";
  statusFiltering.style.color = value ? "#188038" : "#5f6368";
}

function updateStatusDebug(value) {
  statusDebug.textContent = value ? "On — debugging active" : "Off — debugging inactive";
  statusDebug.style.color = value ? "#188038" : "#5f6368";
}

chrome.storage.local.get({ "enabled-filtering": true }, result => {
  toggleFiltering.checked = result["enabled-filtering"] !== false;
  updateStatusFiltering(toggleFiltering.checked);
});

toggleFiltering.addEventListener("change", () => {
  const enabled = toggleFiltering.checked;
  chrome.storage.local.set({ "enabled-filtering": enabled });
  updateStatusFiltering(enabled);
});

chrome.storage.local.get({ "enabled-Debug": false }, result => {
  toggleDebug.checked = result["enabled-Debug"] !== false;
  updateStatusDebug(toggleDebug.checked);
});

toggleDebug.addEventListener("change", () => {
  const enabled = toggleDebug.checked;
  chrome.storage.local.set({ "enabled-Debug": enabled });
  updateStatusDebug(enabled);
});