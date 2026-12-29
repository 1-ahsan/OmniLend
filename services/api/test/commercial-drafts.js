import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { identityToken } from "./identity-token.js";
import { changeDuringWrite } from "./platform-authorization.js";

export async function commercialDraftTests(t,{pool,row,migrateStock,manager,operator,owner,peer,foreign,base,api,units}) {
    const buyer = {name:"Draft buyer",cnic:"8234512345678",phone:"03001234567",address:"City",income:"90.00"};
    const draft = await api(201,operator,"../sale-drafts","POST",{buyer,guarantors:[{...buyer,cnic:"8234512345679"}]});
    const path = base+"/sale-drafts/"+draft.id;
    async function send(actor,method="GET",body,key=randomUUID(),suffix="/commercial") {
        const response = await fetch(path+suffix,{method,headers:{
            Authorization:"Bearer "+identityToken(actor),
            "Content-Type":"application/json","Idempotency-Key":key},body:JSON.stringify(body)});
        const result = response.status===204 ? {} : await response.json();
        return {status:response.status,...result};
    }
    async function call(status,...args) {
        const result = await send(...args);
        assert.equal(result.status,status,JSON.stringify(result));
        return result.data;
    }
    const partial = {version:1,mode:"installment",items:[units[0],{productId:units[0].productId}]};
    await t.test("sale_draft:update rechecks grants and sessions after middleware", async () => {
        const attempt = () => send(operator,"PUT",partial);
        assert.equal((await changeDuringWrite(pool, operator.id, attempt, "sale_draft:update")).status, 403);
        assert.equal((await changeDuringWrite(pool, operator.id, attempt)).status, 401);
        operator.token_version = (await row("SELECT token_version FROM users WHERE id=$1", [operator.id])).token_version;
    });
    await t.test("missing policy blocks partial commercial preparation",async()=>{
        await call(409,operator,"PUT",partial);
        assert.equal((await call(200,owner)).version,1);
    });
    return async ()=>{
        const product = await row("INSERT INTO products(tenant_id,name,company,model) VALUES ($1,'Second','Test','B') RETURNING id",
            [manager.tenantId]);
        const purchase = await api(201,manager,"../purchases","POST",{
            vendor:{name:"Second vendor",phone:"03001234568",contactPerson:"Test",address:"City"},
            items:[{productId:product.id,quantity:1,unitCost:"20.00",units:[{serialNumber:"draft-second"}]}]});
        const unit = await row('SELECT id AS "inventoryUnitId", product_id AS "productId" FROM inventory_units WHERE purchase_id=$1',[purchase.id]);
        async function stock(item,status,quantity) {
            assert.deepEqual(await row(`SELECT u.status,b.quantity::int FROM inventory_units u
                JOIN branch_inventory b USING(tenant_id,branch_id,product_id) WHERE u.id=$1`,
                [item.inventoryUnitId]),{status,quantity});
        }
        await t.test("two drafts compete, preserve on profile edit, replace and discard",async()=>{
            const create=()=>api(201,manager,"../sale-drafts","POST",{});
            const drafts=await Promise.all([create(),create()]);
            const paths=drafts.map(d=>base+"/sale-drafts/"+d.id);
            const save=async path=>fetch(path+"/commercial",{method:"PUT",headers:{
                Authorization:"Bearer "+identityToken(manager),"Content-Type":"application/json",
                "Idempotency-Key":randomUUID()},body:JSON.stringify(partial)});
            const writes=await Promise.all(paths.map(save));
            assert.deepEqual(writes.map(r=>r.status).sort(),[200,409]);
            const winner=writes.findIndex(r=>r.ok);
            const route="../sale-drafts/"+drafts[winner].id;
            await stock(units[0],"RESERVED",1);
            const {commercialQuotationService}=await import("../src/modules/sales/quotation/quotation.module.js");
            await assert.rejects(commercialQuotationService.quote(manager,{mode:"cash",units:[units[0]]}),
                {statusCode:409,message:"Selected inventory unavailable"});
            const otherBranch=await api(201,peer,"../sale-drafts","POST",{});
            await api(409,peer,"../sale-drafts/"+otherBranch.id+"/commercial","PUT",partial);
            await pool.query("DELETE FROM sale_drafts WHERE tenant_id=$1 AND id=$2",[peer.tenantId,otherBranch.id]);
            const transfer = await api(201,peer,"../stock-transfers","POST",{
                sourceBranchId:manager.branchId,items:[{productId:units[0].productId,quantity:1}]});
            const transferPath="../stock-transfers/"+transfer.id;
            await api(409,manager,transferPath+"/approve","POST",{version:transfer.version,
                items:[{transferItemId:transfer.items[0].id,unitIds:[units[0].inventoryUnitId]}]});
            await api(200,peer,transferPath+"/cancel","POST",{version:transfer.version,reason:"Unavailable"});
            await api(409,owner,"../branch/"+manager.branchId,"DELETE");
            await api(200,manager,route,"PUT",{version:2});
            await stock(units[0],"RESERVED",1);
            await api(200,manager,route+"/commercial","PUT",{version:3,mode:"cash",items:[unit]});
            await stock(units[0],"AVAILABLE",2);
            await stock(unit,"RESERVED",0);
            await migrateStock("down");
            await stock(unit,"AVAILABLE",1);
            // A deliberately duplicated pre-062 selection must abort the entire upgrade.
            const loser=drafts[1-winner].id;
            await pool.query(`INSERT INTO sale_draft_items(tenant_id,draft_id,position,product_id,inventory_unit_id)
                VALUES($1,$2,1,$3,$4)`,[manager.tenantId,loser,unit.productId,unit.inventoryUnitId]);
            await assert.rejects(migrateStock("up"),{code:"23505"});
            await stock(unit,"AVAILABLE",1);
            await pool.query("DELETE FROM sale_draft_items WHERE tenant_id=$1 AND draft_id=$2",[manager.tenantId,loser]);
            await migrateStock("up");
            await stock(unit,"RESERVED",0);
            await pool.query("DELETE FROM sale_drafts WHERE tenant_id=$1 AND id=ANY($2::uuid[])",
                [manager.tenantId,drafts.map(d=>d.id)]);
            await stock(unit,"AVAILABLE",1);
        });
        const complete = {version:2,mode:"installment",items:[units[0],unit],months:6,downPayment:"9.00"};
        await t.test("edits require update and inventory view, independent of create",async()=>{
            for (const code of ["inventory:view","sale_draft:update","sale_draft:create"]) {
                const grant = await row(`DELETE FROM role_permissions rp USING roles r,permissions p
                    WHERE rp.role_id=r.id AND rp.permission_id=p.id AND r.name='DATA_OPERATOR'
                    AND p.code=$1 RETURNING rp.*`,[code]);
                try {
                    if (code==="sale_draft:create") {
                        const other = await api(201,manager,"../sale-drafts","POST",{});
                        await api(200,operator,"../sale-drafts/"+other.id+"/commercial","PUT",partial);
                        await pool.query("DELETE FROM sale_drafts WHERE tenant_id=$1 AND id=$2",[manager.tenantId,other.id]);
                    } else await call(403,operator,"PUT",partial);
                } finally {
                    await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES($1,$2)",
                        [grant.role_id,grant.permission_id]);
                }
            }
        });
        await t.test("partial selection, isolation, replay and conflicting key",async()=>{
            for (const actor of [peer,foreign]) {
                await call(404,actor);
                await call(404,actor,"PUT",partial);
            }
            await call(403,owner,"PUT",partial);
            const key = randomUUID();
            const saved = await call(200,operator,"PUT",partial,key);
            assert.equal(saved.version,2);
            assert.deepEqual(await call(200,operator,"PUT",partial,key),saved);
            await call(409,operator,"PUT",complete,key);
            const grant = await row(`DELETE FROM role_permissions rp USING roles r,permissions p
                WHERE rp.role_id=r.id AND rp.permission_id=p.id AND r.name='DATA_OPERATOR'
                AND p.code='inventory:view' RETURNING rp.*`);
            try { await call(403,operator,"PUT",partial,key); }
            finally {
                await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES($1,$2)",
                    [grant.role_id,grant.permission_id]);
            }
            const data = await call(200,owner);
            assert.equal(data.quote,null);
            assert.equal(data.items[1].inventoryUnitId,null);
            assert.ok(data.items.every(i=>i.sellingPrice===null));
        });
        await t.test("policy, precision, product association and duplicate validation",async()=>{
            for (const overrides of [{months:5},{downPayment:"8.40"},{downPayment:"9.001"},{downPayment:9},
                {downPayment:"34.00"},{items:[unit,unit]},{planId:randomUUID()}])
                await call(400,operator,"PUT",{...complete,...overrides});
            await call(409,operator,"PUT",{...complete,items:[{...unit,productId:units[0].productId}]});
            await call(409,operator,"PUT",{...complete,items:[{productId:randomUUID()}]});
        });
        await t.test("competing Manager and Operator edits save exact reconciled terms once",async()=>{
            const writes = await Promise.all([operator,manager].map(a=>send(a,"PUT",complete)));
            assert.deepEqual(writes.map(w=>w.status).sort(),[200,409]);
            const data = await call(200,operator);
            assert.equal(data.version,3);
            assert.deepEqual(data.items.map(i=>i.sellingPrice),["11.22","22.40"]);
            assert.deepEqual(data.quote,{sellingPrice:"33.62",minimumDownPayment:"8.41",downPayment:"9.00",
                balance:"24.62",installments:[{fromMonth:1,toMonth:2,amount:"4.11"},{fromMonth:3,toMonth:6,amount:"4.10"}]});
            assert.doesNotMatch(JSON.stringify(data),/10\.01|20\.00|cost|profit|purchase|markup/i);
            const profiles = await call(200,operator,"GET",undefined,undefined,"");
            assert.equal(profiles.buyer.name,buyer.name);
            assert.equal(profiles.guarantors[0].address,buyer.address);
            assert.equal((await row("SELECT status FROM inventory_units WHERE id=$1",[unit.inventoryUnitId])).status,"RESERVED");
        });
        await t.test("central audit failure rolls back terms, profiles, receipt and version",async()=>{
            const key = randomUUID();
            const clear = {version:3,items:[]};
            await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT fail_clear CHECK (action <> 'draft.commercial_cleared') NOT VALID");
            try { await call(500,manager,"PUT",clear,key); }
            finally { await pool.query("ALTER TABLE audit_logs DROP CONSTRAINT fail_clear"); }
            await stock(unit,"RESERVED",0);
            assert.equal((await call(200,operator)).quote.balance,"24.62");
            assert.equal((await call(200,operator,"GET",undefined,undefined,"")).buyer.name,buyer.name);
            assert.equal((await call(200,manager,"PUT",clear,key)).version,4);
            await stock(unit,"AVAILABLE",1);
            assert.deepEqual((await call(200,owner)).items,[]);
            await call(200,manager,"PUT",{version:4,mode:"cash",items:[unit]});
            assert.deepEqual((await call(200,owner)).quote,{sellingPrice:"20.00"});
            await api(409,manager,"../purchase-returns","POST",{purchaseId:purchase.id,reason:"Test",
                units:[{serialNumber:"draft-second"}]});
            await stock(unit,"RESERVED",0);
            assert.deepEqual((await call(200,operator)).quote,{sellingPrice:"20.00"});
            await call(204,operator,"DELETE",{version:5},undefined,"");
            await stock(unit,"AVAILABLE",1);
            assert.equal((await row("SELECT count(*) FROM sale_draft_items WHERE draft_id=$1",[draft.id])).count,"0");
            assert.equal((await row("SELECT count(*) FROM audit_logs WHERE entity_id=$1 AND action='draft.discarded'",[draft.id])).count,"1");
        });
    };
}
