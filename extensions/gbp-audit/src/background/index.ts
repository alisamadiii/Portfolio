import type { FetchTextResult, Job, Message } from "../lib/messages";

const reportUrl = (path: string) => chrome.runtime.getURL(`index.html#${path}`);
const jobKey = (tabId: number) => `job:${tabId}`;

chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: reportUrl("/") });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session.remove(jobKey(tabId));
});

chrome.runtime.onMessage.addListener((msg: Message, sender, reply) => {
  const tabId = sender.tab?.id;
  switch (msg.type) {
    case "open-report":
      chrome.tabs.create({ url: reportUrl(msg.path), active: msg.active ?? true, openerTabId: tabId });
      return false;
    case "open-url":
      chrome.tabs.create({ url: msg.url, active: msg.active ?? true, openerTabId: tabId });
      return false;
    case "open-job":
      chrome.tabs.create({ url: msg.url, active: msg.active ?? true, openerTabId: tabId }).then(async (tab) => {
        if (tab.id) await chrome.storage.session.set({ [jobKey(tab.id)]: msg.job });
        reply(tab.id);
      });
      return true;
    case "get-job":
      if (!tabId) return reply(null), false;
      chrome.storage.session.get(jobKey(tabId)).then((r) => reply((r[jobKey(tabId)] as Job) ?? null));
      return true;
    case "job-done":
      if (!tabId) return false;
      chrome.storage.session.remove(jobKey(tabId)).then(() => {
        if (msg.openReport) chrome.tabs.create({ url: reportUrl(msg.openReport) });
        chrome.tabs.remove(tabId);
      });
      return false;
    case "fetch-text":
      // Cross-origin fetch for the website audit (host_permissions: <all_urls>).
      fetch(msg.url, { redirect: "follow" })
        .then(async (r) => reply({ ok: r.ok, status: r.status, url: r.url, text: await r.text() } satisfies FetchTextResult))
        .catch((e: Error) => reply({ ok: false, status: 0, url: msg.url, text: "", error: e.message } satisfies FetchTextResult));
      return true;
  }
});
