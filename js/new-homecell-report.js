/* Guided creation of one Homecell Report record in Knack object_12. */

const NewHomecellReport = {
    step: 0,
    homecells: [],

    steps: [
        "Report details",
        "Ice Breaker",
        "Worship",
        "Word",
        "Works",
        "Other information",
        "Review"
    ],

    el(id) {
        return document.getElementById(id);
    },

    value(id) {
        return this.el(id).value.trim();
    },

    cleanField(value) {
        return String(value || "")
            .replace(/<[^>]*>/g, "")
            .replace(/&nbsp;/g, " ")
            .trim() || "—";
    },

    connectionField(record, fieldId) {
        return HomecellData.getConnectionIdentifier(
            record[fieldId + "_raw"],
            record[fieldId]
        );
    },

    connectionRecordIds(record, fieldId) {
        const rawValue = record[fieldId + "_raw"];

        if (!Array.isArray(rawValue)) {
            return [];
        }

        return rawValue
            .map(connection => connection.id)
            .filter(Boolean);
    },

    defaultSunday() {
        const date = new Date();
        date.setHours(12, 0, 0, 0);
        date.setDate(date.getDate() - date.getDay());

        return [
            date.getFullYear(),
            String(date.getMonth() + 1).padStart(2, "0"),
            String(date.getDate()).padStart(2, "0")
        ].join("-");
    },

    showError(message) {
        this.el("new-report-loading").hidden = true;
        this.el("new-report-error-text").textContent = message;
        this.el("new-report-error").hidden = false;
    },

    validate() {
        let isValid = true;

        if (this.step === 0) {
            isValid = Boolean(
                this.value("report-date") &&
                this.value("report-homecell")
            );
        }

        if (this.step >= 1 && this.step <= 4) {
            const fieldIds = [
                "report-ice-breaker",
                "report-worship",
                "report-word",
                "report-works"
            ];

            isValid = Boolean(this.value(fieldIds[this.step - 1]));
        }

        const validation = this.el("new-report-validation");

        validation.textContent = isValid
            ? ""
            : this.step === 0
                ? "Please choose a date and a Homecell before continuing."
                : "Please complete this section before continuing.";

        validation.hidden = isValid;

        return isValid;
    },

    render() {
        this.el("homecell-report-form")
            .querySelectorAll("[data-step]")
            .forEach(section => {
                section.hidden = Number(section.dataset.step) !== this.step;
            });

        this.el("new-report-step-count").textContent =
            "Step " + (this.step + 1) + " of 7";

        this.el("new-report-step-name").textContent = this.steps[this.step];

        this.el("new-report-progress-bar").style.width =
            ((this.step + 1) / 7 * 100) + "%";

        this.el("new-report-back").hidden = this.step === 0;
        this.el("new-report-next").hidden = this.step === 6;
        this.el("new-report-submit").hidden = this.step !== 6;
        this.el("new-report-validation").hidden = true;

        if (this.step === 6) {
            this.buildReview();
        }
    },

    buildReview() {
        const selectedHomecell = this.homecells.find(
            homecell => homecell.id === this.value("report-homecell")
        );

        const rows = [
            ["Homecell Date", this.value("report-date")],
            ["Homecell", selectedHomecell?.name || ""],
            ["Ice Breaker", this.value("report-ice-breaker")],
            ["Worship", this.value("report-worship")],
            ["Word", this.value("report-word")],
            ["Works", this.value("report-works")],
            [
                "Any other important information?",
                this.value("report-notes") || "Not provided"
            ]
        ];

        const review = this.el("new-report-review");
        review.replaceChildren();

        rows.forEach(([label, value]) => {
            const term = document.createElement("dt");
            const description = document.createElement("dd");

            term.textContent = label;
            description.textContent = value;

            review.append(term, description);
        });
    },

    next() {
        if (!this.validate()) {
            return;
        }

        this.step = Math.min(6, this.step + 1);
        this.render();

        window.scrollTo({ top: 0, behavior: "smooth" });
    },

    back() {
        this.step = Math.max(0, this.step - 1);
        this.render();

        window.scrollTo({ top: 0, behavior: "smooth" });
    },

    async submit(event) {
        event.preventDefault();

        if (this.step !== 6) {
            return;
        }

        const button = this.el("new-report-submit");
        button.disabled = true;
        button.textContent = "Submitting...";

        try {
            await HomecellData.getAccessToken();

            const selectedHomecell = this.homecells.find(
                homecell => homecell.id === this.value("report-homecell")
            );

            if (!selectedHomecell) {
                throw new Error("Please select a valid Homecell before submitting.");
            }

            const homecellRecord = selectedHomecell.record;

            const payload = {
                field_82: this.value("report-date"),
                field_83: [selectedHomecell.id],
                field_88: this.value("report-ice-breaker"),
                field_89: this.value("report-worship"),
                field_104: this.value("report-word"),
                field_166: this.value("report-works"),
                field_105: this.value("report-notes"),
                field_115: this.connectionRecordIds(homecellRecord, "field_76"),
                field_116: this.connectionRecordIds(homecellRecord, "field_77"),
                field_117: this.connectionRecordIds(homecellRecord, "field_54"),
                field_118: this.connectionRecordIds(homecellRecord, "field_53"),
                field_870: this.connectionField(homecellRecord, "field_76"),
                field_871: this.connectionField(homecellRecord, "field_77"),
                field_872: this.connectionField(homecellRecord, "field_54"),
                field_873: this.connectionField(homecellRecord, "field_53"),
                field_1026: this.cleanField(homecellRecord.field_987),
                field_154: [
                    ...new Set([
                        ...this.connectionRecordIds(homecellRecord, "field_119"),
                        ...this.connectionRecordIds(homecellRecord, "field_200")
                    ])
                ].map(id => ({ "id": id }))
            };

            const response = await fetch(
                HomecellData.apiBase + "/objects/object_12/records",
                {
                    method: "POST",
                    headers: {
                        "Authorization": "Bearer " + HomecellData.accessToken,
                        "X-Knack-Application-Id": HomecellData.appId,
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify(payload)
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(
                    result.message ||
                    result.error ||
                    "Knack could not save the report."
                );
            }

            this.el("new-report-form").hidden = true;
            this.el("new-report-success").hidden = false;

            window.scrollTo({ top: 0, behavior: "smooth" });
        } catch (error) {
            console.error("Homecell report submission failed:", error);

            this.el("new-report-validation").textContent =
                error.message || "Unable to submit the report.";

            this.el("new-report-validation").hidden = false;

            button.disabled = false;
            button.textContent = "Submit report";
        }
    },

    async init() {
        this.el("report-date").value = this.defaultSunday();

        try {
            const userId = sessionStorage.getItem("loggedInUserAccountId");

            if (!userId) {
                throw new Error(
                    "Your user session could not be identified. Please sign in again."
                );
            }

            await HomecellData.getAccessToken();

            const records = await HomecellData.fetchAccessibleHomecells(userId);

            this.homecells = records
                .map(record => ({
                    id: record.id,
                    name: this.cleanField(record.field_51) === "—"
                        ? "Unnamed Homecell"
                        : this.cleanField(record.field_51),
                    record
                }))
                .sort((a, b) => a.name.localeCompare(b.name));

            if (this.homecells.length === 0) {
                throw new Error("No active Homecells were found for your account.");
            }

            const select = this.el("report-homecell");

            this.homecells.forEach(homecell => {
                const option = document.createElement("option");
                option.value = homecell.id;
                option.textContent = homecell.name;
                select.append(option);
            });

            this.el("new-report-loading").hidden = true;
            this.el("new-report-form").hidden = false;

            this.render();
        } catch (error) {
            console.error("Unable to prepare Homecell report form:", error);
            this.showError(error.message || "Unable to load the form.");
        }
    }
};

document.addEventListener("DOMContentLoaded", () => {
    NewHomecellReport.el("new-report-next").addEventListener("click", () => {
        NewHomecellReport.next();
    });

    NewHomecellReport.el("new-report-back").addEventListener("click", () => {
        NewHomecellReport.back();
    });

    NewHomecellReport.el("homecell-report-form").addEventListener("submit", event => {
        NewHomecellReport.submit(event);
    });

    NewHomecellReport.el("new-report-retry").addEventListener("click", () => {
        window.location.reload();
    });

    NewHomecellReport.init();
});