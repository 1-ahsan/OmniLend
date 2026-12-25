import { Router } from "express";
import { authorize } from "../../../../system-foundations/authorization/index.js";

export function createVendorPaymentRoutes(handle) {
    const router=Router();
    router.get("/",authorize("vendor_payment:view"),handle("read"));
    router.get("/:id",authorize("vendor_payment:view"),handle("read"));
    router.post("/",authorize("vendor_payment:create"),handle("create"));
    router.patch("/:id",authorize("vendor_payment:update"),handle("update"));
    for (const action of ["submit","approve","reject"]) {
        router.post("/:id/"+action,authorize("vendor_payment:"+action),handle(action));
    }
    for (const history of ["allocations","corrections"]) {
        router.get("/:id/"+history,authorize("vendor_payment:history"),handle("read",history));
    }
    router.post("/:id/allocations",authorize("vendor_payment:allocate"),handle("allocate"));
    router.post("/:id/corrections",authorize("vendor_payment:correct"),handle("correct"));
    return router;
}
