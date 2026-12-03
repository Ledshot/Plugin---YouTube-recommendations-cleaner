const toggle = document.getElementById("enabled");
const status = document.getElementById("status");

function updateStatus(value) {
  status.textContent = value ? "On — filtering active" : "Off — recommendations unchanged";
  status.style.color = value ? "#188038" : "#5f6368";
}

chrome.storage.local.get({ enabled: true }, result => {
  toggle.checked = result.enabled !== false;
  updateStatus(toggle.checked);
});

toggle.addEventListener("change", () => {
  const enabled = toggle.checked;
  chrome.storage.local.set({ enabled });
  updateStatus(enabled);
});