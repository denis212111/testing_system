const topicSidebar = document.querySelector("#topic-sidebar");
const testResults = document.querySelector("#test-results");
const topicStatus = document.querySelector("#topic-status");
let topicRequest;
let displayedSearch = window.location.search;

async function showTopic(url, addHistory) {
  topicRequest?.abort();
  const controller = new AbortController();
  topicRequest = controller;
  testResults.setAttribute("aria-busy", "true");

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (controller.signal.aborted) return;
    if (response.redirected) {
      window.location.assign(response.url);
      return;
    }
    if (!response.ok) throw new Error("Could not load topic");
    const nextPage = new DOMParser().parseFromString(await response.text(), "text/html");
    if (controller.signal.aborted) return;

    const nextResults = nextPage.querySelector("#test-results");
    const nextLinks = nextPage.querySelector("#topic-sidebar .topic-links");
    const selected = nextLinks?.querySelector("a[aria-current]");
    const links = topicSidebar.querySelector(".topic-links");
    if (!nextResults || !selected || !links) throw new Error("Topic filter changed");

    const activeElement = document.activeElement;
    const focusedHref = links.contains(activeElement) ? activeElement.getAttribute("href") : null;
    const freshLinks = [...nextLinks.querySelectorAll("a")];
    links.replaceChildren(...freshLinks);
    if (focusedHref) {
      const focusedLink = freshLinks.find((link) => link.getAttribute("href") === focusedHref);
      (focusedLink || selected).focus({ preventScroll: true });
    }
    testResults.replaceChildren(...nextResults.childNodes);
    testResults.dataset.count = nextResults.dataset.count;
    topicStatus.textContent = `${selected.textContent}. Тестов в списке — ${nextResults.dataset.count}.`;
    const destination = new URL(selected.getAttribute("href"), url);
    if (addHistory && destination.href !== window.location.href) {
      history.pushState(null, "", destination);
    } else if (!addHistory && destination.search !== window.location.search) {
      destination.hash = window.location.hash;
      history.replaceState(null, "", destination);
    }
    displayedSearch = window.location.search;
  } catch {
    if (!controller.signal.aborted) window.location.assign(url);
  } finally {
    if (topicRequest === controller) {
      topicRequest = null;
      testResults.removeAttribute("aria-busy");
    }
  }
}

topicSidebar.addEventListener("click", (event) => {
  const link = event.target.closest("a");
  if (!link || event.defaultPrevented || event.button !== 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  showTopic(link.href, true);
});

window.addEventListener("popstate", () => {
  if (topicRequest || window.location.search !== displayedSearch) {
    showTopic(window.location.href, false);
  }
});
