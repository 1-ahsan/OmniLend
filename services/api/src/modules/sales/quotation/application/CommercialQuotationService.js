import { check } from "../../../../shared/validation/references.js";
import { costSelection, resolvedCosts } from "../../../inventory/serialized-stock/domain/cost-selection.js";
import { calculateQuotation } from "../domain/quotation.js";

export class CommercialQuotationService {
    #inventory;
    #policies;
    #transactions;

    constructor(inventory, policies, transactions) {
        this.#inventory = inventory;
        this.#policies = policies;
        this.#transactions = transactions;
    }

    quote(actor, input) {
        return this.#transactions.execute(client => this.prepareCommercialDraft(actor, input, client));
    }

    // Re-evaluate on every preparation. The caller owns this transaction and any later writes.
    async prepareCommercialDraft(actor, input, client) {
        return this.#prepare(actor,input,client,false);
    }

    async authorizeDraftEdit(actor,client) {
        check(await this.#inventory.lockCostScope(actor,client,"draftEdit"),403,"Quotation access denied");
    }

    prepareDraftEdit(actor, input, client, draftId) {
        return this.#prepare(actor,input,client,true,draftId);
    }

    async #prepare(actor,input,client,editing,draftId) {
        check(typeof client?.query === "function" && client.getTransactionStatus?.() === "T",
            400, "Active transaction required");
        check(["MANAGER","DATA_OPERATOR"].includes(actor?.role) && actor.id && actor.employeeId &&
            actor.branchId && actor.tenantId, 403, "Quotation access denied");
        check(input && ["cash","installment"].includes(input.mode), 400, "Invalid quotation mode");
        const fields = input.mode === "cash" ? ["mode","units"] : ["mode","units","months","downPayment"];
        if (!editing) check(Object.keys(input).every(key => fields.includes(key)), 400, "Invalid quotation fields");
        const { mode, months, downPayment } = input;
        const selected = editing ? input.items.filter(item=>item.inventoryUnitId) : input.units;
        const selection = editing && !selected.length ? [] : costSelection(selected);
        if (editing) await this.authorizeDraftEdit(actor,client);
        else check(await this.#inventory.lockCostScope(actor, client, "quotation"), 403, "Quotation access denied");
        const policies = await this.#policies.required(actor.tenantId, mode, client);
        if (editing && mode==="installment" && months!==undefined) {
            check(Number.isInteger(months) && months>=policies.duration.minimumMonths &&
                months<=policies.duration.maximumMonths,400,"Duration outside policy");
        }
        if (!selection.length) return null;
        const rows = await this.#inventory.unitCosts(actor, selection.map(item => item.inventoryUnitId), client, draftId);
        let units;
        try {
            units = resolvedCosts(selection, rows);
        } catch (error) {
            if (error.statusCode !== 409) throw error;
            check(false, 409, "Selected inventory unavailable");
        }
        if (editing && (selection.length!==input.items.length ||
            (mode==="installment" && months===undefined))) return null;
        return calculateQuotation({ mode, months, downPayment }, units, policies);
    }
}
