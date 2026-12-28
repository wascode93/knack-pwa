/* Homecells listing page. */
const HomecellsPage = {
    homecells: [],
    displayPage: 1,
    displayPageSize: 10,
    el(id) { return document.getElementById(id); },

    showLoading(show) { this.el("reports-loading").hidden = !show; },

    showError(message) {
        this.showLoading(false);
        this.el("reports-error-text").textContent = message;
        this.el("reports-error").hidden = false;
        this.el("homecell-list-view").hidden = true;
    },

    renderHomecells() {
        const list = this.el("homecell-list");
        const term = this.el("homecell-search-input").value.trim().toLowerCase();
        const filtered = this.homecells.filter(item => item.name.toLowerCase().includes(term));
        const total = filtered.length;
        const totalPages = Math.ceil(total / this.displayPageSize);

        if (totalPages === 0) this.displayPage = 1;
        else if (this.displayPage > totalPages) this.displayPage = totalPages;

        const start = (this.displayPage - 1) * this.displayPageSize;
        const visible = filtered.slice(start, start + this.displayPageSize);
        const template = this.el("homecell-card-template");

        list.replaceChildren();
        this.el("homecell-results-count").textContent = total === 0
            ? "NO HOMECELLS FOUND"
            : "SHOWING " + (start + 1) + "–" + Math.min(start + this.displayPageSize, total) + " OF " + total + " HOMECELLS";
        this.el("homecell-empty").hidden = total !== 0;

        visible.forEach(homecell => {
            const card = template.content.firstElementChild.cloneNode(true);
            card.querySelector('[data-field="name"]').textContent = homecell.name;
            card.querySelector('[data-field="subtitle"]').textContent =
                homecell.reports.length + " submitted " + (homecell.reports.length === 1 ? "report" : "reports");
            card.querySelector('[data-field="count"]').textContent = homecell.reports.length;
            card.addEventListener("click", () => {
                window.location.href = "./homecell-reports.html?homecell=" + encodeURIComponent(homecell.name);
            });
            list.append(card);
        });

        this.renderPagination(totalPages);
        this.el("homecell-list-view").hidden = false;
        this.el("reports-error").hidden = true;
    },

    renderPagination(totalPages) {
        const nav = this.el("homecell-pagination");
        const template = this.el("pagination-item-template");
        nav.replaceChildren();
        if (totalPages <= 1) return;

        const addButton = (label, page, disabled, active = false, ariaLabel = "") => {
            const item = template.content.firstElementChild.cloneNode(true);
            const button = item.querySelector("button");
            item.classList.toggle("disabled", disabled);
            item.classList.toggle("active", active);
            button.textContent = label;
            button.disabled = disabled;
            if (ariaLabel) button.setAttribute("aria-label", ariaLabel);
            button.addEventListener("click", () => {
                this.displayPage = page;
                this.renderHomecells();
            });
            nav.append(item);
        };

        addButton("Previous", this.displayPage - 1, this.displayPage === 1, false, "Previous page");
        for (let page = 1; page <= totalPages; page += 1) {
            addButton(String(page), page, false, page === this.displayPage, "Page " + page);
        }
        addButton("Next", this.displayPage + 1, this.displayPage === totalPages, false, "Next page");
    },

    async init() {
        this.showLoading(true);
        this.el("reports-error").hidden = true;
        try {
            await HomecellData.getAccessToken();
            const reports = await HomecellData.fetchAllReports();
            this.homecells = HomecellData.buildHomecells(reports);
            this.showLoading(false);
            if (this.homecells.length === 0) {
                this.showError("No Homecell reports were found.");
                return;
            }
            this.renderHomecells();
        } catch (error) {
            console.error("Homecells page error:", error);
            this.showError(error.message || "Unable to load Homecells.");
        }
    }
};

document.addEventListener("DOMContentLoaded", () => {
    HomecellsPage.el("retry-button").addEventListener("click", () => HomecellsPage.init());
    HomecellsPage.el("homecell-search-input").addEventListener("input", () => {
        HomecellsPage.displayPage = 1;
        HomecellsPage.renderHomecells();
    });
    HomecellsPage.init();
});
