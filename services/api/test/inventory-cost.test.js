import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { ResolveUnitCosts } from "../src/modules/inventory/serialized-stock/application/usecases/resolve-unit-costs.js";

const actor = { id:randomUUID(), tenantId:randomUUID(), branchId:randomUUID(), employeeId:randomUUID(), role:"MANAGER" };
const unit = { inventoryUnitId:randomUUID(), productId:randomUUID() };
const result = { ...unit, purchaseId:randomUUID(), purchaseItemId:randomUUID(), originBranchId:actor.branchId, unitCost:"9999999999.99" };
const client = {query:assert.fail, getTransactionStatus:()=>"T"};

test("cost lookup requires a transaction and unique UUID selections without client costs", async () => {
    const useCase = new ResolveUnitCosts({lockCostScope:assert.fail});
    for (const tx of [undefined,{},...["I","E"].map(status=>({...client,getTransactionStatus:()=>status}))])
        await assert.rejects(useCase.execute(actor,[unit],tx),{statusCode:400});
    for (const input of [[],null,[null],[{}],[{...unit,unitCost:"1.00"}],
        [unit,{inventoryUnitId:unit.inventoryUnitId.toUpperCase(),productId:randomUUID()}]])
        await assert.rejects(useCase.execute(actor,input,client),{statusCode:400});
    for (const role of ["OWNER","DATA_OPERATOR","SUPER_ADMIN"])
        await assert.rejects(useCase.execute({...actor,role},[unit],client),{statusCode:403});
});

test("cost resolution retains exact strings and rejects incomplete or invalid origin evidence", async () => {
    let rows = [result];
    const useCase = new ResolveUnitCosts({
        lockCostScope(user,tx) { assert.equal(tx,client); return user===actor; },
        unitCosts(user,ids,tx) { assert.equal(tx,client); assert.deepEqual(ids,[unit.inventoryUnitId]); return rows; }
    });
    assert.deepEqual(await useCase.execute(actor,[unit],client),[result]);
    for (const patch of [{purchaseId:null},{purchaseItemId:null},{originBranchId:null},
        ...[null,1.25,"0.00","-1.00","1.234","NaN","1e2"].map(unitCost=>({unitCost}))]) {
        rows=[{...result,...patch}];
        await assert.rejects(useCase.execute(actor,[unit],client),{statusCode:409,message:"Missing or invalid acquisition cost"});
    }
    for (rows of [[],[result,result],[{...result,productId:randomUUID()}]])
        await assert.rejects(useCase.execute(actor,[unit],client),{statusCode:409});
});
