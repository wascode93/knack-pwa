/* Shared header loader */
document.addEventListener("DOMContentLoaded", async () => {
  const container = document.getElementById("app-header");
  if (!container) return;

  try {
    const response = await fetch(container.dataset.headerSrc);
    if (!response.ok) throw new Error("Header request failed: " + response.status);
    container.innerHTML = await response.text();
    document.dispatchEvent(new CustomEvent("app-header-loaded"));

    const toggle = container.querySelector("#theme-toggle");
    if (toggle) {
      toggle.addEventListener("click", () => {
        const current = document.documentElement.dataset.theme || "light";
        const next = current === "dark" ? "light" : "dark";
        document.documentElement.dataset.theme = next;
        const icon = container.querySelector("#theme-icon");
        if (icon) icon.textContent = next === "dark" ? "☀" : "☾";
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.content = next === "dark" ? "#111827" : "#172B4D";
        try { localStorage.setItem("knack-theme", next); }
        catch (error) { console.warn("Could not save theme preference."); }
      });
    }
  } catch (error) {
    console.error("Unable to load shared header:", error);
  }
});
