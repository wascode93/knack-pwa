
/* =================================
   KNACK MOBILE
   Main Application JavaScript
================================= */

document.addEventListener("DOMContentLoaded", function () {

    // Find the test button
    const testButton = document.getElementById("testButton");

    // Find the message area
    const message = document.getElementById("message");

    // Listen for button clicks
    testButton.addEventListener("click", function () {

        // Display a confirmation message
        message.textContent =
            "Congratulations! Knack Mobile is working!";

        message.classList.add("text-success");

    });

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

