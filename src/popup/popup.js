document.getElementById("openPractice").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("src/practice/practice.html") });
});
