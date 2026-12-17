const labels = document.querySelectorAll("[data-es]");
const languages = document.querySelectorAll("nav button");
for (const el of labels) el.dataset.en = el.alt || el.getAttribute("aria-label") || el.textContent;
function translate(lang) {
  document.documentElement.lang = lang;
  for (const button of languages) button.setAttribute("aria-pressed", String(button.lang === lang));
  for (const el of labels) {
    if (el.tagName === "IMG") el.alt = el.dataset[lang];
    else if (el.hasAttribute("aria-label")) el.setAttribute("aria-label", el.dataset[lang]);
    else el.textContent = el.dataset[lang];
  }
  document.title = document.querySelector(".brand").textContent + " · Jose Luis Landivar Scott";
}
languages.forEach(button => button.addEventListener("click", () => {
  translate(button.lang);
  try { localStorage.setItem("field-tools-lang", button.lang); } catch {}
}));
try {
  const saved = localStorage.getItem("field-tools-lang");
  if (["es", "pt"].includes(saved)) translate(saved);
} catch {}
const viewer = document.querySelector("dialog");
document.querySelectorAll(".view").forEach(link => link.addEventListener("click", event => {
  if (event.metaKey || event.ctrlKey || !viewer.showModal) return;
  event.preventDefault();
  const image = viewer.querySelector("img");
  image.src = link.href;
  image.alt = link.querySelector("img").alt;
  viewer.showModal();
}));
viewer.addEventListener("click", () => viewer.close());
