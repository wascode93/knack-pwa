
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
