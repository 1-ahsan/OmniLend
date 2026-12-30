import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {fixture} from "./collections-fixture.js";
import {getDashboardFinancials} from "../src/modules/dashboard/application/DashboardFinancials.js";

test("Financial dashboard in disposable PostgreSQL", async t=>{
    const {pool,migrate,owner,manager,operator,peer,otherManager,otherOwner,tenantId,branchId}=await fixture(t);
    await migrate("up",undefined,"016_.*",true);
    const client=await pool.connect();
    const query=(sql,args)=>client.query(sql,args);
    const dayStart="2027-01-01T19:00:00Z",dayEnd="2027-01-02T19:00:00Z";
    const earlier="2027-01-01T18:59:59Z";
    const all=["sales","collections","receivables","recovery","cashCustody","handovers","branches"];
    const read=(actor,authorizedSections=all,asOf=dayEnd)=>getDashboardFinancials({
        ...actor,client,dayStart,dayEnd,businessDate:"2027-01-02",asOf,authorizedSections
    });
    await query("BEGIN");
    try {
        await t.test("empty totals and section filtering",async()=>{
            assert.deepEqual(await read(owner,new Set(["sales","recovery"])),{
                sales:{todayCount:0,todayAmount:"0.00"},recovery:[]
            });
            assert.deepEqual(await read(operator,["branches","receivables"]),{});
            await assert.rejects(read({...operator,employeeId:null}),{statusCode:403});
        });
        // Load historical snapshots without firing workflow triggers in this disposable cluster.
        await query("SET LOCAL session_replication_role=replica");
        async function sale(actor,date,status,amount,mode="cash") {
            const id=randomUUID(),cancelled=status==="cancelled";
            await query(`INSERT INTO sales(id,tenant_id,branch_id,customer_id,operator_id,manager_id,
                source_draft_id,source_version,sale_mode,repayment_months,down_payment_due,policy_snapshot,
                sale_date,status,total_amount,cancelled_by,cancelled_at,cancellation_reason)
                VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,gen_random_uuid(),1,$6,$7,$8,
                '{"approval":{},"pricing":{},"duration":{},"participation":{}}',$9,$10,$11,$12,$13,$14)`,
            [id,actor.tenantId,actor.branchId,operator.employeeId,actor.employeeId,mode,mode==="cash"?null:2,
                mode==="cash"?amount:"10.00",date,status,amount,cancelled?owner.id:null,
                cancelled?date:null,cancelled?"cancelled":null]);
            return id;
        }
        const old=await sale(manager,earlier,"approved","110.00","installment");
        await query("UPDATE sales SET delivered_at=$2,delivered_by=$3 WHERE id=$1",[old,earlier,manager.id]);
        const cash=await sale(manager,dayStart,"completed","12.34");
        await sale(manager,dayStart,"cancelled","1000");
        await sale(manager,dayEnd,"approved","5");
        await sale(otherManager,dayStart,"approved","6.66");
        await query(`INSERT INTO sale_installments(tenant_id,sale_id,installment_no,due_date,amount,status)
            VALUES ($1,$2,3,'2026-12-31',40,'cancelled')`,[tenantId,old]);
        const line=randomUUID(),agent=randomUUID();
        await query(`INSERT INTO sale_installments(id,tenant_id,sale_id,installment_no,due_date,amount)
            VALUES ($1,$2,$3,1,'2027-01-01',50),(gen_random_uuid(),$2,$3,2,'2027-01-02',50)`,
        [line,tenantId,old]);
        await query(`INSERT INTO sale_recovery_assignments(tenant_id,sale_id,revision,recovery_agent_id,
            assigned_by,assigned_at,reason) VALUES ($1,$2,1,$3,$4,$5,null),($1,$2,2,$6,$4,$7,'transfer')`,
        [tenantId,old,peer.employeeId,owner.id,earlier,agent,dayStart]);
        async function receipt(id,amount,who,date,status="confirmed") {
            const payment=randomUUID(),reversed=status==="reversed";
            await query(`INSERT INTO payments(id,tenant_id,sale_id,received_by,amount,request_key,
                payment_date,status,confirmed_at,closed_by,closed_at,close_reason)
                VALUES ($1,$2,$3,$4,$5,gen_random_uuid(),$6,$7,$8,$9,$10,$11)`,
            [payment,tenantId,id,who.employeeId,amount,date,status,status==="recorded"?null:date,
                reversed?manager.employeeId:null,reversed?date:null,reversed?"error":null]);
            return payment;
        }
        const full=await receipt(cash,"12.34",peer,dayStart);
        await query(`INSERT INTO payment_allocations(tenant_id,sale_id,payment_id,kind,amount)
            VALUES ($1,$2,$3,'down_payment',12.34)`,[tenantId,cash,full]);
        const mixed=await receipt(old,"20.11",operator,dayStart);
        // A receipt recorded before Karachi midnight is credited on confirmation.
        await query("UPDATE payments SET payment_date=$1 WHERE id=$2",[earlier,mixed]);
        const reversed=await receipt(old,"30",operator,dayStart,"reversed");
        const late=await receipt(old,"1",operator,dayEnd);
        await receipt(old,"7",operator,dayStart,"recorded");
        await query(`INSERT INTO payment_allocations(tenant_id,sale_id,payment_id,kind,installment_id,amount)
            VALUES ($1,$2,$3,'down_payment',null,10),($1,$2,$3,'installment',$4,10.11),
            ($1,$2,$5,'installment',$4,30),($1,$2,$6,'installment',$4,1)`,
        [tenantId,old,mixed,line,reversed,late]);
        await query(`INSERT INTO cash_handovers(tenant_id,branch_id,operator_id,manager_id,request_key,
            amount,status,initiated_at,decided_at,counted_amount)
            VALUES ($1,$2,$3,$4,gen_random_uuid(),5,'confirmed',$5,$5,5),
            ($1,$2,$3,$4,gen_random_uuid(),2,'pending',$5,null,null),
            ($1,$2,$6,$4,gen_random_uuid(),3,'pending',$5,null,null)`,
        [tenantId,branchId,operator.employeeId,manager.employeeId,dayStart,peer.employeeId]);
        await query("SET LOCAL session_replication_role=origin");
        await t.test("approval and receipt windows, split allocations, reversal and due date",async()=>{
            const result=await read(manager);
            assert.deepEqual(result.sales,{todayCount:1,todayAmount:"12.34"});
            assert.deepEqual(result.collections,{todayAmount:"32.45"});
            assert.deepEqual(result.receivables,{outstandingAmount:"88.89",overdueAmount:"38.89",overdueCount:1});
            assert.deepEqual(result.cashCustody,{operatorAmount:"28.45",managerAmount:"5.00",availableAmount:"23.45"});
            assert.deepEqual(result.handovers,{pendingCount:2,pendingAmount:"5.00"});
            assert.equal(result.branches,undefined);
        });
        await t.test("operator branch count and personal receipts, reservations and custody",async()=>{
            assert.deepEqual(await read(operator),{
                sales:{todayCount:1},collections:{todayAmount:"20.11"},
                cashCustody:{operatorAmount:"16.11",availableAmount:"14.11"},
                handovers:{pendingCount:1,pendingAmount:"2.00"}
            });
        });
        await t.test("latest assignment only and snapshot cutoff",async()=>{
            const actor={...operator,role:"RECOVERY_AGENT",employeeId:agent};
            assert.deepEqual(await read(actor,all,dayStart),{recovery:[{
                employeeId:agent,activeSalesCount:1,overdueCount:1,overdueAmount:"39.89"
            }]});
            assert.deepEqual(await read({...actor,employeeId:peer.employeeId}),{recovery:[]});
        });
        await t.test("owner comparisons and isolation",async()=>{
            const result=await read(owner);
            assert.equal(result.sales.todayAmount,"19.00");
            assert.equal(result.branches.length,2);
            const reduced=await read(owner,["sales","collections","receivables","branches"]);
            assert.ok(reduced.branches.every(b=>!("cashCustody" in b) && !("handovers" in b)));
            assert.equal(result.branches.find(b=>b.branchId===branchId).sales.todayAmount,"12.34");
            assert.equal((await read(otherManager)).collections.todayAmount,"0.00");
            assert.deepEqual((await read(otherOwner)).branches,[]);
            assert.equal((await read(otherOwner)).sales.todayCount,0);
        });
    } finally {
        await query("ROLLBACK");
        client.release();
    }
});
