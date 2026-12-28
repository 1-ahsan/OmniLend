import { json } from "express";

// Mount before the general JSON parser. Keep only top-level amount tokens so
// nested fields retain their original types for historical request hashes.
export function moneyJson(...fields) {
    const sources = new WeakMap();
    const parse = json({
        limit: "1mb",
        reviver(key, value, context) {
            if (fields.includes(key) && typeof value === "number") {
                if (!sources.has(this)) sources.set(this, {});
                // Fail closed on runtimes without JSON source support.
                sources.get(this)[key] = context?.source ?? null;
            }
            return value;
        }
    });
    return (req, res, next) => parse(req, res, error => {
        if (error) return next(error);
        const tokens = sources.get(req.body);
        if (tokens) Object.assign(req.body, tokens);
        next();
    });
}
