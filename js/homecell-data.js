/* Shared Homecell report data and Knack API access. */
const HomecellData = {
    clientId: "6b31866481b8675220354cd7",
    appId: "6888ed5c78a3cf0289eb4d70",
    apiBase: "https://api.knack.com/v1",
    objectKey: "object_12",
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
        const data = await response.json();
        if (!response.ok || !data.access_token) {
            throw new Error(data.error_description || data.error || "Unable to refresh your Knack session.");
        }

        this.accessToken = data.access_token;
        sessionStorage.setItem("knack_access_token", data.access_token);
        if (data.refresh_token) sessionStorage.setItem("knack_refresh_token", data.refresh_token);
        sessionStorage.setItem("knack_token_expiry", Date.now() + (data.expires_in * 1000));
    },

    async fetchPage(page) {
        const url = new URL(this.apiBase + "/objects/" + this.objectKey + "/records");
        url.searchParams.set("page", String(page));
        url.searchParams.set("rows_per_page", String(this.rowsPerPage));
        const response = await fetch(url.toString(), {
            method: "GET",
            headers: {
                "Authorization": "Bearer " + this.accessToken,
                "X-Knack-Application-Id": this.appId,
                "Content-Type": "application/json"
            }
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || data.error || "Knack returned an error (" + response.status + ").");
        return data;
    },

    async fetchAllReports() {
        const firstPage = await this.fetchPage(1);
        const records = Array.isArray(firstPage.records) ? [...firstPage.records] : [];
        const totalPages = Number(firstPage.total_pages || 1);
        for (let page = 2; page <= totalPages; page += 1) {
            const result = await this.fetchPage(page);
            if (Array.isArray(result.records)) records.push(...result.records);
        }
        return records;
    },

    getHomecellName(record) {
        const raw = record.field_83_raw;
        if (Array.isArray(raw) && raw[0] && raw[0].identifier) {
            return String(raw[0].identifier).trim();
        }
        const formatted = String(record.field_83 || "").replace(/<[^>]*>/g, "").trim();
        return formatted || "Unassigned Homecell";
    },

    buildHomecells(records) {
        const groups = new Map();
        records.forEach(record => {
            const name = this.getHomecellName(record);
            if (!groups.has(name)) groups.set(name, []);
            groups.get(name).push(record);
        });
        return [...groups.entries()]
            .map(([name, reports]) => ({ name, reports }))
            .sort((a, b) => a.name.localeCompare(b.name));
    },

    getConnectionIdentifier(raw, formatted) {
        if (Array.isArray(raw) && raw[0]?.identifier) return raw[0].identifier;
        return String(formatted || "").replace(/<[^>]*>/g, "").trim() || "—";
    }
};
