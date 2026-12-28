/* ==========================================
   KNACK MOBILE — HOMECELL REPORTS PAGE

   Uses the existing OAuth refresh token stored
   by the main app in sessionStorage.
========================================== */

const HomecellReports = {

    clientId: "6b31866481b8675220354cd7",

    appId: "6888ed5c78a3cf0289eb4d70",

    redirectUri: "https://wascode93.github.io/knack-pwa",

    apiBase: "https://api.knack.com/v1",

    objectKey: "object_12",

    rowsPerPage: 1000,

    displayPageSize: 10,

    // Application state
    accessToken: null,

    allReports: [],

    homecells: [],

    selectedHomecell: null,

    displayPage: 1,

    loggedInUserAccountId: null,

    /* ==========================================
       ELEMENT HELPER
    ========================================== */

    el(id) {

        return document.getElementById(id);

    },


    /* ==========================================
       LOADING AND ERROR DISPLAY
    ========================================== */

    showLoading(show) {

        this.el("reports-loading").hidden = !show;

    },


    showError(message) {

        this.showLoading(false);

        this.el("reports-error-text").textContent = message;

        this.el("reports-error").hidden = false;

        this.el("homecell-list-view").hidden = true;

        this.el("homecell-reports-view").hidden = true;

    },


    /* ==========================================
       AUTHENTICATION
    ========================================== */

    async getAccessToken() {

       const savedAccessToken = sessionStorage.getItem("knack_access_token");
       const tokenExpiry = Number(sessionStorage.getItem("knack_token_expiry") || 0);
   
       // Reuse existing access token if still valid
       if (
           savedAccessToken &&
           tokenExpiry > Date.now() + 60000
       ) {
   
           this.accessToken = savedAccessToken;
           console.log("Reusing existing Knack access token.");
           return;
       }
   
   
       // Otherwise refresh the access token
       const refreshToken =
           sessionStorage.getItem("knack_refresh_token");
   
       if (!refreshToken) {
           throw new Error(
               "Your session has expired. Please sign in again."
           );
       }
   
       const body = new URLSearchParams({
           grant_type: "refresh_token",
           refresh_token: refreshToken,
           client_id: this.clientId
       });
   
       const response = await fetch(
           `${this.apiBase}/oauth/token`,
           {
               method: "POST",
               headers: {
                   "Content-Type": "application/x-www-form-urlencoded"
               },
               body: body.toString()
           }
       );
   
       const data = await response.json();
   
       if (!response.ok || !data.access_token) {
           throw new Error(
               data.error_description ||
               data.error ||
               "Unable to refresh your Knack session."
           );
       }
   
       this.accessToken = data.access_token;
   
       sessionStorage.setItem(
           "knack_access_token",
           data.access_token
       );
   
       if (data.refresh_token) {
           sessionStorage.setItem(
               "knack_refresh_token",
               data.refresh_token
           );
       }
   
       sessionStorage.setItem(
           "knack_token_expiry",
           Date.now() + (data.expires_in * 1000)
       );
   },

    /* ==========================================
       FETCH ONE API PAGE
    ========================================== */

    async fetchPage(page) {

        const url = new URL(
            `${this.apiBase}/objects/${this.objectKey}/records`
        );


        url.searchParams.set(
            "page",
            String(page)
        );


        url.searchParams.set(
            "rows_per_page",
            String(this.rowsPerPage)
        );


        const response = await fetch(
            url.toString(),
            {

                method: "GET",

                headers: {

                    "Authorization": `Bearer ${this.accessToken}`,

                    "X-Knack-Application-Id": this.appId,

                    "Content-Type": "application/json"

                }

            }
        );


        const data = await response.json();


        if (!response.ok) {

            throw new Error(
                data.message ||
                data.error ||
                `Knack returned an error (${response.status}).`
            );

        }


        return data;

    },


    /* ==========================================
       FETCH ALL REPORTS

       Uses total_pages returned by Knack.
       Does not assume a fixed number of pages.
    ========================================== */

    async fetchAllReports() {

        const firstPage = await this.fetchPage(1);


        const records = Array.isArray(firstPage.records)
            ? [...firstPage.records]
            : [];


        const totalPages = Number(
            firstPage.total_pages || 1
        );


        for (
            let page = 2;
            page <= totalPages;
            page += 1
        ) {

            const result = await this.fetchPage(page);


            if (Array.isArray(result.records)) {

                records.push(...result.records);

            }

        }


        return records;

    },


    /* ==========================================
       GET HOMECELL NAME
    ========================================== */

    getHomecellName(record) {

        const raw = record.field_83_raw;


        if (
            Array.isArray(raw) &&
            raw[0] &&
            raw[0].identifier
        ) {

            return String(raw[0].identifier).trim();

        }


        // Fallback to formatted field
        const formatted = String(
            record.field_83 || ""
        )
            .replace(/<[^>]*>/g, "")
            .trim();


        return formatted || "Unassigned Homecell";

    },


    /* ==========================================
       GROUP REPORTS BY HOMECELL
    ========================================== */

    buildHomecells() {

        const groups = new Map();


        this.allReports.forEach(record => {

            const name = this.getHomecellName(record);


            if (!groups.has(name)) {

                groups.set(name, []);

            }


            groups.get(name).push(record);

        });


        this.homecells = [...groups.entries()]

            .map(([name, reports]) => ({

                name,

                reports

            }))

            .sort((a, b) =>
                a.name.localeCompare(b.name)
            );

    },


    /* DISPLAY HOMECELL LIST */

    renderHomecells() {
        const list = this.el("homecell-list");
        const term = this.el("homecell-search-input").value.trim().toLowerCase();
        const filtered = this.homecells.filter(item => item.name.toLowerCase().includes(term));
        const total = filtered.length;
        const pages = Math.ceil(total / this.displayPageSize);

        if (pages === 0) this.displayPage = 1;
        else if (this.displayPage > pages) this.displayPage = pages;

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
            card.addEventListener("click", () => this.openHomecell(homecell.name));
            list.append(card);
        });

        this.renderHomecellPagination(pages);
        this.el("homecell-list-view").hidden = false;
        this.el("homecell-reports-view").hidden = true;
        this.el("reports-error").hidden = true;
    },

    renderHomecellPagination(totalPages) {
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


    /* ==========================================
       OPEN INDIVIDUAL HOMECELL
    ========================================== */

    openHomecell(name) {

        this.selectedHomecell =
            this.homecells.find(item => item.name === name) || null;


        if (!this.selectedHomecell) return;


        this.displayPage = 1;


        this.el("selected-homecell-name").textContent =
            this.selectedHomecell.name;


        const total = this.selectedHomecell.reports.length;


        this.el("selected-homecell-count").textContent =
            `${total} submitted ${total === 1 ? "report" : "reports"}`;


        this.el("homecell-list-view").hidden = true;

        this.el("homecell-reports-view").hidden = false;


        this.renderReportPage();

    },


    /* DISPLAY REPORTS */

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
                    this.getConnectionIdentifier(record.field_118_raw, record.field_118);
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


    /* ==========================================
       GET CONNECTION IDENTIFIER
    ========================================== */

    getConnectionIdentifier(raw, formatted) {

        if (
            Array.isArray(raw) &&
            raw[0]?.identifier
        ) {

            return raw[0].identifier;

        }


        return String(formatted || "")
            .replace(/<[^>]*>/g, "")
            .trim() || "—";

    },


    /* REPORT PAGINATION */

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


    /* ==========================================
       INITIALIZE PAGE
    ========================================== */

    async init() {

        this.showLoading(true);

        this.el("reports-error").hidden = true;


        try {

            // Refresh the existing Knack session
            await this.getAccessToken();

            this.loggedInUserAccountId =
                sessionStorage.getItem("loggedInUserAccountId");

            // Retrieve every report page
            this.allReports = await this.fetchAllReports();

            // Group reports by Homecell
            this.buildHomecells();

            this.showLoading(false);

            if (this.homecells.length === 0) {
                this.showError(
                    "No Homecell reports were found."
                );
                return;
            }

            this.renderHomecells();

        } catch (error) {

            console.error(
                "Homecell reports error:",
                error
            );


            this.showError(
                error.message ||
                "Unable to load Homecell reports."
            );

        }

    }

};


/* ==========================================
   PAGE EVENT LISTENERS
========================================== */

document.addEventListener("DOMContentLoaded", () => {


    // Back to Homecells
    HomecellReports
        .el("back-to-homecells")
        .addEventListener("click", () => {

            HomecellReports.selectedHomecell = null;
			   HomecellReports.displayPage = 1;

            HomecellReports
                .el("homecell-reports-view").hidden = true;

            HomecellReports
                .el("homecell-list-view").hidden = false;

        });


    // Retry loading reports
    HomecellReports
        .el("retry-button")
        .addEventListener("click", () => {

            HomecellReports.init();

        });


    // Search Homecells
    HomecellReports
        .el("homecell-search-input")
        .addEventListener("input", () => {

            HomecellReports.displayPage = 1;

            HomecellReports.renderHomecells();

        });

    // Start the page
    HomecellReports.init();

});
