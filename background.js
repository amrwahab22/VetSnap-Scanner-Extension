/**
 * VetSnap Scanner - Background Service Worker (Manifest V3)
 * Handles extension lifecycle events and messaging.
 */

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    console.log('[VetSnap Scanner] Extension installed');
  } else if (details.reason === 'update') {
    console.log('[VetSnap Scanner] Extension updated to', chrome.runtime.getManifest().version);
  }
});

// Listen for messages from popup or content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'GET_TAB_STATUS') {
    // Check if current tab is a VetSnap controlled counts page
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs[0];
      const isVetSnap = tab?.url?.includes('vetsnap.com/portal/a/controlled/counts') || false;
      sendResponse({ isVetSnap, url: tab?.url });
    });
    return true; // async response
  }

  if (message.type === 'TEST_SCAN') {
    // Forward test scan to content script
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]?.id) {
        chrome.tabs.sendMessage(tabs[0].id, {
          type: 'INJECT_SCAN',
          payload: message.payload,
        });
      }
    });
    return false;
  }
});
