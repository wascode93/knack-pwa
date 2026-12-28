
/* =================================
   KNACK MOBILE
   Application Controller
================================= */

const KnackApp = {

    // OAuth configuration
    clientId: "6b31866481b8675220354cd7",

    appId: "6888ed5c78a3cf0289eb4d70",

    // Keep this exactly as registered with Knack
    redirectUri: "https://wascode93.github.io/knack-pwa",

    apiBase: "https://api.knack.com/v1",

    // Application state
    status: "loading",

    accessToken: null,


    /* =================================
       DISPLAY CONDITIONS
    ================================= */

    isLoading() {
        return this.status === "loading";
    },

    isConnected() {
        return this.status === "connected";
    },

    needsLogin() {
        return this.status === "login";
    },


    /* =================================
       DISPLAY CONTROLLER
    ================================= */

    updateDisplay() {

        document.querySelectorAll("[data-show]").forEach(section => {

            const condition = section.dataset.show;

            const match = condition.match(
                /^KnackApp\.(isLoading|isConnected|needsLogin)\(\)$/
            );

            if (!match) {
                return;
            }

            section.hidden = !this[match[1]]();

        });

    },

    setStatus(newStatus) {

        this.status = newStatus;

        this.updateDisplay();

    },


    /* =================================
       MESSAGES
    ================================= */

    setMessage(message) {

        const loadingMessage =
            document.getElementById("login-message");

        const loginError =
            document.getElementById("login-error");

        if (loadingMessage) {
            loadingMessage.textContent = message;
        }

        if (loginError) {
            loginError.textContent = message;
        }

    },


    /* =================================
       PKCE HELPERS
    ================================= */

    base64UrlEncode(bytes) {

        let binary = "";

        bytes.forEach(byte => {
            binary += String.fromCharCode(byte);
        });

        return btoa(binary)
            .replace(/\+/g, "-")
            .replace(/\//g, "_")
            .replace(/=+$/, "");

    },

    randomString(length) {

        const bytes =
            crypto.getRandomValues(new Uint8Array(length));

        return this.base64UrlEncode(bytes);

    },

    async createCodeChallenge(verifier) {

        const data = new TextEncoder().encode(verifier);

        const digest = await crypto.subtle.digest(
            "SHA-256",
            data
        );

        return this.base64UrlEncode(
            new Uint8Array(digest)
        );

    },

	/* =================================
   		USER DETAILS
	================================= */
	
	async loadUserDetails() {
	
	    try {
	
	        const response = await fetch(
	            `${this.apiBase}/live-app/${this.appId}/session`,
	            {
	                method: "GET",
	                headers: {
					    "Authorization": `Bearer ${this.accessToken}`,
					    "X-Knack-Application-Id": this.appId
					}
	            }
	        );
	
	        if (!response.ok) {
	            throw new Error("Unable to retrieve user session.");
	        }
	
	        const data = await response.json();
	
	        const userName = data.session?.user?.name?.firstName;

			const loggedInUserAccountId = data.session?.user?.id;

			// Store user ID for other PWA pages
			if (loggedInUserAccountId) {
				sessionStorage.setItem(
					"loggedInUserAccountId",
					loggedInUserAccountId
				);
			}
	
	        const welcomeHeading =
	            document.getElementById("welcome-heading");
	
	        if (welcomeHeading) {
	
	            welcomeHeading.textContent = userName
	                ? `Welcome back, ${userName}!`
	                : "Welcome back!";
	
	        }
	
	        console.log("Knack user details loaded.");
	
	    } catch (error) {
	
	        console.error("Unable to load user details:", error);
	
	        const welcomeHeading =
	            document.getElementById("welcome-heading");
	
	        if (welcomeHeading) {
	            welcomeHeading.textContent = "Welcome back!";
	        }
	
	    }
	
	},

    /* =================================
       LOGIN
    ================================= */

    async login() {

        try {

            this.setStatus("loading");

            this.setMessage("Redirecting to Knack login...");

            const verifier = this.randomString(64);

            const challenge =
                await this.createCodeChallenge(verifier);

            const state = this.randomString(32);

            sessionStorage.setItem(
                "knack_verifier",
                verifier
            );

            sessionStorage.setItem(
                "knack_state",
                state
            );

            const params = new URLSearchParams({

                client_id: this.clientId,

                redirect_uri: this.redirectUri,

                response_type: "code",

                code_challenge: challenge,

                code_challenge_method: "S256",

                state: state

            });

            window.location.href =
                this.apiBase + "/oauth/authorize?" + params.toString();

        } catch (error) {

            this.setMessage(
                "Unable to start Knack login: " + error.message
            );

            this.setStatus("login");

        }

    },


    /* =================================
       OAUTH CALLBACK
    ================================= */

    async handleCallback(code, returnedState) {

        const verifier =
            sessionStorage.getItem("knack_verifier");

        const savedState =
            sessionStorage.getItem("knack_state");

        if (!verifier || !savedState || returnedState !== savedState) {

            throw new Error("Login verification failed.");

        }

        sessionStorage.removeItem("knack_verifier");

        sessionStorage.removeItem("knack_state");

        this.setStatus("loading");

        this.setMessage("Completing Knack authentication...");

        const body = new URLSearchParams({

            grant_type: "authorization_code",

            code: code,

            redirect_uri: this.redirectUri,

            client_id: this.clientId,

            code_verifier: verifier

        });

        const response = await fetch(
            this.apiBase + "/oauth/token",
            {
                method: "POST",

                headers: {
                    "Content-Type": "application/x-www-form-urlencoded"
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

        if (!data.access_token || !data.refresh_token) {

            throw new Error(
                "Knack did not return the required tokens."
            );

        }

        this.accessToken = data.access_token;

		sessionStorage.setItem(
		    "knack_access_token",
		    data.access_token
		);
		
		sessionStorage.setItem(
		    "knack_refresh_token",
		    data.refresh_token
		);
		
		sessionStorage.setItem(
		    "knack_token_expiry",
		    Date.now() + (data.expires_in * 1000)
		);

		await this.loadUserDetails();

        this.setStatus("connected");

    },


    /* =================================
       REFRESH SESSION
    ================================= */

    async refreshSession() {

        const savedRefreshToken =
            sessionStorage.getItem("knack_refresh_token");

        // No saved session: go directly to Knack login
        if (!savedRefreshToken) {

            await this.login();

            return;

        }

        this.setStatus("loading");

        this.setMessage("Checking your session...");

        const body = new URLSearchParams({

            grant_type: "refresh_token",

            refresh_token: savedRefreshToken,

            client_id: this.clientId

        });

        const response = await fetch(
            this.apiBase + "/oauth/token",
            {
                method: "POST",

                headers: {
                    "Content-Type": "application/x-www-form-urlencoded"
                },

                body: body.toString()
            }
        );

        const data = await response.json();

        if (!response.ok) {

            const error = new Error(
                data.error_description ||
                data.error ||
                "Session expired."
            );

            error.requiresLogin =
                response.status === 400 ||
                response.status === 401 ||
                data.error === "invalid_grant";

            throw error;

        }

        if (!data.access_token || !data.refresh_token) {

            throw new Error(
                "Knack did not return the required tokens."
            );

        }

        this.accessToken = data.access_token;

		sessionStorage.setItem(
		    "knack_access_token",
		    data.access_token
		);
		
		sessionStorage.setItem(
		    "knack_refresh_token",
		    data.refresh_token
		);
		
		sessionStorage.setItem(
		    "knack_token_expiry",
		    Date.now() + (data.expires_in * 1000)
		);

		await this.loadUserDetails();

        this.setStatus("connected");

    },


    /* =================================
       APPLICATION INITIALIZATION
    ================================= */

    async init() {

        this.setStatus("loading");

        const params = new URLSearchParams(
            window.location.search
        );

        const code = params.get("code");

        const state = params.get("state");

        const oauthError = params.get("error");


        // Knack returned an OAuth error
        if (oauthError) {

            window.history.replaceState(
                {},
                document.title,
                this.redirectUri
            );

            this.setMessage(
                "Knack login failed: " + oauthError
            );

            this.setStatus("login");

            return;

        }


        // Knack returned an authorization code
        if (code) {

            window.history.replaceState(
                {},
                document.title,
                this.redirectUri
            );

            try {

                await this.handleCallback(code, state);

            } catch (error) {

                sessionStorage.removeItem("knack_refresh_token");

                this.setMessage(
                    "Authentication failed: " + error.message
                );

                this.setStatus("login");

            }

            return;

        }


        // Check an existing session or automatically log in
        try {

            await this.refreshSession();

        } catch (error) {

            if (error.requiresLogin) {

                // Invalid or expired refresh token
                sessionStorage.removeItem("knack_refresh_token");

                await this.login();

            } else {

                // Network or unexpected error
                this.setMessage(
                    "Session check failed: " + error.message
                );

                this.setStatus("login");

            }

        }

    }

};


/* =================================
   START APPLICATION
================================= */

document.addEventListener("DOMContentLoaded", function () {

    KnackApp.updateDisplay();

    KnackApp.init();

});


/* =================================
   DEVELOPMENT CACHE DISABLED
================================= */

// Unregister this PWA's service worker and clear its old app caches.
// This is temporary while the application is under active development.

if ("serviceWorker" in navigator) {
    window.addEventListener("load", async () => {
        try {
            const registrations = await navigator.serviceWorker.getRegistrations();

            await Promise.all(
                registrations
                    .filter(registration =>
                        registration.scope.includes("/knack-pwa/")
                    )
                    .map(registration => registration.unregister())
            );

            if ("caches" in window) {
                const cacheNames = await caches.keys();

                await Promise.all(
                    cacheNames
                        .filter(cacheName => cacheName.startsWith("knack-mobile-"))
                        .map(cacheName => caches.delete(cacheName))
                );
            }

            console.log("PWA service worker and application caches disabled for development.");
        } catch (error) {
            console.error("Could not disable PWA caching:", error);
        }
    });
}
