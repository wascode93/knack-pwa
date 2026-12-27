
/* =================================
   KNACK MOBILE
   Main Application JavaScript
================================= */

document.addEventListener("DOMContentLoaded", function () {

    // =================================
    // 1. KNACK CONFIGURATION
    // =================================

    const KNACK_APP_ID = "YOUR_KNACK_APPLICATION_ID";

    const KNACK_CLIENT_ID = "YOUR_OAUTH_CLIENT_ID";

    // Must exactly match the URI registered with Knack
    const REDIRECT_URI =
        "https://YOUR-USERNAME.github.io/knack-pwa/";

    const API_BASE = "https://api.knack.com/v1";

    // Temporary example object and fields
    // We will replace these with your actual values later.

    const OBJECT_KEY = "object_1";

    const FIELDS = [
        { key: "field_1", label: "Name" },
        { key: "field_2", label: "Email" }
    ];


    // =================================
    // 2. PAGE ELEMENTS
    // =================================

    const testButton =
        document.getElementById("testButton");

    const message =
        document.getElementById("message");

    const loginSection =
        document.getElementById("login-section");

    const appSection =
        document.getElementById("app-section");

    const loginButton =
        document.getElementById("login-button");

    const logoutButton =
        document.getElementById("logout-button");

    const loadRecordsButton =
        document.getElementById("load-records-button");

    const status =
        document.getElementById("status");


    // =================================
    // 3. SESSION VARIABLES
    // =================================

    let accessToken = null;
    let refreshToken = null;
    let refreshTimer = null;


    // =================================
    // 4. MESSAGE FUNCTION
    // =================================

    function showMessage(text, type = "info") {

        message.textContent = text;

        message.className = "alert alert-" + type;

        message.classList.remove("d-none");

    }


    // =================================
    // 5. ORIGINAL TEST BUTTON
    // =================================

    if (testButton) {

        testButton.addEventListener("click", function () {

            showMessage(
                "Congratulations! Knack Mobile is working!",
                "success"
            );

        });

    }


    // =================================
    // 6. PKCE HELPER FUNCTIONS
    // =================================

    function base64UrlEncode(bytes) {

        let binary = "";

        bytes.forEach(function (byte) {

            binary += String.fromCharCode(byte);

        });

        return btoa(binary)
            .replace(/\+/g, "-")
            .replace(/\//g, "_")
            .replace(/=+$/, "");

    }


    function randomString(length) {

        const bytes = crypto.getRandomValues(
            new Uint8Array(length)
        );

        return base64UrlEncode(bytes);

    }


    async function createCodeChallenge(verifier) {

        const data = new TextEncoder().encode(verifier);

        const digest = await crypto.subtle.digest(
            "SHA-256",
            data
        );

        return base64UrlEncode(
            new Uint8Array(digest)
        );

    }


    // =================================
    // 7. START KNACK LOGIN
    // =================================

    async function login() {

        try {

            showMessage(
                "Preparing secure Knack login...",
                "info"
            );

            const verifier = randomString(64);

            const challenge =
                await createCodeChallenge(verifier);

            const state = randomString(32);

            // Save temporary PKCE values for the callback
            sessionStorage.setItem(
                "knack_verifier",
                verifier
            );

            sessionStorage.setItem(
                "knack_state",
                state
            );

            const params = new URLSearchParams({

                client_id: KNACK_CLIENT_ID,

                redirect_uri: REDIRECT_URI,

                response_type: "code",

                code_challenge: challenge,

                code_challenge_method: "S256",

                state: state

            });

            // Redirect user to Knack's login page
            window.location.href =
                API_BASE + "/oauth/authorize?" +
                params.toString();

        } catch (error) {

            showMessage(
                "Login could not start: " + error.message,
                "danger"
            );

        }

    }


    // =================================
    // 8. HANDLE KNACK LOGIN CALLBACK
    // =================================

    async function handleCallback() {

        const params = new URLSearchParams(
            window.location.search
        );

        const code = params.get("code");

        const returnedState = params.get("state");

        const oauthError = params.get("error");

        if (oauthError) {

            window.history.replaceState(
                {},
                document.title,
                REDIRECT_URI
            );

            showMessage(
                "Knack login failed: " + oauthError,
                "danger"
            );

            return;

        }

        // No authorization code means this isn't a callback
        if (!code) return;

        const savedState =
            sessionStorage.getItem("knack_state");

        const verifier =
            sessionStorage.getItem("knack_verifier");

        // Remove the authorization code from the address bar
        window.history.replaceState(
            {},
            document.title,
            REDIRECT_URI
        );

        // Verify the callback
        if (
            !savedState ||
            returnedState !== savedState ||
            !verifier
        ) {

            sessionStorage.removeItem("knack_state");
            sessionStorage.removeItem("knack_verifier");

            showMessage(
                "Login verification failed. Please try again.",
                "danger"
            );

            return;

        }

        sessionStorage.removeItem("knack_state");
        sessionStorage.removeItem("knack_verifier");

        try {

            showMessage(
                "Completing Knack login...",
                "info"
            );

            const body = new URLSearchParams({

                grant_type: "authorization_code",

                code: code,

                redirect_uri: REDIRECT_URI,

                client_id: KNACK_CLIENT_ID,

                code_verifier: verifier

            });

            const response = await fetch(
                API_BASE + "/oauth/token",
                {
                    method: "POST",

                    headers: {
                        "Content-Type":
                            "application/x-www-form-urlencoded"
                    },

                    body: body.toString()
                }
            );

            const data = await response.json();

            if (!response.ok) {

                throw new Error(
                    data.error_description ||
                    data.error ||
                    "Token exchange failed"
                );

            }

            // Keep tokens in memory only
            accessToken = data.access_token;
            refreshToken = data.refresh_token;

            showApp();

            scheduleTokenRefresh(
                data.expires_in || 3600
            );

            showMessage(
                "Successfully signed in to Knack!",
                "success"
            );

        } catch (error) {

            showMessage(
                "Login error: " + error.message,
                "danger"
            );

        }

    }


    // =================================
    // 9. SHOW AND HIDE APPLICATION
    // =================================

    function showApp() {

        loginSection.hidden = true;

        appSection.hidden = false;

    }


    function showLogin() {

        loginSection.hidden = false;

        appSection.hidden = true;

    }


    // =================================
    // 10. REFRESH ACCESS TOKEN
    // =================================

    function scheduleTokenRefresh(expiresIn) {

        clearTimeout(refreshTimer);

        // Refresh five minutes before expiry
        const delay = Math.max(
            1000,
            (expiresIn - 300) * 1000
        );

        refreshTimer = setTimeout(
            refreshAccessToken,
            delay
        );

    }


    async function refreshAccessToken() {

        if (!refreshToken) return;

        try {

            const body = new URLSearchParams({

                grant_type: "refresh_token",

                refresh_token: refreshToken,

                client_id: KNACK_CLIENT_ID

            });

            const response = await fetch(
                API_BASE + "/oauth/token",
                {
                    method: "POST",

                    headers: {
                        "Content-Type":
                            "application/x-www-form-urlencoded"
                    },

                    body: body.toString()
                }
            );

            const data = await response.json();

            if (!response.ok) {

                throw new Error(
                    data.error || "Token refresh failed"
                );

            }

            // Knack rotates both tokens
            accessToken = data.access_token;

            refreshToken = data.refresh_token;

            scheduleTokenRefresh(
                data.expires_in || 3600
            );

        } catch (error) {

            clearTimeout(refreshTimer);

            accessToken = null;

            refreshToken = null;

            showLogin();

            showMessage(
                "Your session expired. Please sign in again.",
                "warning"
            );

        }

    }


    // =================================
    // 11. FETCH KNACK RECORDS
    // =================================

    async function loadRecords() {

        if (!accessToken) {

            showMessage(
                "Please sign in before loading records.",
                "warning"
            );

            return;

        }

        try {

            status.textContent = "Loading records...";

            loadRecordsButton.disabled = true;

            const response = await fetch(
                API_BASE +
                "/objects/" +
                OBJECT_KEY +
                "/records",
                {
                    method: "GET",

                    headers: {

                        "Authorization":
                            "Bearer " + accessToken,

                        "X-Knack-Application-Id":
                            KNACK_APP_ID

                    }
                }
            );

            const data = await response.json();

            if (!response.ok) {

                throw new Error(
                    data.error || "Could not load records"
                );

            }

            const records = data.records || [];

            displayRecords(records);

            status.textContent =
                records.length + " records loaded.";

        } catch (error) {

            status.textContent =
                "Error loading records: " + error.message;

        } finally {

            loadRecordsButton.disabled = false;

        }

    }


    // =================================
    // 12. DISPLAY RECORDS IN TABLE
    // =================================

    function displayRecords(records) {

        const table =
            document.getElementById("records-table");

        const thead = table.querySelector("thead");

        const tbody = table.querySelector("tbody");

        thead.replaceChildren();

        tbody.replaceChildren();

        // Create table headings
        const headerRow = document.createElement("tr");

        FIELDS.forEach(function (field) {

            const th = document.createElement("th");

            th.textContent = field.label;

            headerRow.appendChild(th);

        });

        thead.appendChild(headerRow);

        // Create table rows
        records.forEach(function (record) {

            const row = document.createElement("tr");

            FIELDS.forEach(function (field) {

                const td = document.createElement("td");

                const value = record[field.key];

                if (Array.isArray(value)) {

                    td.textContent = value.map(function (item) {

                        return typeof item === "object"
                            ? item.identifier || item.name || ""
                            : item;

                    }).join(", ");

                } else if (value == null) {

                    td.textContent = "";

                } else if (typeof value === "object") {

                    td.textContent = JSON.stringify(value);

                } else {

                    td.textContent = String(value);

                }

                row.appendChild(td);

            });

            tbody.appendChild(row);

        });

    }


    // =================================
    // 13. LOG OUT
    // =================================

    async function logout() {

        clearTimeout(refreshTimer);

        const token = accessToken;

        accessToken = null;

        refreshToken = null;

        showLogin();

        showMessage(
            "You have logged out.",
            "success"
        );

        if (token) {

            const body = new URLSearchParams({

                token: token,

                client_id: KNACK_CLIENT_ID

            });

            try {

                await fetch(
                    API_BASE + "/oauth/revoke",
                    {
                        method: "POST",

                        headers: {
                            "Content-Type":
                                "application/x-www-form-urlencoded"
                        },

                        body: body.toString()
                    }
                );

            } catch (error) {

                console.error(
                    "Token revocation failed:",
                    error
                );

            }

        }

    }


    // =================================
    // 14. BUTTON EVENTS
    // =================================

    if (loginButton) {

        loginButton.addEventListener(
            "click",
            login
        );

    }

    if (logoutButton) {

        logoutButton.addEventListener(
            "click",
            logout
        );

    }

    if (loadRecordsButton) {

        loadRecordsButton.addEventListener(
            "click",
            loadRecords
        );

    }


    // =================================
    // 15. CHECK FOR KNACK CALLBACK
    // =================================

    handleCallback();


});


// =================================
// REGISTER SERVICE WORKER
// =================================

if ("serviceWorker" in navigator) {

    window.addEventListener("load", function () {

        navigator.serviceWorker.register("./service-worker.js")

            .then(function (registration) {

                console.log(
                    "Service Worker registered successfully:",
                    registration.scope
                );

            })

            .catch(function (error) {

                console.error(
                    "Service Worker registration failed:",
                    error
                );

            });

    });

}
