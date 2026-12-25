import { Router } from "express";
import { authorize } from "../../../../../system-foundations/authorization/index.js";

export function createEmployeeRouter(controller,operations) {
    const router=Router();
    const route=(method,path,action)=>router[method](path,authorize("employee:"+operations[action].permission),
        controller.handle(action));
    route("post","/","create");
    route("get","/","list");
    route("get","/:id","view");
    route("put","/:id","update");
    for (const action of ["deactivate","reactivate","terminate","rehire","designation","resolve-designation",
        "salary","reset-password","assign-branch"]) route("patch","/:id/"+action,action);
    for (const action of ["history","salary-history","branch-history","designation-history","transfers"])
        route("get","/:id/"+action,action);
    route("post","/:id/transfers","schedule");
    route("patch","/:id/transfers/:transferId/cancel","cancel");
    return router;
}
