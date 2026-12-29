// Providers reauthorize every lookup and return only committed, confirmed data.
export class ReceiptService {
    #providers;

    constructor(providers) {
        this.#providers = new Map(Object.entries(providers));
    }

    async get(actor, type, transactionId) {
        const provider = this.#providers.get(type);
        if (!provider) throw Object.assign(new Error("Receipt unavailable"), { statusCode:404 });
        return provider(actor, transactionId);
    }
}
