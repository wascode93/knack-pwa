/* Shared Knack API access for Homecells and Homecell Reports. */
const HomecellData = {
    clientId: "6b31866481b8675220354cd7",
    appId: "6888ed5c78a3cf0289eb4d70",
    apiBase: "https://api.knack.com/v1",
    homecellsObjectKey: "object_10",
    reportsObjectKey: "object_12",
    rowsPerPage: 1000,
    accessToken: null,

    async getAccessToken() {
        const savedAccessToken = sessionStorage.getItem("knack_access_token");
        const tokenExpiry = Number(sessionStorage.getItem("knack_token_expiry") || 0);
        if (savedAccessToken && tokenExpiry > Date.now() + 60000) {
            this.accessToken = savedAccessToken;
            return;
        }

        const refreshToken = sessionStorage.getItem("knack_refresh_token");
        if (!refreshToken) throw new Error("Your session has expired. Please sign in again.");

        const body = new URLSearchParams({
            grant_type: "refresh_token",
            refresh_token: refreshToken,
            client_id: this.clientId
        });
        const response = await fetch(this.apiBase + "/oauth/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: body.toString()
        });
        const result = await response.json();
        if (!response.ok || !result.access_token) {
            throw new Error(result.error_description || result.error || "Unable to refresh your Knack session.");
        }

        this.accessToken = result.access_token;
        sessionStorage.setItem("knack_access_token", result.access_token);
        if (result.refresh_token) sessionStorage.setItem("knack_refresh_token", result.refresh_token);
        sessionStorage.setItem("knack_token_expiry", Date.now() + (result.expires_in * 1000));
    },

    async fetchPage(objectKey, page, filters) {
        const url = new URL(this.apiBase + "/objects/" + objectKey + "/records");
        url.searchParams.set("page", String(page));
        url.searchParams.set("rows_per_page", String(this.rowsPerPage));
        if (filters) url.searchParams.set("filters", JSON.stringify(filters));

        const response = await fetch(url.toString(), {
            method: "GET",
            headers: {
                "Authorization": "Bearer " + this.accessToken,
                "X-Knack-Application-Id": this.appId,
                "Content-Type": "application/json"
            }
        });
        const result = await response.json();
        if (!response.ok) {
            throw new Error(result.message || result.error || "Knack returned an error (" + response.status + ").");
        }
        return result;
    },

    async fetchAllRecords(objectKey, filters) {
        const firstPage = await this.fetchPage(objectKey, 1, filters);
        const records = Array.isArray(firstPage.records) ? [...firstPage.records] : [];
        const totalPages = Number(firstPage.total_pages || 1);
        for (let page = 2; page <= totalPages; page += 1) {
            const result = await this.fetchPage(objectKey, page, filters);
            if (Array.isArray(result.records)) records.push(...result.records);
        }
        return records;
    },

    async fetchAccessibleHomecells(userId) {
        const filters = {
            match: "and",
            rules: [
                { field: "field_984", operator: "is", value: true },
                { field: "field_119", operator: "contains", value: [userId] }
            ]
        };
        return this.fetchAllRecords(this.homecellsObjectKey, filters);
    },

    async fetchHomecellReports(homecellId) {
        const filters = {
            match: "and",
            rules: [
                { field: "field_83", operator: "is", value: [homecellId] },
                { field: "field_82", operator: "is during the current", type: "year" }
            ]
        };
        return this.fetchAllRecords(this.reportsObjectKey, filters);
    },

    getConnectionIdentifier(raw, formatted) {
        if (Array.isArray(raw) && raw[0]?.identifier) return raw[0].identifier;
        return String(formatted || "").replace(/<[^>]*>/g, "").trim() || "—";
    }
};
