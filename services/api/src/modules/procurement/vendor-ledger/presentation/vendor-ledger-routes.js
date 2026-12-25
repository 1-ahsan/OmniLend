import { Router } from "express";
import { authorize } from "../../../../system-foundations/authorization/index.js";

export function createVendorLedgerRoutes(handle) {
    const router=Router();
    for (const action of ["ledger","balance","advances"]) {
        router.get("/:id/"+action,authorize("vendor_ledger:view"),handle(action));
    }
    router.get("/:id/outstanding-purchases",authorize("vendor_ledger:outstanding"),handle("outstanding-purchases"));
    return router;
}
