import { check, changes, validateItems, batch, reason } from "../../domain/purchase.js";

export class UpdatePurchase {
    async execute({repo,old,body,vendor,log,notify}) {
        changes(body,["version","reason","vendorId"]);
        const why=reason(body);
        check(Object.keys(body).length>2,400,"Purchase changes required");
        check(["pending_approval","rejected"].includes(old.status),409,"Purchase cannot be edited");
        await vendor(body.vendorId ?? old.vendorId);
        if (body.items) {
            validateItems(body.items);
            await repo.replaceItems(old.id,body.items);
        } else await repo.validateProducts(old.items);
        const next=await repo.save(old.id,old.status,body);
        batch(next);
        if (old.status==="pending_approval") await repo.reserve(old.id,true);
        await log("updated",old,next,why);
        await notify("updated",next);
        return next;
    }
}
