/* Guided Homecell report and member attendance submission. */

const NewHomecellReport = {
    step: 0,
    homecells: [],
    members: [],
    memberIndex: 0,
    attendance: {},
    savedAttendanceIds: new Set(),
    attendanceFailed: [],

    steps: ["Report details", "Ice Breaker", "Worship", "Word", "Works", "Other information", "Review"],

    el(id) { return document.getElementById(id); },
    value(id) { return this.el(id).value.trim(); },

    cleanField(value) {
        return String(value || "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim() || "—";
    },

    connectionField(record, fieldId) {
        return HomecellData.getConnectionIdentifier(record[fieldId + "_raw"], record[fieldId]);
    },

    connectionRecordIds(record, fieldId) {
        const rawValue = record[fieldId + "_raw"];
        if (!Array.isArray(rawValue)) return [];
        return rawValue.map(connection => connection.id).filter(Boolean);
    },

    defaultSunday() {
        const date = new Date();
        date.setHours(12, 0, 0, 0);
        date.setDate(date.getDate() - date.getDay());
        return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
    },

    showError(message) {
        this.el("new-report-loading").hidden = true;
        this.el("new-report-error-text").textContent = message;
        this.el("new-report-error").hidden = false;
    },

    validate() {
        let valid = true;
        if (this.step === 0) valid = Boolean(this.value("report-date") && this.value("report-homecell"));
        if (this.step >= 1 && this.step <= 4) {
            const ids = ["report-ice-breaker", "report-worship", "report-word", "report-works"];
            valid = Boolean(this.value(ids[this.step - 1]));
        }
        const message = this.el("new-report-validation");
        message.textContent = valid ? "" : this.step === 0
            ? "Please choose a date and a Homecell before continuing."
            : "Please complete this section before continuing.";
        message.hidden = valid;
        return valid;
    },

    render() {
        this.el("homecell-report-form").querySelectorAll("[data-step]").forEach(section => {
            section.hidden = Number(section.dataset.step) !== this.step;
        });
        this.el("new-report-step-count").textContent = "Step " + (this.step + 1) + " of 7";
        this.el("new-report-step-name").textContent = this.steps[this.step];
        this.el("new-report-progress-bar").style.width = ((this.step + 1) / 7 * 100) + "%";
        this.el("new-report-back").hidden = this.step === 0;
        this.el("new-report-next").hidden = this.step === 6;
        this.el("new-report-submit").hidden = this.step !== 6;
        this.el("new-report-validation").hidden = true;
        if (this.step === 6) this.buildReview();
    },

    buildReview() {
        const homecell = this.homecells.find(item => item.id === this.value("report-homecell"));
        const rows = [
            ["Homecell Date", this.value("report-date")], ["Homecell", homecell?.name || ""],
            ["Ice Breaker", this.value("report-ice-breaker")], ["Worship", this.value("report-worship")],
            ["Word", this.value("report-word")], ["Works", this.value("report-works")],
            ["Any other important information?", this.value("report-notes") || "Not provided"]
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
        if (!this.validate()) return;
        this.step = Math.min(6, this.step + 1);
        this.render();
        window.scrollTo({ top: 0, behavior: "smooth" });
    },

    back() {
        this.step = Math.max(0, this.step - 1);
        this.render();
        window.scrollTo({ top: 0, behavior: "smooth" });
    },

    selectedHomecell() {
        return this.homecells.find(item => item.id === this.value("report-homecell"));
    },

    memberDisplayName(connection, index) {
        return connection.identifier || connection.name || connection.field_1 || ("Member " + (index + 1));
    },

    prepareMembers(homecell) {
        const connections = homecell.record.field_80_raw;
        if (!Array.isArray(connections) || connections.length === 0) {
            throw new Error("No members were found for this Homecell, so attendance cannot be recorded.");
        }
        this.members = connections.filter(item => item && item.id).map((item, index) => ({
            id: item.id,
            name: this.memberDisplayName(item, index)
        }));
        this.memberIndex = 0;
        this.attendance = {};
        this.savedAttendanceIds = new Set();
        this.attendanceFailed = [];
    },

    memberAnswer(index = this.memberIndex) {
        return this.attendance[index] || {
            services: [], churchReason: "", homecell: "", homecellReason: ""
        };
    },

    updateMemberAnswer(key, value) {
        this.attendance[this.memberIndex] = {
            ...this.memberAnswer(),
            [key]: value
        };
        if (key === "services") {
            this.el("attendance-church-reason-wrap").hidden = value.length > 0;
        }
        if (key === "homecell") {
            this.el("attendance-homecell-reason-wrap").hidden = value !== "No";
        }
    },

    renderAttendanceMember() {
        const member = this.members[this.memberIndex];
        const answer = this.memberAnswer();
        this.el("attendance-member-name").textContent = member.name;
        this.el("attendance-member-count").textContent =
            "Member " + (this.memberIndex + 1) + " of " + this.members.length;
        this.el("attendance-progress-bar").style.width =
            ((this.memberIndex + 1) / this.members.length * 100) + "%";
        this.el("attendance-member-back").disabled = this.memberIndex === 0;
        this.el("attendance-member-next").textContent =
            this.memberIndex === this.members.length - 1 ? "Review attendance" : "Next member";

        this.el("attendance-services-label").textContent = answer.services.length
            ? answer.services.join(", ")
            : "Select church services";
        this.el("attendance-service-options").querySelectorAll("input[type=checkbox]").forEach(input => {
            input.checked = answer.services.includes(input.value);
        });
        this.el("attendance-church-reason-wrap").hidden = answer.services.length > 0;
        this.el("attendance-church-reason").value = answer.churchReason;
        this.el("attendance-homecell").value = answer.homecell;
        this.el("attendance-homecell-reason-wrap").hidden = answer.homecell !== "No";
        this.el("attendance-homecell-reason").value = answer.homecellReason;
        this.el("attendance-validation").hidden = true;
    },

    readAttendanceControls() {
        const answer = this.memberAnswer();
        this.attendance[this.memberIndex] = {
            ...answer,
            services: this.memberAnswer().services,
            churchReason: this.el("attendance-church-reason").value.trim(),
            homecell: this.el("attendance-homecell").value,
            homecellReason: this.el("attendance-homecell-reason").value.trim()
        };
        return this.memberAnswer();
    },

    validateMember() {
        const answer = this.readAttendanceControls();
        let message = "";
        if (answer.services.length === 0 && !answer.churchReason) {
            message = "Please select a church service or enter the reason for absence from church.";
        } else if (!answer.homecell) {
            message = "Please say whether this member attended Homecell.";
        } else if (answer.homecell === "No" && !answer.homecellReason) {
            message = "Please enter the reason why this member was absent from Homecell.";
        }
        this.el("attendance-validation").textContent = message;
        this.el("attendance-validation").hidden = !message;
        return !message;
    },

    nextMember() {
        if (!this.validateMember()) return;
        if (this.memberIndex < this.members.length - 1) {
            this.memberIndex += 1;
            this.renderAttendanceMember();
        } else {
            this.buildAttendanceReview();
            this.el("attendance-form-view").hidden = true;
            this.el("attendance-review-view").hidden = false;
            this.initialiseAttendanceReviewTooltips();
        }
        window.scrollTo({ top: 0, behavior: "smooth" });
    },

    previousMember() {
        this.readAttendanceControls();
        if (this.memberIndex > 0) this.memberIndex -= 1;
        this.renderAttendanceMember();
    },

    buildAttendanceReview() {
        const list = this.el("attendance-review-list");
        list.replaceChildren();
        this.members.forEach((member, index) => {
            const answer = this.memberAnswer(index);
            const card = this.el("attendance-review-template").content.cloneNode(true);
            card.querySelector("[data-member-name]").textContent = member.name;
            card.querySelector("[data-services]").textContent =
                answer.services.length ? answer.services.join(", ") : "No";
            card.querySelector("[data-homecell]").textContent = answer.homecell;

            const churchReason = card.querySelector("[data-church-reason]");
            const churchReasonText = answer.services.length === 0
                ? "Reason for absence: " + answer.churchReason
                : "";
            churchReason.textContent = churchReasonText;
            churchReason.hidden = !churchReasonText;

            const homecellReason = card.querySelector("[data-homecell-reason]");
            const homecellReasonText = answer.homecell === "No"
                ? "Reason for absence: " + answer.homecellReason
                : "";
            homecellReason.textContent = homecellReasonText;
            homecellReason.hidden = !homecellReasonText;

            [churchReason, homecellReason].forEach(element => {
                const fullText = element.textContent;
                if (!fullText) return;
                element.setAttribute("data-bs-toggle", "tooltip");
                element.setAttribute("data-bs-placement", "top");
                element.setAttribute("data-bs-title", fullText);
                element.setAttribute("aria-label", fullText);
            });

            card.querySelector("[data-edit-member]").addEventListener("click", () => {
                this.memberIndex = index;
                this.el("attendance-review-view").hidden = true;
                this.el("attendance-form-view").hidden = false;
                this.renderAttendanceMember();
                window.scrollTo({ top: 0, behavior: "smooth" });
            });
            list.append(card);
        });
    },

    initialiseAttendanceReviewTooltips() {
        if (!window.bootstrap?.Tooltip) {
            console.error("Bootstrap Tooltip is unavailable on the attendance review page.");
            return;
        }
        this.el("attendance-review-list")
            .querySelectorAll('[data-bs-toggle="tooltip"]')
            .forEach(element => {
                window.bootstrap.Tooltip.getOrCreateInstance(element, {
                    trigger: "hover focus",
                    container: "body"
                });
            });
    },

    async createAttendanceRecord(member, answer, homecellId, date) {
        const payload = {
            field_96: [member.id],
            field_91: date,
            field_92: [homecellId],
            field_93: answer.homecell === "Yes",
            field_94: answer.homecell === "No" ? answer.homecellReason : "",
            // Send every service flag; unselected services must explicitly be false.
            field_123: Boolean(answer.services.includes("Edinburgh AM")),
            field_124: Boolean(answer.services.includes("Edinburgh PM")),
            field_125: Boolean(answer.services.includes("Glasgow AM")),
            field_122: answer.services.length === 0 ? answer.churchReason : ""
        };
        const response = await fetch(HomecellData.apiBase + "/objects/object_13/records", {
            method: "POST",
            headers: {
                "Authorization": "Bearer " + HomecellData.accessToken,
                "X-Knack-Application-Id": HomecellData.appId,
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload)
        });
        const result = await response.json();
        if (!response.ok) {
            throw new Error(result.message || result.error || "Knack could not save attendance for " + member.name + ".");
        }
    },

    async submitAttendance() {
        const button = this.el("attendance-submit");
        button.disabled = true;
        button.textContent = "Saving attendance...";
        this.el("attendance-submit-error").hidden = true;
        const homecell = this.selectedHomecell();
        try {
            await HomecellData.getAccessToken();
            const failures = [];
            for (let index = 0; index < this.members.length; index += 1) {
                const member = this.members[index];
                if (this.savedAttendanceIds.has(member.id)) continue;
                try {
                    await this.createAttendanceRecord(member, this.memberAnswer(index), homecell.id, this.value("report-date"));
                    this.savedAttendanceIds.add(member.id);
                } catch (error) {
                    failures.push(member.name + ": " + error.message);
                }
            }
            if (failures.length) {
                this.attendanceFailed = failures;
                throw new Error("Some attendance records could not be saved. " + failures.join(" "));
            }
            this.el("attendance-review-view").hidden = true;
            this.el("attendance-success").hidden = false;
        } catch (error) {
            this.el("attendance-submit-error").textContent = error.message;
            this.el("attendance-submit-error").hidden = false;
            button.disabled = false;
            button.textContent = "Retry saving attendance";
        }
        window.scrollTo({ top: 0, behavior: "smooth" });
    },

    async submit(event) {
        event.preventDefault();
        if (this.step !== 6) return;
        const button = this.el("new-report-submit");
        button.disabled = true;
        button.textContent = "Submitting...";
        try {
            await HomecellData.getAccessToken();
            const homecell = this.selectedHomecell();
            if (!homecell) throw new Error("Please select a valid Homecell before submitting.");
            const record = homecell.record;
            const payload = {
                field_82: this.value("report-date"),
                field_83: [homecell.id],
                field_88: this.value("report-ice-breaker"),
                field_89: this.value("report-worship"),
                field_104: this.value("report-word"),
                field_166: this.value("report-works"),
                field_105: this.value("report-notes"),
                field_115: this.connectionRecordIds(record, "field_76"),
                field_116: this.connectionRecordIds(record, "field_77"),
                field_117: this.connectionRecordIds(record, "field_54"),
                field_118: this.connectionRecordIds(record, "field_53"),
                field_870: this.connectionField(record, "field_76"),
                field_871: this.connectionField(record, "field_77"),
                field_872: this.connectionField(record, "field_54"),
                field_873: this.connectionField(record, "field_53"),
                field_1026: this.cleanField(record.field_987),
                field_154: [...this.connectionRecordIds(record, "field_119")].map(id => ({ id }))
            };
            const response = await fetch(HomecellData.apiBase + "/objects/object_12/records", {
                method: "POST",
                headers: {
                    "Authorization": "Bearer " + HomecellData.accessToken,
                    "X-Knack-Application-Id": HomecellData.appId,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(payload)
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.message || result.error || "Knack could not save the report.");
            this.prepareMembers(homecell);
            this.el("new-report-form").hidden = true;
            this.el("attendance-flow").hidden = false;
            this.el("attendance-form-view").hidden = false;
            this.el("attendance-review-view").hidden = true;
            this.renderAttendanceMember();
        } catch (error) {
            console.error("Homecell report submission failed:", error);
            this.el("new-report-validation").textContent = error.message || "Unable to submit the report.";
            this.el("new-report-validation").hidden = false;
            button.disabled = false;
            button.textContent = "Submit report";
        }
        window.scrollTo({ top: 0, behavior: "smooth" });
    },

    async init() {
        this.el("report-date").value = this.defaultSunday();
        try {
            const userId = sessionStorage.getItem("loggedInUserAccountId");
            if (!userId) throw new Error("Your user session could not be identified. Please sign in again.");
            await HomecellData.getAccessToken();
            const records = await HomecellData.fetchAccessibleHomecells(userId);
            this.homecells = records.map(record => ({
                id: record.id,
                name: this.cleanField(record.field_51) === "—" ? "Unnamed Homecell" : this.cleanField(record.field_51),
                record
            })).sort((a, b) => a.name.localeCompare(b.name));
            if (!this.homecells.length) throw new Error("No active Homecells were found for your account.");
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
    NewHomecellReport.el("new-report-next").addEventListener("click", () => NewHomecellReport.next());
    NewHomecellReport.el("new-report-back").addEventListener("click", () => NewHomecellReport.back());
    NewHomecellReport.el("homecell-report-form").addEventListener("submit", event => NewHomecellReport.submit(event));
    NewHomecellReport.el("new-report-retry").addEventListener("click", () => window.location.reload());
    NewHomecellReport.el("attendance-service-options").addEventListener("change", () => {
        const selected = Array.from(NewHomecellReport.el("attendance-service-options")
            .querySelectorAll("input[type=checkbox]:checked")).map(input => input.value);
        NewHomecellReport.updateMemberAnswer("services", selected);
        NewHomecellReport.el("attendance-services-label").textContent =
            selected.length ? selected.join(", ") : "Select church services";
    });
    NewHomecellReport.el("attendance-church-reason").addEventListener("input", event =>
        NewHomecellReport.updateMemberAnswer("churchReason", event.target.value));
    NewHomecellReport.el("attendance-homecell").addEventListener("change", event =>
        NewHomecellReport.updateMemberAnswer("homecell", event.target.value));
    NewHomecellReport.el("attendance-homecell-reason").addEventListener("input", event =>
        NewHomecellReport.updateMemberAnswer("homecellReason", event.target.value));
    NewHomecellReport.el("attendance-member-back").addEventListener("click", () => NewHomecellReport.previousMember());
    NewHomecellReport.el("attendance-member-next").addEventListener("click", () => NewHomecellReport.nextMember());
    NewHomecellReport.el("attendance-review-back").addEventListener("click", () => {
        NewHomecellReport.el("attendance-review-view").hidden = true;
        NewHomecellReport.el("attendance-form-view").hidden = false;
        NewHomecellReport.renderAttendanceMember();
    });
    NewHomecellReport.el("attendance-submit").addEventListener("click", () => NewHomecellReport.submitAttendance());
    NewHomecellReport.init();
});
