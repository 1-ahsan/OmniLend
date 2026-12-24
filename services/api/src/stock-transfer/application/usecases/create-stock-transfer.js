import {check,fields,uuid,note,list} from "../../domain/stock-transfer.js";

export class CreateStockTransfer {
    async execute({body,repo}) {
        fields(body,["sourceBranchId","reason","items"]);
        const items=list(body.items).map(i=>{
            fields(i,["productId","quantity"]);
            check(Number.isInteger(i.quantity) && i.quantity>0 && i.quantity<=2147483647,400,"Invalid quantity");
            return {productId:uuid(i.productId),quantity:i.quantity};
        });
        return {id:await repo.create(uuid(body.sourceBranchId),body.reason===undefined?null:note(body.reason),items)};
    }
}
