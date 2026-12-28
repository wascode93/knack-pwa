/* Individual Homecell Reports page. */
const HomecellReports = {
    selectedHomecell: null, displayPage: 1, displayPageSize: 10,
    searchTerm: "", approvalFilter: "all", sortField: "date", sortDirection: "desc",
    el(id) { return document.getElementById(id); },
    showLoading(show) { this.el("reports-loading").hidden = !show; },
    showError(message) {
        this.showLoading(false);
        this.el("reports-error-text").textContent = message;
        this.el("reports-error").hidden = false;
        this.el("homecell-reports-view").hidden = true;
    },
    getReportValue(record, field) {
        switch (field) {
            case "report": return String(record.field_832 || "Homecell report");
            case "date": return Number(record.field_82_raw?.unix_timestamp || 0);
            case "leader": return HomecellData.getConnectionIdentifier(record.field_118_raw, record.field_118);
            case "attendance": return Number(record.field_208 ?? 0);
            case "approved": return record.field_131_raw === true || String(record.field_131 || "").toLowerCase() === "yes" ? 1 : 0;
            default: return "";
        }
    },
    getFilteredReports() {
        const term = this.searchTerm.toLowerCase();
        return this.selectedHomecell.reports.filter(record => {
            const approved = this.getReportValue(record, "approved") === 1;
            if (this.approvalFilter === "yes" && !approved) return false;
            if (this.approvalFilter === "no" && approved) return false;
            if (!term) return true;
            return [this.getReportValue(record, "report"), record.field_82 || "",
                this.getReportValue(record, "leader"), this.getReportValue(record, "attendance"),
                approved ? "approved yes" : "not approved no"].join(" ").toLowerCase().includes(term);
        });
    },
    renderReportPage() {
        const reports = this.getFilteredReports();
        reports.sort((a, b) => {
            const left = this.getReportValue(a, this.sortField), right = this.getReportValue(b, this.sortField);
            const result = typeof left === "number" && typeof right === "number"
                ? left - right : String(left).localeCompare(String(right), undefined, { sensitivity: "base" });
            return this.sortDirection === "asc" ? result : -result;
        });
        const total = reports.length, totalPages = Math.ceil(total / this.displayPageSize);
        if (totalPages === 0) this.displayPage = 1;
        else if (this.displayPage > totalPages) this.displayPage = totalPages;
        const start = (this.displayPage - 1) * this.displayPageSize;
        const visible = reports.slice(start, start + this.displayPageSize);
        const tbody = this.el("reports-table-body"), rowTemplate = this.el("report-row-template");
        tbody.replaceChildren();
        if (visible.length === 0) {
            const empty = this.el("report-empty-template").content.firstElementChild.cloneNode(true);
            empty.querySelector("td").textContent = "No reports match your search or filters.";
            tbody.append(empty);
        } else visible.forEach(record => {
            const row = rowTemplate.content.firstElementChild.cloneNode(true);
            row.querySelector('[data-field="report"]').textContent = this.getReportValue(record, "report");
            row.querySelector('[data-field="date"]').textContent = record.field_82 || "";
            row.querySelector('[data-field="leader"]').textContent = this.getReportValue(record, "leader");
            row.querySelector('[data-field="attendance"]').textContent = String(this.getReportValue(record, "attendance"));
            const approved = this.getReportValue(record, "approved") === 1;
            const status = row.querySelector('[data-field="approved"]');
            status.classList.add(approved ? "status-yes" : "status-no");
            status.textContent = approved ? "Yes" : "No";
            tbody.append(row);
        });
        this.el("reports-results-count").textContent = total === 0 ? "NO REPORTS FOUND"
            : "SHOWING " + (start + 1) + "–" + Math.min(start + this.displayPageSize, total) + " OF " + total + " REPORTS";
        this.updateSortIndicators();
        this.renderPagination(total);
    },
    updateSortIndicators() {
        this.el("homecell-reports-view").querySelectorAll("[data-sort]").forEach(button => {
            const active = button.dataset.sort === this.sortField, th = button.closest("th");
            th.setAttribute("aria-sort", active ? (this.sortDirection === "asc" ? "ascending" : "descending") : "none");
            button.querySelector("span").textContent = active ? (this.sortDirection === "asc" ? "↑" : "↓") : "";
        });
    },
    renderPagination(totalReports) {
        const totalPages = Math.ceil(totalReports / this.displayPageSize), nav = this.el("reports-pagination");
        const template = this.el("pagination-item-template");
        nav.replaceChildren();
        if (totalPages <= 1) return;
        const addButton = (label, page, disabled, active = false, ariaLabel = "") => {
            const item = template.content.firstElementChild.cloneNode(true), button = item.querySelector("button");
            item.classList.toggle("disabled", disabled); item.classList.toggle("active", active);
            button.textContent = label; button.disabled = disabled;
            if (ariaLabel) button.setAttribute("aria-label", ariaLabel);
            button.addEventListener("click", () => { this.displayPage = page; this.renderReportPage(); });
            nav.append(item);
        };
        addButton("Previous", this.displayPage - 1, this.displayPage === 1, false, "Previous page");
        for (let page = 1; page <= totalPages; page += 1) addButton(String(page), page, false, page === this.displayPage, "Page " + page);
        addButton("Next", this.displayPage + 1, this.displayPage === totalPages, false, "Next page");
    },
    async init() {
        this.showLoading(true); this.el("reports-error").hidden = true;
        try {
            const params = new URLSearchParams(window.location.search);
            const homecellId = params.get("homecellId"), homecellName = params.get("homecellName") || "Homecell";
            if (!homecellId) throw new Error("No Homecell was selected. Please return to the Homecells page.");
            await HomecellData.getAccessToken();
            const reports = await HomecellData.fetchHomecellReports(homecellId);
            this.selectedHomecell = { id: homecellId, name: homecellName, reports };
            this.el("selected-homecell-name").textContent = homecellName;
            this.el("selected-homecell-count").textContent = reports.length + " submitted " + (reports.length === 1 ? "report" : "reports");
            this.showLoading(false); this.el("homecell-reports-view").hidden = false;
            this.renderReportPage();
        } catch (error) {
            console.error("Homecell reports page error:", error);
            this.showError(error.message || "Unable to load Homecell reports.");
        }
    }
};
document.addEventListener("DOMContentLoaded", () => {
    HomecellReports.el("retry-button").addEventListener("click", () => HomecellReports.init());
    HomecellReports.el("report-search-input").addEventListener("input", event => {
        HomecellReports.searchTerm = event.target.value.trim(); HomecellReports.displayPage = 1; HomecellReports.renderReportPage();
    });
    HomecellReports.el("report-approval-filter").addEventListener("change", event => {
        HomecellReports.approvalFilter = event.target.value; HomecellReports.displayPage = 1; HomecellReports.renderReportPage();
    });
    HomecellReports.el("homecell-reports-view").querySelectorAll("[data-sort]").forEach(button => {
        button.addEventListener("click", () => {
            const field = button.dataset.sort;
            if (HomecellReports.sortField === field) HomecellReports.sortDirection = HomecellReports.sortDirection === "asc" ? "desc" : "asc";
            else { HomecellReports.sortField = field; HomecellReports.sortDirection = field === "date" || field === "attendance" ? "desc" : "asc"; }
            HomecellReports.displayPage = 1; HomecellReports.renderReportPage();
        });
    });
    HomecellReports.init();
});
