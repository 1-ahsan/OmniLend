import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PostgresUnitOfWork } from "../src/config/PostgresUnitOfWork.js";

export async function inventoryCostTests(t, {pool,row,inventoryService,manager,receiver,foreignManager,
    api,branch,destination,body,product,corrected,auto}) {
    const uow = new PostgresUnitOfWork(pool);
    const actor = async user => ({...user,role:"MANAGER",...await row(`SELECT u.token_version,e.id AS "employeeId",e.branch_id AS "branchId"
        FROM employees e JOIN users u ON u.employee_id=e.id AND u.tenant_id=e.tenant_id WHERE u.id=$1`,[user.id])});
    const source = await actor(manager), target = await actor(receiver), foreign = await actor(foreignManager);
    const resolve = (user,items) => uow.execute(client=>inventoryService.resolveUnitCosts(user,items,client));
    const units = async purchase => (await pool.query(`SELECT id AS "inventoryUnitId",product_id AS "productId"
        FROM inventory_units WHERE tenant_id=$1 AND purchase_id=$2 ORDER BY product_id,line_position`,
        [manager.tenantId,purchase.id])).rows;

    await t.test("commercial costs follow corrected lines across products without modifying inventory",async()=>{
        const [first] = await units(corrected);
        const others = await units(auto);
        const input = [first,...others.reverse()];
        const state = async () => (await pool.query(`SELECT u.*, b.quantity,
            (SELECT count(*) FROM inventory_movements m WHERE m.inventory_unit_id=u.id) AS movements
            FROM inventory_units u JOIN branch_inventory b USING(tenant_id,branch_id,product_id)
            WHERE u.id=ANY($1::uuid[]) ORDER BY u.id`,[input.map(item=>item.inventoryUnitId)])).rows;
        const before = await state();
        const results = await resolve(source,input);
        assert.equal(results.length,4);
        assert.deepEqual(results.map(r=>r.inventoryUnitId),input.map(r=>r.inventoryUnitId));
        assert.equal(results[0].unitCost,"0.30");
        assert.equal(results[0].purchaseItemId,corrected.items[0].id);
        for (const item of results.slice(1)) assert.equal(item.unitCost,item.productId===product.id?"0.10":"12.12");
        assert.deepEqual(await state(),before);
        await assert.rejects(resolve(source,[first,{...others[0],productId:randomUUID()}]),{statusCode:409});
        await assert.rejects(resolve(target,[first]),{statusCode:409});
        await assert.rejects(resolve(foreign,[first]),{statusCode:409});
        for (const patch of [{employeeId:randomUUID()},{branchId:destination},{tenantId:foreign.tenantId}])
            await assert.rejects(resolve({...source,...patch},[first]),{statusCode:403});
        for (const code of ["purchase:view","inventory:view"]) {
            await uow.execute(async client=>{
                const grant = await client.query(`DELETE FROM role_permissions rp USING roles r,permissions p
                    WHERE rp.role_id=r.id AND rp.permission_id=p.id AND r.name='MANAGER' AND p.code=$1 RETURNING rp.*`,[code]);
                assert.equal(grant.rowCount,1);
                await assert.rejects(inventoryService.resolveUnitCosts(source,[first],client),{statusCode:403});
                await client.query("INSERT INTO role_permissions(role_id,permission_id) VALUES($1,$2)",
                    [grant.rows[0].role_id,grant.rows[0].permission_id]);
            });
        }
    });

    await t.test("commercial cost follows the original purchase through transfer and rejects unavailable units",async()=>{
        const input = body("cost-transfer");
        input.items[0].unitCost="83.07";
        const purchase = (await api(manager,"","POST",input,201)).data;
        const selection = await units(purchase);
        const original = await resolve(source,selection);
        assert.equal(original[0].unitCost,"83.07");
        assert.equal(original[0].originBranchId,branch);
        const base = "/../stock-transfers";
        const doc = (await api(target,base,"POST",{sourceBranchId:branch,items:[{productId:product.id,quantity:1}]},201)).data;
        const path = base+"/"+doc.id;
        const approved = (await api(manager,path+"/approve","POST",{version:doc.version,
            items:[{transferItemId:doc.items[0].id,unitIds:[selection[0].inventoryUnitId]}]})).data;
        await assert.rejects(resolve(source,selection),{statusCode:409});
        const dispatched = (await api(manager,path+"/dispatch","POST",{version:approved.version})).data;
        await assert.rejects(resolve(source,selection),{statusCode:409});
        await api(target,path+"/receive","POST",{version:dispatched.version,units:[{serialNumber:"cost-transfer"}]});
        assert.deepEqual(await resolve(target,selection),original);
        await assert.rejects(resolve(source,selection),{statusCode:409});
        const claimed = (await api(manager,"","POST",body("cost-claimed"),201)).data;
        await api(manager,"/../purchase-returns","POST",{purchaseId:claimed.id,reason:"Return",
            units:[{serialNumber:"cost-claimed"}]},201);
        await assert.rejects(resolve(source,await units(claimed)),{statusCode:409});
    });
}
