/* Individual Homecell Reports page. */
const HomecellReports = {
    selectedHomecell: null,
    displayPage: 1,
    displayPageSize: 10,
    el(id) { return document.getElementById(id); },

    showLoading(show) { this.el("reports-loading").hidden = !show; },

    showError(message) {
        this.showLoading(false);
        this.el("reports-error-text").textContent = message;
        this.el("reports-error").hidden = false;
        this.el("homecell-reports-view").hidden = true;
    },

    renderReportPage() {
        const reports = [...this.selectedHomecell.reports];
        reports.sort((a, b) =>
            (b.field_82_raw?.unix_timestamp || 0) - (a.field_82_raw?.unix_timestamp || 0)
        );
        const start = (this.displayPage - 1) * this.displayPageSize;
        const visible = reports.slice(start, start + this.displayPageSize);
        const tbody = this.el("reports-table-body");
        const rowTemplate = this.el("report-row-template");
        tbody.replaceChildren();

        if (visible.length === 0) {
            tbody.append(this.el("report-empty-template").content.cloneNode(true));
        } else {
            visible.forEach(record => {
                const row = rowTemplate.content.firstElementChild.cloneNode(true);
                row.querySelector('[data-field="report"]').textContent = record.field_832 || "Homecell report";
                row.querySelector('[data-field="date"]').textContent = record.field_82 || "";
                row.querySelector('[data-field="leader"]').textContent =
                    HomecellData.getConnectionIdentifier(record.field_118_raw, record.field_118);
                row.querySelector('[data-field="attendance"]').textContent = String(record.field_208 ?? 0);

                const approved = record.field_131_raw === true ||
                    String(record.field_131 || "").toLowerCase() === "yes";
                const status = row.querySelector('[data-field="approved"]');
                status.classList.add(approved ? "status-yes" : "status-no");
                status.textContent = approved ? "Yes" : "No";
                tbody.append(row);
            });
        }
        this.renderPagination(reports.length);
    },

    renderPagination(totalReports) {
        const totalPages = Math.ceil(totalReports / this.displayPageSize);
        const nav = this.el("reports-pagination");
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
                this.renderReportPage();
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
            const params = new URLSearchParams(window.location.search);
            const homecellName = params.get("homecell");
            if (!homecellName) throw new Error("No Homecell was selected. Please return to the Homecells page.");

            await HomecellData.getAccessToken();
            const reports = await HomecellData.fetchAllReports();
            const homecells = HomecellData.buildHomecells(reports);
            this.selectedHomecell = homecells.find(item => item.name === homecellName) || null;

            if (!this.selectedHomecell) {
                throw new Error("The selected Homecell could not be found.");
            }

            const total = this.selectedHomecell.reports.length;
            this.el("selected-homecell-name").textContent = this.selectedHomecell.name;
            this.el("selected-homecell-count").textContent =
                total + " submitted " + (total === 1 ? "report" : "reports");
            this.showLoading(false);
            this.el("homecell-reports-view").hidden = false;
            this.renderReportPage();
        } catch (error) {
            console.error("Homecell reports page error:", error);
            this.showError(error.message || "Unable to load Homecell reports.");
        }
    }
};

document.addEventListener("DOMContentLoaded", () => {
    HomecellReports.el("retry-button").addEventListener("click", () => HomecellReports.init());
    HomecellReports.init();
});
