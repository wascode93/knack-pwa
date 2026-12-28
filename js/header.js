/* Load the shared header before the page UI initializes. */
(async function loadSharedHeader() {
    const mount = document.getElementById("site-header");
    if (!mount) return;

    try {
        const response = await fetch("./components/header.html");
        if (!response.ok) throw new Error("Unable to load shared header.");
        mount.innerHTML = await response.text();
    } catch (error) {
        console.error("Shared header could not be loaded:", error);
    } finally {
        document.dispatchEvent(new Event("knack-header-loaded"));
    }
})();
