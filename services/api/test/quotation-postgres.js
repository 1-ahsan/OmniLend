import { commercialDraftTests } from "./commercial-drafts.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PostgresUnitOfWork } from "../src/config/PostgresUnitOfWork.js";

export async function quotationTests(t, { pool, row, migrateStock, manager, operator, peer, foreign, api, owner, base }) {
    const { commercialQuotationService: service } = await import("../src/modules/sales/quotation/quotation.module.js");
    const { inventoryService } = await import("../src/modules/inventory/serialized-stock/inventory.module.js");
    const uow = new PostgresUnitOfWork(pool);
    const product = await row(`INSERT INTO products(tenant_id,name,company,model)
        VALUES ($1,'Quotation','Test','A') RETURNING id`,[manager.tenantId]);
    const receipt = await api(201,manager,"../purchases","POST",{
        vendor:{name:"Quote vendor",phone:"03001234567",contactPerson:"Test",address:"City"},
        items:[{productId:product.id,quantity:2,unitCost:"10.01",
            units:[{serialNumber:"quote-a"},{serialNumber:"quote-b"}]}]
    });
    const {rows:units} = await pool.query(`SELECT id AS "inventoryUnitId", product_id AS "productId"
        FROM inventory_units WHERE purchase_id=$1 ORDER BY id`,[receipt.id]);
    assert.equal(units.length,2);
    const cash = {mode:"cash",units};
    const installment = {mode:"installment",months:6,units};
    const prepare = (user,input) => uow.execute(client=>service.prepareCommercialDraft(user,input,client));
    await t.test("quotation and commercial preparation require current policies, with no draft writes", async()=>{
        const count = async () => (await row("SELECT count(*) FROM sale_drafts")).count;
        const before = await count();
        for (const user of [manager,operator]) {
            await assert.rejects(service.quote(user,cash),{statusCode:409,message:"Commercial pricing policy required"});
            await assert.rejects(prepare(user,installment),{statusCode:409,message:"Commercial pricing policy required"});
        }
        assert.equal(await count(),before);
    });
    const checkDraft = await commercialDraftTests(t,{pool,row,migrateStock,manager,operator,owner,peer,foreign,base,api,units});
    return async resource => {
        if (resource === "commercial-pricing") {
            await t.test("cash is independent of duration and missing duration blocks installment preparation",async()=>{
                assert.equal((await service.quote(operator,cash)).sellingPrice,"220.22");
                await assert.rejects(prepare(operator,installment),{statusCode:409,message:"Installment duration policy required"});
            });
            return;
        }
        await checkDraft();
        await t.test("tenant and branch scoped quotations use current policy, without Operator cost access",async()=>{
            const quote = await prepare(operator,installment);
            assert.deepEqual(quote,await service.quote(manager,installment));
            assert.equal(quote.sellingPrice,"22.44");
            assert.equal(quote.minimumDownPayment,"5.61");
            assert.equal(quote.balance,"16.83");
            assert.doesNotMatch(JSON.stringify(quote),/10\.01|profit|markup|cost|purchase|originBranch/i);
            await assert.rejects(uow.execute(client=>inventoryService.resolveUnitCosts(operator,units,client)),{statusCode:403});
            await assert.rejects(service.quote(owner,cash),{statusCode:403});
            for (const user of [foreign,peer])
                await assert.rejects(service.quote(user,cash),{statusCode:409,message:"Selected inventory unavailable"});
            await assert.rejects(service.quote({...operator,branchId:peer.branchId},cash),{statusCode:403});
            await assert.rejects(service.quote(operator,{...cash,units:[units[0],units[0]]}),{statusCode:400});
            await assert.rejects(service.quote(operator,{...cash,units:[{...units[0],productId:randomUUID()}]}),
                {statusCode:409,message:"Selected inventory unavailable"});
            await assert.rejects(service.quote(operator,{...installment,months:5}),{statusCode:400});
            for (const code of ["inventory:view","sale_draft:create"]) {
                const grant = await row(`DELETE FROM role_permissions rp USING roles r,permissions p
                    WHERE rp.role_id=r.id AND rp.permission_id=p.id AND r.name='DATA_OPERATOR'
                    AND p.code=$1 RETURNING rp.*`,[code]);
                try { await assert.rejects(service.quote(operator,cash),{statusCode:403}); }
                finally { await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES($1,$2)",
                    [grant.role_id,grant.permission_id]); }
            }
            await api(201,manager,"../purchase-returns","POST",{purchaseId:receipt.id,reason:"Test",
                units:[{serialNumber:"quote-a"},{serialNumber:"quote-b"}]});
            await assert.rejects(service.quote(operator,installment),{statusCode:409,message:"Selected inventory unavailable"});
        });
        await t.test("a pending vendor return blocks a commercial draft edit without changing the draft",async()=>{
            const draft=await api(201,operator,"../sale-drafts","POST",{});
            const path="../sale-drafts/"+draft.id+"/commercial";
            try {
                await api(200,operator,path,"PUT",{version:1,mode:"cash",items:[{productId:units[0].productId}]});
                const before=await api(200,operator,path);
                assert.equal(before.version,2);
                assert.ok(await row("SELECT FROM purchase_return_unit_claims WHERE tenant_id=$1 AND inventory_unit_id=$2",
                    [manager.tenantId,units[0].inventoryUnitId]));
                await api(409,operator,path,"PUT",{version:before.version,mode:"cash",items:[units[0]]});
                assert.deepEqual(await api(200,operator,path),before);
            } finally {
                await pool.query("DELETE FROM sale_drafts WHERE tenant_id=$1 AND id=$2",[manager.tenantId,draft.id]);
            }
        });
    };
}
