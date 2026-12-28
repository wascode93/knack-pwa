/* =================================
   KNACK MOBILE
   Shared Header Loader
================================= */

async function loadHeader() {

    const container = document.getElementById("app-header");
    if (!container) return;

    try {
        const response = await fetch(container.dataset.headerSrc);

        if (!response.ok) {
            throw new Error("Header request failed: " + response.status);
        }

        container.innerHTML = await response.text();

        // Restore the saved theme on every page.
        let savedTheme = "light";
        try {
            savedTheme = localStorage.getItem("knack-theme") || "light";
        } catch (error) {
            console.warn("Theme preference unavailable.");
        }

        document.documentElement.dataset.theme = savedTheme;

        const themeIcon = container.querySelector("#theme-icon");
        if (themeIcon) {
            themeIcon.textContent = savedTheme === "dark" ? "☀" : "☾";
        }

        const themeMeta = document.querySelector('meta[name="theme-color"]');
        if (themeMeta) {
            themeMeta.content = savedTheme === "dark" ? "#111827" : "#172B4D";
        }

        // Notify page-specific code that the header is ready.
        document.dispatchEvent(new CustomEvent("app-header-loaded"));

        const themeToggle = container.querySelector("#theme-toggle");
        if (themeToggle) {
            themeToggle.addEventListener("click", () => {
                const currentTheme = document.documentElement.dataset.theme || "light";
                const nextTheme = currentTheme === "dark" ? "light" : "dark";

                document.documentElement.dataset.theme = nextTheme;

                if (themeIcon) {
                    themeIcon.textContent = nextTheme === "dark" ? "☀" : "☾";
                }

                if (themeMeta) {
                    themeMeta.content = nextTheme === "dark" ? "#111827" : "#172B4D";
                }

                try {
                    localStorage.setItem("knack-theme", nextTheme);
                } catch (error) {
                    console.warn("Could not save theme preference.");
                }
            });
        }

    } catch (error) {
        console.error("Unable to load shared header:", error);
    }
}

document.addEventListener("DOMContentLoaded", loadHeader);
