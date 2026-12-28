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


    /* ==========================================
       DISPLAY HOMECELL LIST
    ========================================== */
    
   renderHomecells() {
   
       const list = this.el("homecell-list");
       const searchInput = this.el("homecell-search-input");
       const searchTerm = searchInput.value.trim().toLowerCase();
   
       // Filter Homecells by name
       const filteredHomecells = this.homecells.filter(homecell =>
           homecell.name.toLowerCase().includes(searchTerm)
       );
   
       // Calculate pagination
       const total = filteredHomecells.length;
       const totalPages = Math.ceil(total / this.displayPageSize);
   
       // Keep current page within valid range
       if (totalPages === 0) {
           this.displayPage = 1;
       } else if (this.displayPage > totalPages) {
           this.displayPage = totalPages;
       }
   
       const start = (this.displayPage - 1) * this.displayPageSize;
   
       const pageHomecells = filteredHomecells.slice(
           start,
           start + this.displayPageSize
       );
   
       list.replaceChildren();
   
       // Update result count
       const resultsCount = this.el("homecell-results-count");
   
       resultsCount.textContent = total === 0
           ? "NO HOMECELLS FOUND"
           : `SHOWING ${start + 1}–${Math.min(
               start + this.displayPageSize,
               total
           )} OF ${total} HOMECELLS`;
   
       // Empty state
       this.el("homecell-empty").hidden = total !== 0;
   
       // Generate Homecell cards
       pageHomecells.forEach(homecell => {
   
           const button = document.createElement("button");
   
           button.type = "button";
           button.className = "homecell-card";
   
					// Bootstrap Icons — Group of people
					const icon = document.createElement("span");
					
					icon.className = "homecell-card-icon";
					icon.setAttribute("aria-hidden", "true");
					icon.innerHTML = '<i class="bi bi-people-fill"></i>';
   
           // Content container
           const content = document.createElement("span");
   
           content.className = "homecell-card-content";
   
           // Homecell name
           const name = document.createElement("span");
   
           name.className = "homecell-card-name";
           name.textContent = homecell.name;
   
           // Report count subtitle
           const subtitle = document.createElement("span");
   
           subtitle.className = "homecell-card-subtitle";
           subtitle.textContent =
               `${homecell.reports.length} submitted ${
                   homecell.reports.length === 1 ? "report" : "reports"
               }`;
   
           content.append(name, subtitle);
   
           // Report count badge
           const count = document.createElement("span");
   
           count.className = "homecell-count";
           count.textContent = homecell.reports.length;
   
           // Arrow
           const arrow = document.createElement("span");
   
           arrow.className = "homecell-card-arrow";
           arrow.setAttribute("aria-hidden", "true");
           arrow.textContent = "›";
   
           button.append(icon, content, count, arrow);
   
           button.addEventListener("click", () => {
               this.openHomecell(homecell.name);
           });
   
           list.append(button);
   
       });
   
       // Update Homecell pagination
       this.renderHomecellPagination(totalPages);
   
       // Show listing
       this.el("homecell-list-view").hidden = false;
       this.el("homecell-reports-view").hidden = true;
       this.el("reports-error").hidden = true;
   
   },
	
	renderHomecellPagination(totalPages) {
	
	    const nav = this.el("homecell-pagination");
	
	    nav.replaceChildren();
	
	    // Hide pagination when only one page exists
	    if (totalPages <= 1) return;
	
	    const addButton = (
	        label,
	        page,
	        disabled,
	        active = false,
	        ariaLabel = ""
	    ) => {
	
	        const li = document.createElement("li");
	
	        li.className =
	            `page-item${disabled ? " disabled" : ""}` +
	            `${active ? " active" : ""}`;
	
	        const button = document.createElement("button");
	
	        button.type = "button";
	        button.className = "page-link";
	        button.textContent = label;
	        button.disabled = disabled;
	
	        if (ariaLabel) {
	            button.setAttribute("aria-label", ariaLabel);
	        }
	
	        button.addEventListener("click", () => {
	
	            this.displayPage = page;
	
	            this.renderHomecells();
	
	        });
	
	        li.append(button);
	        nav.append(li);
	
	    };
	
	    // Previous
	    addButton(
	        "Previous",
	        this.displayPage - 1,
	        this.displayPage === 1,
	        false,
	        "Previous page"
	    );
	
	    // Page numbers
	    for (let page = 1; page <= totalPages; page++) {
	
	        addButton(
	            String(page),
	            page,
	            false,
	            page === this.displayPage,
	            `Page ${page}`
	        );
	
	    }
	
	    // Next
	    addButton(
	        "Next",
	        this.displayPage + 1,
	        this.displayPage === totalPages,
	        false,
	        "Next page"
	    );
	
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


    /* ==========================================
       DISPLAY REPORTS
    ========================================== */

    renderReportPage() {

        const reports = [...this.selectedHomecell.reports];


        // Newest reports first
        reports.sort((a, b) => {

            const dateA =
                a.field_82_raw?.unix_timestamp || 0;

            const dateB =
                b.field_82_raw?.unix_timestamp || 0;


            return dateB - dateA;

        });


        const start =
            (this.displayPage - 1) * this.displayPageSize;


        const pageReports = reports.slice(
            start,
            start + this.displayPageSize
        );


        const tbody = this.el("reports-table-body");

        tbody.replaceChildren();


        pageReports.forEach(record => {

            const tr = document.createElement("tr");


            const values = [

                record.field_832 || "Homecell report",

                record.field_82 || "",

                this.getConnectionIdentifier(
                    record.field_118_raw,
                    record.field_118
                ),

                record.field_208 ?? 0

            ];


            values.forEach((value, index) => {

                const td = document.createElement("td");

                td.textContent = String(value);


                if (index === 3) {

                    td.className = "text-end";

                }


                tr.append(td);

            });


            // Approval status
            const approvalCell =
                document.createElement("td");


            const approved =
                record.field_131_raw === true ||
                String(record.field_131 || "").toLowerCase() === "yes";


            const status = document.createElement("span");


            status.className =
                `status-pill ${approved ? "status-yes" : "status-no"}`;


            status.textContent = approved ? "Yes" : "No";


            approvalCell.append(status);

            tr.append(approvalCell);


            tbody.append(tr);

        });


        // No reports
        if (pageReports.length === 0) {

            const tr = document.createElement("tr");

            const td = document.createElement("td");

            td.colSpan = 5;

            td.className =
                "text-center text-secondary py-4";

            td.textContent =
                "No reports found for this Homecell.";


            tr.append(td);

            tbody.append(tr);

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


    /* ==========================================
       REPORT PAGINATION
    ========================================== */

    renderPagination(totalReports) {

        const totalPages = Math.ceil(
            totalReports / this.displayPageSize
        );


        const nav = this.el("reports-pagination");

        nav.replaceChildren();


        if (totalPages <= 1) return;


        const addButton = (
            label,
            page,
            disabled,
            active = false,
            ariaLabel = ""
        ) => {

            const li = document.createElement("li");


            li.className =
                `page-item${disabled ? " disabled" : ""}` +
                `${active ? " active" : ""}`;


            const button = document.createElement("button");

            button.type = "button";

            button.className = "page-link";

            button.textContent = label;


            if (ariaLabel) {

                button.setAttribute(
                    "aria-label",
                    ariaLabel
                );

            }


            button.disabled = disabled;


            button.addEventListener("click", () => {

                this.displayPage = page;

                this.renderReportPage();

            });


            li.append(button);

            nav.append(li);

        };


        addButton(
            "Previous",
            this.displayPage - 1,
            this.displayPage === 1,
            false,
            "Previous page"
        );


        for (
            let page = 1;
            page <= totalPages;
            page += 1
        ) {

            addButton(
                String(page),
                page,
                false,
                page === this.displayPage,
                `Page ${page}`
            );

        }


        addButton(
            "Next",
            this.displayPage + 1,
            this.displayPage === totalPages,
            false,
            "Next page"
        );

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
