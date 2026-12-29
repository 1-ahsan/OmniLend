import { reversalTests } from "./collections-reversals.js";
import { handoverTests } from "./collections-handovers.js";
import { paymentHttp } from "./collections-http.js";
import { waitForBlock } from "./purchase-concurrency.js";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fixture } from "./collections-fixture.js";

test("Collections in disposable PostgreSQL", async t=>{
    const context=await fixture(t);
    const {pool,migrate,sale,tenantId,operator}=context;
    const legacy=await sale();
    const old=(await pool.query(`INSERT INTO payments(tenant_id,sale_id,received_by,amount,payment_method,installment_id)
        SELECT $1,$2,$3,42.31,'card',id FROM sale_installments WHERE sale_id=$2 AND installment_no=1 RETURNING *`,
        [tenantId,legacy,operator.employeeId])).rows;
    const snapshot=async()=> (await pool.query("SELECT * FROM payments")).rows;
    await t.test("upgrade, rollback and reapply without rewriting history",async()=>{
        await migrate();
        const expected=old.map(p=>({...p,status:"legacy",request_key:null,confirmed_at:null,
            closed_at:null,closed_by:null,close_reason:null}));
        assert.deepEqual(await snapshot(),expected);
        await migrate("down",5);
        assert.deepEqual(await snapshot(),old);
        await migrate();
        assert.deepEqual(await snapshot(),expected);
        assert.equal((await pool.query("SELECT FROM payment_allocations")).rowCount,0);
        await assert.rejects(pool.query("DELETE FROM payments"),{code:"23514"});
    });
    await t.test("068 before 070, including upgrade of an already migrated 2C fixture",async()=>{
        const grants=()=>pool.query("SELECT FROM role_permissions rp JOIN permissions p ON p.id=rp.permission_id WHERE p.code LIKE 'cash_handover:%'");
        assert.equal((await grants()).rowCount,6);
        await migrate("down",3);
        assert.equal((await grants()).rowCount,0);
        await migrate("up",undefined,"(016|068|069)_.*");
        assert.equal((await pool.query("SELECT FROM permissions WHERE code LIKE 'payment:%'")).rowCount,4);
        await assert.rejects(migrate(),/068_cash_handovers is preceding already run migration 070_payment_permissions/);
        await migrate("down",1,"(016|068|069)_.*");
        await migrate("up",undefined,"(016|069)_.*");
        await assert.rejects(migrate(),/069_payment_reversals is preceding already run migration 070_payment_permissions/);
        await migrate("down",1,"(016|069)_.*");
        await migrate();
        assert.equal((await grants()).rowCount,6);
        assert.equal((await pool.query("SELECT FROM cash_handovers")).rowCount,0);
        assert.equal((await snapshot())[0].id,old[0].id);
    });
    const {createPaymentService}=await import("../src/modules/collections/collections.module.js");
    const {peer,manager,branchId}=context;
    const rows=async (sql,args=[]) => (await pool.query(sql,args)).rows;
    const sales={
        async lockReceivable({tenantId,branchId,saleId},client) {
            const {rows:[s]}=await client.query(`SELECT id AS "saleId",branch_id AS "branchId",
                customer_id AS "customerId",total_amount AS "totalAmount",status
                FROM sales WHERE tenant_id=$1 AND branch_id=$2 AND id=$3 FOR UPDATE`,[tenantId,branchId,saleId]);
            if (!s) return null;
            const installments=(await client.query(`SELECT id,installment_no AS "installmentNo",
                due_date::text AS "dueDate",amount,status FROM sale_installments
                WHERE tenant_id=$1 AND sale_id=$2 ORDER BY due_date,installment_no,id FOR UPDATE`,
                [tenantId,saleId])).rows;
            return {...s,requiredDownPayment:"1000.00",businessDate:"2027-01-01",installments};
        },
        async syncCollectionState(state,client) {
            for (const line of state.installments) {
                await client.query("UPDATE sale_installments SET status=$1 WHERE tenant_id=$2 AND sale_id=$3 AND id=$4",
                    [line.status,state.tenantId,state.saleId,line.id]);
            }
            return {outstanding:state.outstanding};
        }
    };
    const service=createPaymentService(sales);
    const record=(saleId,amount,requestKey=randomUUID())=>service.record(operator,{saleId,amount,requestKey});
    const confirm=id=>service.confirm(operator,id);
    const grant=async code=>pool.query(`INSERT INTO role_permissions(role_id,permission_id)
        SELECT r.id,p.id FROM roles r,permissions p WHERE r.name='DATA_OPERATOR' AND p.code=$1`,[code]);
    const id=await sale();
    await t.test("070 grants and rollback",async()=>{
        const permissions=()=>rows(`SELECT r.name,p.code FROM role_permissions rp
            JOIN roles r ON r.id=rp.role_id JOIN permissions p ON p.id=rp.permission_id
            WHERE p.code LIKE 'payment:%' ORDER BY r.name,p.code`);
        await migrate("down",1);
        assert.deepEqual(await permissions(),[{name:"MANAGER",code:"payment:reverse"}]);
        await migrate("down",1);
        assert.deepEqual(await permissions(),[]);
        await assert.rejects(record(id,"1000"),{statusCode:403});
        await migrate();
        assert.deepEqual(await permissions(),[
            ...["confirm","record","view","void"].map(action=>({name:"DATA_OPERATOR",code:"payment:"+action})),
            {name:"MANAGER",code:"payment:reverse"},{name:"MANAGER",code:"payment:view"},{name:"OWNER",code:"payment:view"}
        ]);
    });
    await t.test("scope, missing approval, legacy quarantine and monetary validation",async()=>{
        await assert.rejects(record(legacy,"1000"),{statusCode:409});
        await assert.rejects(service.record(manager,{}),{statusCode:403});
        for (const actor of [{...operator,tenantId:randomUUID()},{...operator,branchId:randomUUID()}])
            await assert.rejects(service.record(actor,{saleId:id,amount:"1000",requestKey:randomUUID()}),
                e=>[401,403].includes(e.statusCode));
        for (const amount of ["0","-1","NaN","1000.001",1000,"1000000000000.00"])
            await assert.rejects(record(id,amount),{statusCode:400});
        for (const amount of ["999.99","11000.01"]) await assert.rejects(record(id,amount),{statusCode:409});
        const pending=await sale();
        await pool.query("UPDATE sales SET status='pending_approval' WHERE id=$1",[pending]);
        await assert.rejects(record(pending,"1000"),{statusCode:409});
    });
    const key=randomUUID();
    const [down,copy]=await Promise.all([record(id,"1000",key),record(id,"1000.00",key)]);
    assert.equal(copy.id,down.id);
    await t.test("authorized replay and single confirmation under contention",async()=>{
        await assert.rejects(record(id,"1001",key),{statusCode:409});
        await assert.rejects(service.confirm(peer,down.id),{statusCode:404});
        await pool.query(`DELETE FROM role_permissions WHERE role_id=(SELECT id FROM roles WHERE name='DATA_OPERATOR')
            AND permission_id=(SELECT id FROM permissions WHERE code='payment:confirm')`);
        await assert.rejects(confirm(down.id),{statusCode:403});
        await grant("payment:confirm");
        const posted=await Promise.all([confirm(down.id),confirm(down.id)]);
        assert.deepEqual(posted[0],posted[1]);
        assert.deepEqual(await rows("SELECT kind,amount FROM payment_allocations WHERE payment_id=$1",[down.id]),
            [{kind:"down_payment",amount:"1000.00"}]);
        assert.equal((await rows("SELECT FROM audit_logs WHERE entity_id=$1",[down.id])).length,2);
        assert.equal((await rows("SELECT FROM notifications WHERE entity_id=$1",[down.id])).length,2);
    });
    await t.test("7500 January advance, competing final receipts, unchanged terms and custody",async()=>{
        const first=await record(id,"7500");
        await confirm(first.id);
        const schedule=()=>rows(`SELECT i.amount,i.due_date::text,i.status,sum(a.amount) paid
            FROM sale_installments i LEFT JOIN payment_allocations a ON i.id=a.installment_id
            WHERE i.sale_id=$1 GROUP BY i.id ORDER BY i.due_date`,[id]);
        assert.deepEqual(await schedule(),[
            {amount:"5000.00",due_date:"2027-01-01",status:"paid",paid:"5000.00"},
            {amount:"5000.00",due_date:"2027-02-01",status:"partial",paid:"2500.00"}]);
        await assert.rejects(record(id,"2500.01"),{statusCode:409});
        const pair=await Promise.all([record(id,"2500"),record(id,"2500")]);
        const results=await Promise.allSettled(pair.map(p=>confirm(p.id)));
        const loser=results.findIndex(r=>r.status==="rejected");
        assert.equal(results[loser].reason.statusCode,409);
        const winner=results[1-loser].value;
        await service.void(operator,pair[loser].id,"Already settled");
        await assert.rejects(confirm(pair[loser].id),{statusCode:409});
        await assert.rejects(service.void(operator,winner.id,"Cannot void"),{statusCode:409});
        assert.equal((await schedule())[1].paid,"5000.00");
        assert.deepEqual(await rows(`SELECT actor_user_id,new_values->>'custody' AS cash FROM audit_logs
            WHERE entity_id=$1 AND action='payment.confirmed'`,[winner.id]),
            [{actor_user_id:operator.id,cash:"11000.00"}]);
        assert.deepEqual(await rows(`SELECT FROM payments p LEFT JOIN payment_allocations a ON a.payment_id=p.id
            WHERE p.status='confirmed' GROUP BY p.id HAVING sum(a.amount) IS DISTINCT FROM p.amount`),[]);
    });
    await t.test("audit failure rolls back staged splits, Sales, status and notifications",async()=>{
        const saleId=await sale();
        const p=await record(saleId,"1000.01");
        await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT reject_test CHECK(action<>'payment.confirmed') NOT VALID");
        try { await assert.rejects(confirm(p.id),{code:"23514",constraint:"reject_test"}); }
        finally { await pool.query("ALTER TABLE audit_logs DROP CONSTRAINT reject_test"); }
        assert.deepEqual(await rows("SELECT status FROM payments WHERE id=$1",[p.id]),[{status:"recorded"}]);
        assert.equal((await rows("SELECT FROM payment_allocations WHERE payment_id=$1",[p.id])).length,0);
        assert.equal((await rows("SELECT FROM sale_installments WHERE sale_id=$1 AND status<>'pending'",[saleId])).length,0);
        assert.equal((await rows("SELECT FROM notifications WHERE entity_id=$1",[p.id])).length,1);
        await confirm(p.id);
        assert.deepEqual(await rows("SELECT amount FROM payment_allocations WHERE payment_id=$1 AND installment_id IS NOT NULL",[p.id]),
            [{amount:"0.01"}]);
    });
    await t.test("database rejects unposted, unbalanced, mutable and unrelated allocations",async()=>{
        const p=await record(await sale(),"1000");
        const insert=`INSERT INTO payment_allocations(tenant_id,sale_id,payment_id,kind,amount)
            VALUES ($1,$2,$3,'down_payment',1000)`;
        await assert.rejects(pool.query(insert,[tenantId,p.saleId,p.id]),{code:"23514"});
        await assert.rejects(pool.query(insert,[tenantId,id,p.id]),{code:"23514"});
        await assert.rejects(pool.query(insert,[randomUUID(),p.saleId,p.id]),{code:"23514"});
        await assert.rejects(pool.query("UPDATE payments SET status='confirmed',confirmed_at=clock_timestamp() WHERE id=$1",
            [p.id]),{code:"23514"});
        await assert.rejects(pool.query("UPDATE payment_allocations SET amount=10"),{code:"23514"});
        await assert.rejects(migrate("down",4),/Cannot discard allocation history/);
        await migrate();
    });
    await t.test("direct SQL cannot split the required down payment or exceed an installment",async()=>{
        const saleId=await sale();
        const p=await record(saleId,"1000");
        const client=await pool.connect();
        async function rejectSplit(paymentId,down,part) {
            await client.query("BEGIN");
            try {
                if (down) await client.query(`INSERT INTO payment_allocations(tenant_id,sale_id,payment_id,kind,amount)
                    VALUES ($1,$2,$3,'down_payment',$4)`,[tenantId,saleId,paymentId,down]);
                await client.query(`INSERT INTO payment_allocations(tenant_id,sale_id,payment_id,kind,installment_id,amount)
                    SELECT tenant_id,sale_id,$2,'installment',id,$3 FROM sale_installments
                    WHERE sale_id=$1 AND installment_no=1`,[saleId,paymentId,part]);
                await assert.rejects(client.query("UPDATE payments SET status='confirmed',confirmed_at=clock_timestamp() WHERE id=$1",
                    [paymentId]),{code:"23514"});
            } finally { await client.query("ROLLBACK"); }
        }
        try {
            await rejectSplit(p.id,"999.99","0.01");
            await confirm(p.id);
            const advance=await record(saleId,"5000.01");
            await rejectSplit(advance.id,null,"5000.01");
        } finally { client.release(); }
    });
    await t.test("tenant lock serializes confirmation with deactivation and soft deletion",async()=>{
        for (const deleted of [false,true]) {
            const p=await record(await sale(),"1000");
            const client=await pool.connect();
            try {
                await client.query("BEGIN");
                await client.query("SELECT FROM tenants WHERE id=$1 FOR UPDATE",[tenantId]);
                await client.query("SELECT FROM branches WHERE id=$1 FOR UPDATE",[branchId]);
                const attempt=confirm(p.id);
                await waitForBlock(client);
                // Cash must clear before the branch can close.
                await assert.rejects(client.query(`UPDATE branches SET status='inactive',
                    deleted_at=CASE WHEN $2 THEN now() ELSE NULL END WHERE id=$1`,[branchId,deleted]),
                    {code:"23514",constraint:"unsettled_operator_cash"});
                await client.query("ROLLBACK");
                assert.equal((await attempt).status,"confirmed");
            } finally {
                if (client.getTransactionStatus()!=="I") await client.query("ROLLBACK");
                client.release();
            }
        }
    });
    await t.test("payment HTTP, scoped history, receipt data and production Sales gates",
        child=>paymentHttp(child,{...context,operator:peer,peer:operator},sales));
    const extension=await import("../../database/migrations/074_manager_handovers.js");
    await extension.up({sql:sql=>pool.query(sql)});
    await t.test("aggregate custody and handovers",child=>handoverTests(child,context,service));
    await t.test("grant revoked during tenant lock wait prevents posting",async()=>{
        const p=await record(await sale(),"1000");
        const client=await pool.connect();
        try {
            await client.query("BEGIN");
            await client.query("SELECT FROM tenants WHERE id=$1 FOR UPDATE",[tenantId]);
            const attempt=confirm(p.id);
            await waitForBlock(client);
            await client.query(`DELETE FROM role_permissions WHERE role_id=(SELECT id FROM roles WHERE name='DATA_OPERATOR')
                AND permission_id=(SELECT id FROM permissions WHERE code='payment:confirm')`);
            await client.query("COMMIT");
            await assert.rejects(attempt,{statusCode:403});
            assert.deepEqual(await rows("SELECT status FROM payments WHERE id=$1",[p.id]),[{status:"recorded"}]);
        } finally {
            if (client.getTransactionStatus()!=="I") await client.query("ROLLBACK");
            client.release();
        }
    });
    await grant("payment:confirm");
    await t.test("Manager corrections and lifecycle",child=>reversalTests(child,context,sales));
});
