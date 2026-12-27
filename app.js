
/* =================================
   KNACK MOBILE
   Authentication Only
================================= */

document.addEventListener("DOMContentLoaded", function () {

    // =================================
    // KNACK CONFIGURATION
    // =================================

    const KNACK_APP_ID = "YOUR_KNACK_APPLICATION_ID";

    const KNACK_CLIENT_ID = "YOUR_OAUTH_CLIENT_ID";

    const REDIRECT_URI =
        "https://YOUR-USERNAME.github.io/knack-pwa/";

    const API_BASE = "https://api.knack.com/v1";


    // =================================
    // PAGE ELEMENTS
    // =================================

    const loginButton =
        document.getElementById("login-button");

    const loginMessage =
        document.getElementById("login-message");


    // =================================
    // SESSION
    // =================================

    let accessToken = null;


    // =================================
    // MESSAGE
    // =================================

    function showMessage(text, type = "info") {

        loginMessage.textContent = text;

        loginMessage.className =
            "mt-3 text-center text-" + type;

    }


    // =================================
    // PKCE HELPERS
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
    // START LOGIN
    // =================================

    async function login() {

        try {

            loginButton.disabled = true;

            showMessage("Preparing secure login...");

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

            showMessage(
                "Unable to start login: " + error.message,
                "danger"
            );

            loginButton.disabled = false;

        }

    }


    // =================================
    // HANDLE KNACK CALLBACK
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

        if (!code) return;

        const savedState =
            sessionStorage.getItem("knack_state");

        const verifier =
            sessionStorage.getItem("knack_verifier");

        window.history.replaceState(
            {},
            document.title,
            REDIRECT_URI
        );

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

            showMessage("Completing Knack login...");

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

            accessToken = data.access_token;

            showMessage(
                "Successfully signed in to Knack!",
                "success"
            );

            console.log(
                "Knack authentication successful."
            );

            // Access token is available in memory
            // We will use it to fetch records in the next step.

        } catch (error) {

            showMessage(
                "Login error: " + error.message,
                "danger"
            );

        } finally {

            loginButton.disabled = false;

        }

    }


    // =================================
    // BUTTON EVENT
    // =================================

    loginButton.addEventListener(
        "click",
        login
    );


    // =================================
    // CHECK FOR LOGIN CALLBACK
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
