
/* =================================
   KNACK MOBILE
   Authentication Only
================================= */

document.addEventListener("DOMContentLoaded", function () {

    // =================================
    // 1. KNACK CONFIGURATION
    // =================================

    const KNACK_CLIENT_ID =
        "6b3179d9de37c2f05ea032af";

    // Replace with your actual GitHub Pages URL
    const REDIRECT_URI =
        "https://YOUR-USERNAME.github.io/knack-pwa/";

    const API_BASE =
        "https://api.knack.com/v1";


    // =================================
    // 2. PAGE ELEMENTS
    // =================================

    const loginButton =
        document.getElementById("login-button");

    const loginMessage =
        document.getElementById("login-message");


    // Access token available for future API calls
    let accessToken = null;


    // =================================
    // 3. MESSAGE FUNCTION
    // =================================

    function showMessage(text, type = "info") {

        loginMessage.textContent = text;

        loginMessage.className =
            "mt-3 text-center text-" + type;

    }


    // =================================
    // 4. PKCE FUNCTIONS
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
    // 5. START LOGIN
    // =================================

    async function login() {

        try {

            loginButton.disabled = true;

            showMessage("Redirecting to Knack...", "info");

            const verifier = randomString(64);

            const challenge =
                await createCodeChallenge(verifier);

            const state = randomString(32);

            // Store temporary authentication values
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

            // Redirect to Knack authentication
            window.location.href =
                API_BASE + "/oauth/authorize?" +
                params.toString();

        } catch (error) {

            showMessage(
                "Unable to start login: " + error.message,
                "danger"
            );

            loginButton.disabled = false;

        }

    }


    // =================================
    // 6. HANDLE LOGIN CALLBACK
    // =================================

    async function handleCallback() {

        const params = new URLSearchParams(
            window.location.search
        );

        const code = params.get("code");

        const returnedState = params.get("state");

        const oauthError = params.get("error");

        // Check for authentication errors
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

        // No authorization code means no callback
        if (!code) return;

        const savedState =
            sessionStorage.getItem("knack_state");

        const verifier =
            sessionStorage.getItem("knack_verifier");

        // Remove code from browser address
        window.history.replaceState(
            {},
            document.title,
            REDIRECT_URI
        );

        // Validate OAuth state
        if (
            !verifier ||
            !savedState ||
            returnedState !== savedState
        ) {

            sessionStorage.removeItem("knack_verifier");

            sessionStorage.removeItem("knack_state");

            showMessage(
                "Login verification failed. Please try again.",
                "danger"
            );

            return;

        }

        sessionStorage.removeItem("knack_verifier");

        sessionStorage.removeItem("knack_state");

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

            // Save access token in memory
            accessToken = data.access_token;

            showMessage(
                "Successfully signed in to Knack!",
                "success"
            );

            console.log(
                "Knack authentication successful."
            );

            // Access token is ready for future API calls.

        } catch (error) {

            showMessage(
                "Login error: " + error.message,
                "danger"
            );

        }

    }


    // =================================
    // 7. LOGIN BUTTON
    // =================================

    loginButton.addEventListener(
        "click",
        login
    );


    // =================================
    // 8. CHECK FOR LOGIN CALLBACK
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
