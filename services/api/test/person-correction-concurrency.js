import assert from "node:assert/strict";
import { waitForBlock } from "./purchase-concurrency.js";

export async function correctionConcurrency(t,ctx) {
    const {pool,row,request,call,root,body,manager,operator,operators,service,eligible,payload,tenant} = ctx;
    const [author] = operators;
    const reasonCode = "REQUESTER_UNAVAILABLE";
    const reject = (path,version) => call(200,manager,"POST",path+"/reject",{version,reasonCode});
    await t.test("simultaneous requests in two branches produce exactly one pending proposal",async () => {
        const actors = [author,operator];
        const results = await Promise.all(actors.map(actor=>request(actor,"POST",root,body)));
        assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
        const index = results.findIndex(r=>r.status===201);
        await call(200,actors[index],"POST",root+"/"+results[index].data.id+"/withdraw",{version:1});
    });
    await t.test("sale eligibility holds locks through commit, blocks on pending guarantors",async () => {
        const client = await pool.connect();
        const target = await row("SELECT person_id FROM guarantors WHERE tenant_id=$1 AND person_id<>$2 LIMIT 1",[tenant,body.personId]);
        try {
            await client.query("BEGIN");
            const ids = [target.person_id,body.personId].sort().reverse();
            const result = await service.assertSaleApprovalEligible(manager,ids,client);
            assert.deepEqual(result.map(r=>r.id),ids.slice().sort());
            const create = request(author,"POST",root,{...body,personId:target.person_id});
            await waitForBlock(client);
            await client.query("COMMIT");
            const created = await create;
            assert.equal(created.status,201);
            await assert.rejects(eligible(ids),{statusCode:409});
            await reject(root+"/"+created.data.id,1);
            await eligible(ids);
        } finally {
            await client.query("ROLLBACK");
            client.release();
        }
    });
    await t.test("concurrent edit, withdrawal and approval serialize against one version",async () => {
        const target = await row("SELECT id FROM persons WHERE tenant_id=$1 AND id<>$2 ORDER BY id LIMIT 1",[tenant,body.personId]);
        for (const pair of [["edit","edit"],["edit","withdraw"],["edit","approve"],["approve","withdraw"],
            ["approve","reject"],["approve","approve"]]) {
            const current = await row("SELECT version FROM persons WHERE id=$1",[target.id]);
            const data = {personId:target.id,personVersion:current.version,changes:{name:"Concurrency "+current.version}};
            const r = await call(201,author,"POST",root,data);
            const path = root+"/"+r.id;
            await call(200,manager,"GET",path);
            const run = (action,i) => action==="edit" ?
                request(author,"PATCH",path,{version:1,changes:{address:"Edit "+i}}) :
                request(action==="withdraw"?author:manager,"POST",path+"/"+action,
                    action==="reject" ? {version:1,reasonCode} : {version:1});
            const results = await Promise.all(pair.map(run));
            assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
            const winner = results.find(r=>r.status===200).data;
            if (winner.status==="pending") await reject(path,2);
            assert.equal(await payload(r.id),undefined);
            const after = await row("SELECT version FROM persons WHERE id=$1",[target.id]);
            assert.equal(after.version,current.version+Number(winner.status==="approved"));
        }
    });
    await t.test("branch closure winning the lock prevents a new request",async () => {
        const client = await pool.connect();
        try {
            for (const change of ["status='inactive'","deleted_at=now()"]) {
                await client.query("BEGIN");
                await client.query("SELECT FROM tenants WHERE id=$1 FOR UPDATE",[tenant]);
                const employees = await client.query(`UPDATE employees SET employment_status='inactive'
                    WHERE tenant_id=$1 AND branch_id=$2 AND employment_status='active' RETURNING id`,
                    [tenant,manager.branchId]);
                await client.query("UPDATE branches SET "+change+" WHERE id=$1",[manager.branchId]);
                const attempt = request(author,"POST",root,body);
                await waitForBlock(client);
                await client.query("COMMIT");
                assert.equal((await attempt).status,403);
                await client.query("UPDATE branches SET status='active',deleted_at=NULL WHERE id=$1",[manager.branchId]);
                await client.query("UPDATE employees SET employment_status='active' WHERE id=ANY($1::uuid[])",
                    [employees.rows.map(e=>e.id)]);
                for (const actor of [manager,...operators])
                    actor.token_version = (await row("SELECT token_version FROM users WHERE id=$1",[actor.id])).token_version;
            }
        } finally {
            await client.query("ROLLBACK");
            client.release();
        }
    });
    await t.test("pending corrections prevent soft deletion and deactivation even without active employees",async () => {
        const r = await call(201,author,"POST",root,body);
        const client = await pool.connect();
        try {
            for (const change of ["status='inactive'","deleted_at=now()"]) {
                await client.query("BEGIN");
                await client.query("UPDATE employees SET employment_status='inactive' WHERE tenant_id=$1 AND branch_id=$2",
                    [tenant,manager.branchId]);
                await assert.rejects(client.query("UPDATE branches SET "+change+" WHERE id=$1",[manager.branchId]),
                    {constraint:"pending_branch_corrections"});
                await client.query("ROLLBACK");
            }
        } finally {
            await client.query("ROLLBACK");
            client.release();
        }
        await pool.query("UPDATE employees SET employment_status='inactive' WHERE id=$1",[author.employeeId]);
        try {
            await reject(root+"/"+r.id,1);
            assert.equal(await payload(r.id),undefined);
        } finally {
            await pool.query("UPDATE employees SET employment_status='active' WHERE id=$1",[author.employeeId]);
            author.token_version = (await row("SELECT token_version FROM users WHERE id=$1",[author.id])).token_version;
        }
    });
}
