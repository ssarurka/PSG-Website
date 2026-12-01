const SHEET_CSV_URL = "YOUR_PUBLISHED_CSV_URL";

const billList = document.getElementById("billList");
const billSearch = document.getElementById("billSearch");
const billCount = document.getElementById("billCount");
const pdfTitle = document.getElementById("pdfTitle");
const pdfViewer = document.getElementById("pdfViewer");
const pdfOpenLink = document.getElementById("pdfOpenLink");

let bills = [];
let selectedBill = null;
let activeType = "All";

// Load the spreadsheet
Papa.parse(SHEET_CSV_URL, {
    download: true,
    header: true,
    skipEmptyLines: true,

    complete: function(results) {
        bills = results.data
            .map(bill => ({
                name: (bill["Legislation Name"] || "").trim(),
                date: (bill["Date Passed"] || "").trim(),
                description: (bill["Description"] || "").trim(),
                type: (bill["Type"] || "").trim(),
                pdf: (bill["Link"] || "").trim()
            }))
            .filter(bill => bill.name && bill.date)
            .sort((a, b) => b.date.localeCompare(a.date));

        displayBills();

        if (bills.length === 0) {
            billList.textContent = "No legislation has been added yet.";
        }
    },

    error: function(error) {
        billList.textContent =
            "Unable to load legislation. Please try again later.";

        billCount.textContent = "Error loading bills";
        console.error("Spreadsheet error:", error);
    }
});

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
function createBillCard(bill) {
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
        (bill.type.toLowerCase() === "resolution"
            ? "resolution-tag"
            : "bill-tag");

    tag.textContent = bill.type || "Legislation";

    const date = document.createElement("span");
    date.className = "bill-card-date";
    date.textContent = formatDate(bill.date);

    top.append(tag, date);

    const name = document.createElement("h3");
    name.textContent = bill.name;

    const description = document.createElement("p");
    description.className = "bill-card-description";
    description.textContent = bill.description;

    const footer = document.createElement("span");
    footer.className = "bill-card-footer";
    footer.textContent = "View document →";

    card.append(top, name, description, footer);

    card.addEventListener("click", () => {
        selectBill(bill);
    });

    return card;
}

// Display matching bills
function displayBills() {
    const searchTerm = billSearch.value.trim().toLowerCase();

    const filteredBills = bills.filter(bill => {
        const matchesType =
            activeType === "All" ||
            bill.type.toLowerCase() === activeType.toLowerCase();

        const searchableText =
            `${bill.name} ${bill.description} ${bill.type}`.toLowerCase();

        const matchesSearch = searchableText.includes(searchTerm);

        return matchesType && matchesSearch;
    });

    billList.replaceChildren();

    billCount.textContent =
        `${filteredBills.length} result${filteredBills.length === 1 ? "" : "s"}`;

    if (filteredBills.length === 0) {
        const empty = document.createElement("p");
        empty.className = "bill-message";
        empty.textContent = "No legislation matches your search.";
        billList.appendChild(empty);
        return;
    }

    filteredBills.forEach(bill => {
        billList.appendChild(createBillCard(bill));
    });
}

// Display the selected PDF
function selectBill(bill) {
    selectedBill = bill;

    displayBills();

    pdfTitle.textContent = bill.name;

    // Only allow normal web URLs for the PDF
    let pdfURL;

    try {
        pdfURL = new URL(bill.pdf);

        if (!["https:", "http:"].includes(pdfURL.protocol)) {
            throw new Error("Invalid PDF URL");
        }
    } catch {
        pdfViewer.replaceChildren();

        const message = document.createElement("p");
        message.className = "pdf-error";
        message.textContent =
            "A valid PDF link has not been added for this legislation.";

        pdfViewer.appendChild(message);
        pdfOpenLink.hidden = true;
        return;
    }

    pdfViewer.replaceChildren();

    const iframe = document.createElement("iframe");
    iframe.src = pdfURL.href;
    iframe.title = `PDF document: ${bill.name}`;
    iframe.className = "bill-pdf";
    iframe.loading = "lazy";

    pdfViewer.appendChild(iframe);

    pdfOpenLink.href = pdfURL.href;
    pdfOpenLink.hidden = false;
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