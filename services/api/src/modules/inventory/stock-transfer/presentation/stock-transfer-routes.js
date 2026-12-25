import {Router} from "express";
import {authorize} from "../../../../system-foundations/authorization/index.js";
import {reads} from "../application/services/StockTransferService.js";

export function createStockTransferRoutes(handle) {
    const router=Router();
    for (const [path,action] of Object.entries({"/":"read","/source-branches":"sources","/:id":"read",
        "/:id/eligible-units":"eligible","/:id/history":"history","/:id/receipt-attempts":"attempts"}))
        router.get(path,authorize("stock_transfer:"+reads[action]),handle(action));
    for (const action of ["create","approve","reject","cancel","dispatch","receive","resolve"])
        router.post(action==="create"?"/":"/:id/"+action,authorize("stock_transfer:"+action),handle(action));
    return router;
}
