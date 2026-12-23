(() => {
  "use strict";
  const search = document.getElementById("search-input");
  const form = document.getElementById("help-search");
  const cards = [...document.querySelectorAll(".searchable")];
  const noResults = document.getElementById("no-results");
  const menuButton = document.querySelector(".menu-toggle");
  const mobileNav = document.getElementById("mobile-nav");
  const normalize = value => String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim();
  function runSearch(value) {
    const query = normalize(value);
    if (!query) {
      cards.forEach(card => card.hidden = false);
      noResults.hidden = true;
      return;
    }
    const terms = query.split(/\s+/).filter(Boolean);
    let visible = 0;
    cards.forEach(card => {
      const haystack = normalize((card.textContent || "") + " " + (card.dataset.keywords || ""));
      const match = terms.every(term => haystack.includes(term));
      card.hidden = !match;
      if (match) visible++;
    });
    noResults.hidden = visible > 0;
  }
  form.addEventListener("submit", event => {
    event.preventDefault();
    runSearch(search.value);
    document.getElementById("help").scrollIntoView({behavior:"smooth",block:"start"});
  });
  search.addEventListener("input", () => runSearch(search.value));
  document.querySelectorAll("[data-search]").forEach(button => button.addEventListener("click", () => {
    search.value = button.dataset.search || "";
    runSearch(search.value);
    document.getElementById("help").scrollIntoView({behavior:"smooth",block:"start"});
  }));
  menuButton.addEventListener("click", () => {
    const open = mobileNav.hidden;
    mobileNav.hidden = !open;
    menuButton.setAttribute("aria-expanded", String(open));
    menuButton.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
  });
  mobileNav.querySelectorAll("a").forEach(link => link.addEventListener("click", () => {
    mobileNav.hidden = true;
    menuButton.setAttribute("aria-expanded","false");
  }));
  document.getElementById("year").textContent = String(new Date().getFullYear());
})();