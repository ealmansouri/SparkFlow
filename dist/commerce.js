"use strict";
function offerTotal(lines) {
    const total = lines.reduce((sum, line) => sum + line.amount, 0);
    if (!Number.isSafeInteger(total))
        throw Error("Total out of range");
    return total;
}
function quoteLines(findings) {
    const lines = findings
        .filter((f) => f.work.trim() || f.cost.trim())
        .map((f) => {
        const amount = pence(f.cost.trim());
        if (amount === null || !f.work.trim())
            throw Error("Enter both work and a valid price for each priced observation.");
        return { work: f.work.trim(), amount };
    });
    if (!lines.length)
        throw Error("Add remedial work and a price on Observations first.");
    offerTotal(lines);
    return lines;
}
function archivedOffers(input, valid) {
    if (!Array.isArray(input))
        throw Error("Missing quotations");
    return input.map((row) => {
        if (!row || !Array.isArray(row.lines) || !row.lines.length)
            throw Error("Invalid quotation");
        const { reference, issued, supplier, terms, client, site, accepted, invoice, paid, } = row;
        if (![reference, supplier, terms, client, site].every((v) => typeof v === "string" && v.trim()) ||
            ![issued, accepted, invoice, paid].every((v) => typeof v === "string" && valid(v)) ||
            !issued ||
            (paid && !invoice) ||
            (invoice && !accepted))
            throw Error("Invalid commercial record");
        const lines = row.lines.map((line) => {
            if (typeof line.work !== "string" ||
                !line.work.trim() ||
                !Number.isSafeInteger(line.amount) ||
                line.amount < 0)
                throw Error("Invalid quote line");
            return { work: line.work, amount: line.amount };
        });
        offerTotal(lines);
        return {
            reference,
            issued,
            supplier,
            terms,
            client,
            site,
            accepted,
            invoice,
            paid,
            lines,
            archived: true,
        };
    });
}
