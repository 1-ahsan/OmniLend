import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import express from "express";
import { identityToken } from "./identity-token.js";

export async function paymentHttp(t, context, sales) {
    const {pool, sale, operator, peer, manager, otherManager, owner, otherOwner, branchId} = context;
    const {default:app} = await import("../src/app.js");
    const {authenticate} = await import("../src/system-foundations/authentication/index.js");
    const {receiptService,createCollectionsRoutes} = await import("../src/modules/collections/collections.module.js");
    const {moneyJson} = await import("../src/shared/presentation/moneyJson.js");
    const api = express();
    const clients = new Map();
    const adapter = {
        async lockReceivable(input, client) {
            clients.set(input.saleId,client);
            return sales.lockReceivable(input,client);
        },
        async syncCollectionState(input, client) {
            assert.equal(client,clients.get(input.saleId));
            assert.equal(client.getTransactionStatus(),"T");
            return sales.syncCollectionState(input,client);
        }
    };
    api.post("/test",moneyJson("amount"));
    api.use("/test",express.json(),authenticate,createCollectionsRoutes(adapter));
    api.use(app);
    api.use((error,req,res,next)=>res.status(error.statusCode || 500).json({message:error.message}));
    const server=api.listen(0,"127.0.0.1");
    await once(server,"listening");
    t.after(()=>server.close());
    async function call(status, actor, path, input, key) {
        const headers={"Content-Type":"application/json"};
        if (actor) headers.Authorization="Bearer "+identityToken({...actor,purpose:"access"});
        if (key) headers["Idempotency-Key"]=key;
        const response=await fetch("http://127.0.0.1:"+server.address().port+path,{
            method:input===undefined ? "GET" : "POST",headers,
            body:typeof input==="string" ? input : JSON.stringify(input)
        });
        const result=await response.json();
        assert.equal(response.status,status,path+" "+JSON.stringify(result));
        if (path.startsWith("/api/")) assert.equal(response.headers.get("cache-control"),"no-store");
        return result;
    }
    const base="/api/payments";
    const saleId=await sale();
    const input={saleId,amount:"8500.01"};
    const key=randomUUID();
    await call(401,null,base);
    await call(403,manager,base,input,key);
    await call(400,operator,base,input);
    await call(400,operator,base,{...input,receivedBy:peer.employeeId},key);
    await call(400,operator,base,'{"saleId":"'+saleId+'","amount":8500.001}',key);
    await call(404,operator,base,input,key);
    assert.equal((await pool.query("SELECT FROM payments WHERE sale_id=$1",[saleId])).rowCount,0);
    const {data:p}=await call(201,operator,"/test",input,key);
    assert.equal((await call(201,operator,"/test",input,key)).data.id,p.id);
    await call(409,operator,"/test",{...input,amount:"8501"},key);
    const path=base+"/"+p.id;
    await call(404,peer,path+"/confirm",{});
    await call(403,manager,path+"/confirm",{});
    await call(404,operator,path+"/confirm",{});
    await call(404,operator,path+"/receipt");
    assert.equal((await call(200,operator,path)).data.status,"recorded");
    const before=(await call(200,operator,base+"/balance")).data;
    assert.equal(before.amount,"0.00");
    const post=()=>call(200,operator,"/test/"+p.id+"/confirm",{});
    const results=await Promise.all([post(),post()]);
    assert.deepEqual(results[0],results[1]);
    assert.equal(results[0].data.status,"confirmed");
    assert.equal((await pool.query("SELECT FROM audit_logs WHERE entity_id=$1 AND action='payment.confirmed'",[p.id])).rowCount,1);
    await call(409,operator,path+"/void",{reason:"Wrong receipt"});
    const {data:receipt}=await call(200,operator,path+"/receipt");
    assert.equal(receipt.transactionId,p.id);
    assert.equal(receipt.amount,input.amount);
    assert.deepEqual(receipt.lines.map(line=>[line.kind,line.amount,line.dueDate,line.installmentAmount]),[
        ["down_payment","1000.00",null,null],
        ["installment","5000.00","2027-01-01","5000.00"],
        ["installment","2500.01","2027-02-01","5000.00"]
    ]);
    for (const viewer of [owner,manager,operator]) {
        assert.deepEqual((await call(200,viewer,path+"/receipt")).data,receipt);
        const payment=(await call(200,viewer,path)).data;
        assert.deepEqual(payment.allocations,receipt.lines);
        assert.equal(payment.request_key,undefined);
        const history=await call(200,viewer,base+"?saleId="+saleId+"&status=confirmed&limit=1");
        assert.equal(history.pagination.total,1);
        assert.equal(history.data[0].id,p.id);
    }
    for (const outsider of [peer,otherManager,otherOwner]) {
        await call(404,outsider,path);
        await call(404,outsider,path+"/receipt");
        assert.deepEqual((await call(200,outsider,base+"?saleId="+saleId)).data,[]);
        await assert.rejects(receiptService.get(outsider,"payment",p.id),{statusCode:404});
    }
    await assert.rejects(receiptService.get(operator,"constructor",p.id),{statusCode:404});
    await call(400,manager,base+"?branchId="+branchId);
    await call(400,operator,base+"?limit=101");
    await call(400,operator,base+"/balance?operatorId="+peer.employeeId);
    const suffix="/balance?operatorId="+operator.employeeId;
    await call(404,otherManager,base+suffix);
    await call(404,otherOwner,base+suffix+"&branchId="+branchId);
    for (const [actor,url] of [[operator,"/balance"],[manager,suffix],[owner,suffix+"&branchId="+branchId]])
        assert.equal((await call(200,actor,base+url)).data.amount,input.amount);
    const pending=(await call(201,operator,"/test",{saleId,amount:"1.00"},randomUUID())).data;
    const voidPath=base+"/"+pending.id+"/void";
    await call(404,peer,voidPath,{reason:"Duplicate"});
    await call(403,manager,voidPath,{reason:"Duplicate"});
    for (let attempt=0;attempt<2;attempt++)
        assert.equal((await call(200,operator,voidPath,{reason:"Duplicate"})).data.status,"voided");
    await call(404,manager,base+"/"+pending.id+"/receipt");
    await call(409,operator,voidPath,{reason:"Different"});
    const page=await call(200,operator,base+"?saleId="+saleId+"&page=2&limit=1");
    assert.equal(page.pagination.total,2);
    assert.equal(page.data[0].id,p.id);
    assert.equal((await call(200,operator,base+"/balance")).data.amount,input.amount);

    const {rows:[grant]}=await pool.query(`DELETE FROM role_permissions WHERE role_id=(SELECT id FROM roles WHERE name='MANAGER')
        AND permission_id=(SELECT id FROM permissions WHERE code='payment:view') RETURNING *`);
    try {
        await call(403,manager,path);
        await assert.rejects(receiptService.get(manager,"payment",p.id),{statusCode:403});
    } finally {
        await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES ($1,$2)",[grant.role_id,grant.permission_id]);
    }
}
