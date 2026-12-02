const billList = document.getElementById("billList");
const billSearch = document.getElementById("billSearch");
const billCount = document.getElementById("billCount");
const pdfTitle = document.getElementById("pdfTitle");
const pdfViewer = document.getElementById("pdfViewer");
const pdfOpenLink = document.getElementById("pdfOpenLink");

let bills = [];
// Phones show PDFs poorly inside a page, so there we open them in a new tab instead
const smallScreen = window.matchMedia("(max-width: 650px)");
let selectedBill = null;
let activeType = "All";

// Load the list of legislation, plus the words inside each PDF
// (data/legislation-text.json, made by tools/extract_bill_text.py).
// If the text file is missing, search still works on titles and descriptions.
const noCache = { cache: "no-store" };
const version = "?v=" + Date.now();

Promise.all([
    fetch("data/legislation.json" + version, noCache).then(response => {
        if (!response.ok) {
            throw new Error("Could not load legislation data.");
        }
        return response.json();
    }),
    fetch("data/legislation-text.json" + version, noCache)
        .then(response => (response.ok ? response.json() : {}))
        .catch(() => ({}))
])
    .then(([data, texts]) => {
        bills = (data.bills || [])
            .filter(bill => bill && bill.name && bill.pdf)
            .sort((a, b) => (b.date || "").localeCompare(a.date || ""));

        bills.forEach(bill => {
            bill.text = texts[bill.pdf] || "";
            bill.textLower = bill.text.toLowerCase();
            bill.metaLower =
                `${bill.name} ${bill.description || ""} ${bill.type || ""}`.toLowerCase();
        });

        displayBills();
    })
    .catch(error => {
        billList.textContent =
            "Unable to load legislation. Please try again later.";

        billCount.textContent = "Error loading bills";
        console.error("Legislation loading error:", error);
    });

// Split the search box into words: "library hours" finds documents
// containing both words, anywhere.
function searchWords() {
    return billSearch.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

// Adds text to an element, wrapping every searched word in <mark>
function appendHighlighted(target, text, words) {
    if (!words.length) {
        target.append(text);
        return;
    }
    const escaped = words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const pattern = new RegExp("(" + escaped.join("|") + ")", "gi");
    text.split(pattern).forEach((part, i) => {
        if (i % 2 === 1) {
            const mark = document.createElement("mark");
            mark.textContent = part;
            target.append(mark);
        } else if (part) {
            target.append(part);
        }
    });
}

// A short piece of the document around the first of the given words
function snippet(bill, words) {
    const at = Math.min(...words
        .map(w => bill.textLower.indexOf(w))
        .filter(i => i >= 0));
    if (!Number.isFinite(at)) return "";
    let start = Math.max(0, at - 70);
    let end = Math.min(bill.text.length, at + 130);
    // don't cut words in half
    if (start > 0) start = bill.text.indexOf(" ", start) + 1;
    const space = bill.text.lastIndexOf(" ", end);
    if (end < bill.text.length && space > at) end = space;
    return (start > 0 ? "\u2026" : "") +
        bill.text.slice(start, end).trim() +
        (end < bill.text.length ? "\u2026" : "");
}

// Format dates for display
function formatDate(dateString) {
    const date = new Date(dateString + "T12:00:00");

    if (Number.isNaN(date.getTime())) {
        return dateString;
    }

    return date.toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric"
    });
}

// Create a legislation card
function createBillCard(bill, words = []) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "bill-card";

    if (selectedBill === bill) {
        card.classList.add("selected");
    }

    card.setAttribute(
        "aria-pressed",
        selectedBill === bill ? "true" : "false"
    );

    const top = document.createElement("div");
    top.className = "bill-card-top";

    const tag = document.createElement("span");
    tag.className = "bill-type-tag " +
        ((bill.type || "").toLowerCase() === "resolution"
            ? "resolution-tag"
            : "bill-tag");

    tag.textContent = bill.type || "Legislation";

    const date = document.createElement("span");
    date.className = "bill-card-date";
    date.textContent = bill.date ? formatDate(bill.date) : "";

    top.append(tag, date);

    const name = document.createElement("h3");
    appendHighlighted(name, bill.name, words);

    const description = document.createElement("p");
    description.className = "bill-card-description";
    appendHighlighted(description, bill.description || "", words);

    // If a searched word is only inside the PDF, show where it appears
    let found = null;
    const documentWords = words.filter(w => !bill.metaLower.includes(w));
    if (documentWords.length) {
        const piece = snippet(bill, documentWords);
        if (piece) {
            found = document.createElement("p");
            found.className = "bill-card-snippet";
            const label = document.createElement("span");
            label.className = "bill-card-snippet-label";
            label.textContent = "Found in document: ";
            found.append(label);
            appendHighlighted(found, piece, words);
        }
    }

    const footer = document.createElement("span");
    footer.className = "bill-card-footer";
    footer.textContent = "View document →";

    card.append(top, name);
    if (bill.description) card.append(description);
    if (found) card.append(found);
    card.append(footer);

    card.addEventListener("click", () => {
        selectBill(bill);
    });

    return card;
}

// Display matching bills
function displayBills() {
    const words = searchWords();

    const filteredBills = bills.filter(bill => {
        const matchesType =
            activeType === "All" ||
            (bill.type || "").toLowerCase() === activeType.toLowerCase();

        const matchesSearch = words.every(word =>
            bill.metaLower.includes(word) || bill.textLower.includes(word));

        return matchesType && matchesSearch;
    });

    billList.replaceChildren();

    billCount.textContent =
        `${filteredBills.length} result${filteredBills.length === 1 ? "" : "s"}`;

    if (filteredBills.length === 0) {
        const empty = document.createElement("p");
        empty.className = "bill-message";
        empty.textContent = bills.length
            ? "No legislation matches your search."
            : "No legislation has been added yet.";
        billList.appendChild(empty);
        return;
    }

    filteredBills.forEach(bill => {
        billList.appendChild(createBillCard(bill, words));
    });
}

// Display the selected PDF
function selectBill(bill) {
    selectedBill = bill;
    displayBills();

    pdfTitle.textContent = bill.name;

    const pdfURL = new URL(bill.pdf, document.baseURI);

    pdfOpenLink.href = pdfURL.href;
    pdfOpenLink.hidden = false;

    // On phones, open the PDF in its own tab (the phone's PDF viewer works much better)
    if (smallScreen.matches) {
        window.open(pdfURL.href, "_blank", "noopener");
        return;
    }

    pdfViewer.replaceChildren();

    const iframe = document.createElement("iframe");
    iframe.src = pdfURL.href;
    iframe.title = `PDF document: ${bill.name}`;
    iframe.className = "bill-pdf";

    pdfViewer.appendChild(iframe);

    // On tablets the viewer sits below the list, so bring it into view
    if (window.matchMedia("(max-width: 980px)").matches) {
        pdfViewer.closest(".bill-document-panel")
            .scrollIntoView({ behavior: "smooth", block: "start" });
    }
}

// Search as the user types
billSearch.addEventListener("input", displayBills);

// Filter by legislation type
document.querySelectorAll(".bill-filter").forEach(button => {
    button.addEventListener("click", () => {
        activeType = button.dataset.type;

        document.querySelectorAll(".bill-filter").forEach(filter => {
            const isActive = filter === button;
            filter.classList.toggle("active", isActive);
            filter.setAttribute("aria-pressed", isActive ? "true" : "false");
        });

        displayBills();
    });
});