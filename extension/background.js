async function configure() {
  await Promise.all([
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }),
    chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })
  ]);
}
chrome.action.onClicked.addListener(tab => {
  if (Number.isInteger(tab.id)) chrome.sidePanel.open({ tabId: tab.id }).catch(console.error);
});
chrome.runtime.onInstalled.addListener(() => configure().catch(console.error));
chrome.runtime.onStartup.addListener(() => configure().catch(console.error));
configure().catch(console.error);
