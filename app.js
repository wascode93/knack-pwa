
/* =================================
   KNACK MOBILE
   Automatic Authentication
================================= */

const KnackApp = {

    status: "loading",

    isLoading() {
        return this.status === "loading";
    },

    isConnected() {
        return this.status === "connected";
    },

    needsLogin() {
        return this.status === "login";
    },

    updateDisplay() {

        document.querySelectorAll("[data-show]").forEach(section => {

            const condition = section.dataset.show;

            section.hidden = !this[condition
                .replace("()", "")
                .replace("KnackApp.", "")]();

        });

    },

    setStatus(newStatus) {
        this.status = newStatus;
        this.updateDisplay();
    }

};

document.addEventListener("DOMContentLoaded", async function () {

    // =================================
    // 1. KNACK CONFIGURATION
    // =================================

    const KNACK_CLIENT_ID =
        "6b31866481b8675220354cd7";

    const REDIRECT_URI =
        "https://wascode93.github.io/knack-pwa";

    const API_BASE =
        "https://api.knack.com/v1";


    // =================================
    // 2. PAGE ELEMENTS
    // =================================

    const loadingSection =
        document.getElementById("loading-section");

    const homeSection =
        document.getElementById("home-section");

    const loginMessage =
        document.getElementById("login-message");


    // =================================
    // 3. SESSION
    // =================================

    let accessToken = null;


    // =================================
    // 4. PAGE DISPLAY
    // =================================

    function showLoading(message) {

        loadingSection.hidden = false;
        homeSection.hidden = true;

        loginMessage.textContent = message;

    }


    function showHome() {

        loadingSection.hidden = true;
        homeSection.hidden = false;

    }


    // =================================
    // 5. PKCE HELPERS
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
    // 6. START KNACK LOGIN
    // =================================

    async function login() {

        try {

            showLoading("Redirecting to Knack login...");

            const verifier = randomString(64);

            const challenge =
                await createCodeChallenge(verifier);

            const state = randomString(32);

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

            window.location.href =
                API_BASE + "/oauth/authorize?" +
                params.toString();

        } catch (error) {

            showLoading(
                "Unable to start login: " + error.message
            );

        }

    }


    // =================================
    // 7. HANDLE AUTHORIZATION CALLBACK
    // =================================

    async function handleCallback(code, state) {

        const verifier =
            sessionStorage.getItem("knack_verifier");

        const savedState =
            sessionStorage.getItem("knack_state");

        if (
            !verifier ||
            !savedState ||
            state !== savedState
        ) {

            throw new Error(
                "Login verification failed."
            );

        }

        sessionStorage.removeItem("knack_verifier");
        sessionStorage.removeItem("knack_state");

        showLoading("Completing Knack authentication...");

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
                "Authentication failed."
            );

        }

        // Save tokens
        accessToken = data.access_token;

        sessionStorage.setItem(
            "knack_refresh_token",
            data.refresh_token
        );

        showHome();

        console.log("Knack authentication successful.");

    }


    // =================================
    // 8. CHECK EXISTING SESSION
    // =================================

    async function checkSession() {

        const savedRefreshToken =
            sessionStorage.getItem("knack_refresh_token");

        // No saved session - start login
        if (!savedRefreshToken) {

            await login();

            return;

        }

        showLoading("Checking your session...");

        try {

            const body = new URLSearchParams({

                grant_type: "refresh_token",

                refresh_token: savedRefreshToken,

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
                    data.error_description ||
                    data.error ||
                    "Session expired."
                );

            }

            // Update rotated tokens
            accessToken = data.access_token;

            sessionStorage.setItem(
                "knack_refresh_token",
                data.refresh_token
            );

            showHome();

        } catch (error) {

            sessionStorage.removeItem(
                "knack_refresh_token"
            );

            await login();

        }

    }


    // =================================
    // 9. INITIALISE APPLICATION
    // =================================

    async function initialize() {

        const params = new URLSearchParams(
            window.location.search
        );

        const code = params.get("code");

        const state = params.get("state");

        const oauthError = params.get("error");

        // Handle OAuth error
        if (oauthError) {

            window.history.replaceState(
                {},
                document.title,
                REDIRECT_URI
            );

            showLoading(
                "Knack login failed: " + oauthError
            );

            return;

        }

        // Handle successful login redirect
        if (code) {

            window.history.replaceState(
                {},
                document.title,
                REDIRECT_URI
            );

            try {

                await handleCallback(code, state);

            } catch (error) {

                sessionStorage.removeItem(
                    "knack_refresh_token"
                );

                showLoading(
                    "Authentication failed: " + error.message
                );

            }

            return;

        }

        // Check existing session
        await checkSession();

    }


    // =================================
    // 10. START APPLICATION
    // =================================

    initialize();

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
