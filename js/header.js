/* Shared header loader */
document.addEventListener("DOMContentLoaded", async () => {
  const container = document.getElementById("app-header");
  if (!container) return;

  try {
    const response = await fetch(container.dataset.headerSrc);
    if (!response.ok) throw new Error("Header request failed: " + response.status);
    container.innerHTML = await response.text();

    // Restore the saved theme on every page.
    let savedTheme = "light";
    try { savedTheme = localStorage.getItem("knack-theme") || "light"; }
    catch (error) { console.warn("Theme preference unavailable."); }
    document.documentElement.dataset.theme = savedTheme;
    const initialIcon = container.querySelector("#theme-icon");
    if (initialIcon) initialIcon.textContent = savedTheme === "dark" ? "☀" : "☾";
    const initialMeta = document.querySelector('meta[name="theme-color"]');
    if (initialMeta) initialMeta.content = savedTheme === "dark" ? "#111827" : "#172B4D";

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
