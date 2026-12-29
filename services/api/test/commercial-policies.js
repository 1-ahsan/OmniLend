import { randomUUID } from "node:crypto";
import { quotationTests } from "./quotation-postgres.js";
import assert from "node:assert/strict";
import { runner } from "node-pg-migrate";
import { identityToken } from "./identity-token.js";
import { changeDuringWrite } from "./platform-authorization.js";

export async function commercialPolicyTests(t, {pool,row,migration,base,owner,outsider,manager,peer,foreign,operator,tenant}) {
    // The shared Person fixture is at 054. Restore its exact boundary after these tests.
    const options = { ...migration, ignorePattern:"(016|055|056|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*" };
    await runner({...options,direction:"up"});
    const pricing = { minimumCashMarkupPercent:"5.25", minimumInstallmentMarkupPercent:"12.00", minimumDownPaymentPercent:"25.00" };
    const duration = { minimumMonths:3, maximumMonths:18 };
    async function send(actor, resource, method="GET", body) {
        const response = await fetch(base+"/organization-policies/"+resource, {method, headers:{
            Authorization:"Bearer "+identityToken(actor), "Content-Type":"application/json","Idempotency-Key":randomUUID()
        },body:typeof body === "string" ? body : JSON.stringify(body)});
        return {status:response.status,...await response.json()};
    }
    async function call(expected,...args) {
        const response = await send(...args);
        assert.equal(response.status,expected,args[1]+" "+JSON.stringify(response));
        return response.data;
    }
    await t.test("commercial-pricing:manage rechecks grants and sessions after middleware", async () => {
        const attempt = () => send(owner,"commercial-pricing","POST",pricing);
        assert.equal((await changeDuringWrite(pool, owner.id, attempt, "commercial-pricing:manage")).status, 403);
        assert.equal((await changeDuringWrite(pool, owner.id, attempt)).status, 401);
        owner.token_version = (await row("SELECT token_version FROM users WHERE id=$1", [owner.id])).token_version;
    });
    await t.test("pricing HTTP rejects excess decimal places before JSON normalization", async () => {
        for (const key of Object.keys(pricing)) {
            const limit = key === "minimumDownPaymentPercent" ? "100" : "1000";
            for (const token of ["0.000", "1.230", limit+".00000000000001", limit+".01"]) {
                const body = JSON.stringify({...pricing,[key]:"TOKEN"}).replace('"TOKEN"',token);
                await call(400,owner,"commercial-pricing","POST",body);
            }
        }
    });
    await t.test("sale policy defaults, scope, validation and atomic audit",async()=>{
        const path="../policies/sale-approval";
        const defaults={minimumGuarantors:0,dueDay:1};
        const next={minimumGuarantors:2,dueDay:31};
        assert.deepEqual(await call(200,owner,path),defaults);
        for (const actor of [manager,operator]) {
            await call(403,actor,path);
            await call(403,actor,path,"PUT",next);
        }
        for (const invalid of [{dueDay:32},{dueDay:0},{minimumGuarantors:-1},{minimumGuarantors:0.1},{tenantId:tenant}])
            await call(400,owner,path,"PUT",{...next,...invalid});
        assert.deepEqual(await call(200,owner,path,"PUT",next),next);
        assert.deepEqual(await call(200,owner,path),next);
        assert.deepEqual(await call(200,outsider,path),defaults);
        assert.ok(await row("SELECT FROM audit_logs WHERE tenant_id=$1 AND action='sale-policy.updated'",[tenant]));
        await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT fail_policy CHECK(action <> 'sale-policy.updated') NOT VALID");
        try { await call(500,owner,path,"PUT",defaults); }
        finally { await pool.query("ALTER TABLE audit_logs DROP CONSTRAINT fail_policy"); }
        assert.deepEqual(await call(200,owner,path),next);
    });
    const migrateStock = direction => runner({...options,direction,count:1});
    const verifyQuotes = await quotationTests(t,{pool,row,migrateStock,manager,operator,peer,foreign,owner,base,api:call});
    for (const [resource,input,next] of [
        ["commercial-pricing",{minimumCashMarkupPercent:"1000.00",minimumInstallmentMarkupPercent:"1000.00",
            minimumDownPaymentPercent:"100.00"},{...pricing,minimumCashMarkupPercent:0}],
        ["installment-duration",duration,{...duration,minimumMonths:6}]
    ]) {
        const effective = resource+"/effective";
        await t.test(resource+" requires explicit configuration and tenant-scoped grants", async () => {
            assert.deepEqual(await call(200,owner,effective),{configured:false,source:null,policy:null});
            for (const body of [{}, {...input,tenantId:tenant}, {...input,branchId:null},
                resource==="commercial-pricing" ? {...input,minimumCashMarkupPercent:1.234} : {...input,minimumMonths:19}])
                await call(400,owner,resource,"POST",body);
            for (const actor of [manager,operator]) await call(403,actor,resource,"POST",input);
            const saved = await call(201,owner,resource,"POST",input);
            for (const actor of [manager,peer,operator]) {
                assert.deepEqual((await call(200,actor,effective)).policy,saved);
                assert.deepEqual((await call(200,actor,resource)).items,[saved]);
                await call(403,actor,resource+"/"+saved.id,"PUT",next);
            }
            for (const key of Object.keys(input)) assert.equal(saved[key],input[key]);
            await call(409,owner,resource,"POST",input);
            await call(409,outsider,resource+"/"+saved.id,"PUT",next);
            assert.equal((await call(200,outsider,effective)).policy,null);
            assert.deepEqual((await call(200,outsider,resource)).items,[]);
            await call(201,outsider,resource,"POST",next);
            assert.deepEqual((await call(200,owner,effective)).policy,saved);
            const grant = await row(`DELETE FROM role_permissions WHERE permission_id=(SELECT id FROM permissions
                WHERE code=$1) AND role_id=(SELECT id FROM roles WHERE name='DATA_OPERATOR') RETURNING *`,[resource+":view"]);
            try { await call(403,operator,effective); }
            finally { await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES($1,$2)",[grant.role_id,grant.permission_id]); }
        });
        if (resource==="commercial-pricing") await verifyQuotes(resource);
        await t.test(resource+" concurrent replacements serialize and audit atomically", async () => {
            const previous = (await call(200,owner,effective)).policy;
            const path = resource+"/"+previous.id;
            for (const table of ["audit_logs","notifications"]) {
                await pool.query(`ALTER TABLE ${table} ADD CONSTRAINT policy_failure CHECK(false) NOT VALID`);
                try { await call(500,owner,path,"PUT",next); }
                finally { await pool.query(`ALTER TABLE ${table} DROP CONSTRAINT policy_failure`); }
                assert.deepEqual((await call(200,owner,effective)).policy,previous);
            }
            const results = await Promise.all([send(owner,path,"PUT",next),send(owner,path,"PUT",next)]);
            assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
            const saved = results.find(r=>r.status===200).data;
            await call(409,owner,path,"PUT",input);
            const history = (await call(200,owner,resource)).items;
            assert.deepEqual(history,[saved,{...previous,effectiveTo:saved.effectiveFrom}]);
            assert.equal(saved.effectiveTo,null);
            assert.equal((await call(200,manager,resource+"?page=2&limit=1")).items[0].id,previous.id);
            const logs = await pool.query("SELECT * FROM audit_logs WHERE tenant_id=$1 AND entity_type=$2",[tenant,resource]);
            assert.equal(logs.rowCount,2);
            assert.ok(logs.rows.every(log=>log.actor_user_id===owner.id && log.metadata.important));
        });
        if (resource==="installment-duration") await verifyQuotes(resource);
    }
    await t.test("database checks percentage scale, lower bounds and down-payment ceiling", async () => {
        const insert = `INSERT INTO commercial_pricing_policies
            (tenant_id,created_by,cash_markup,installment_markup,down_payment,effective_from,effective_to)
            VALUES ($1,$2,$3,$4,$5,'2001-01-01','2002-01-01')`;
        for (const values of [["1000.01",0,0],[0,"1000.01",0],["-0.01",0,0],[0,"-0.01",0],[0,0,"-0.01"],[0,0,"100.01"],
            ["1.230",0,0],[0,"0.001",0],[0,0,"99.999"]]) {
            await assert.rejects(pool.query(insert,[tenant,owner.id,...values]),{code:"23514"});
        }
        await pool.query(insert,[tenant,owner.id,"0.00","0.00","0.00"]);
    });
    await t.test("058 rejects overlapping periods, invalid precision, ranges and cross-tenant actors",async()=>{
        const sql = `INSERT INTO commercial_pricing_policies(tenant_id,created_by,cash_markup,installment_markup,
            down_payment,effective_from) VALUES($1,$2,$3,1,1,clock_timestamp())`;
        await assert.rejects(pool.query(sql,[tenant,owner.id,1]),{code:"23P01"});
        await assert.rejects(pool.query(sql,[tenant,owner.id,"0.001"]),{code:"23514"});
        await assert.rejects(pool.query(`INSERT INTO installment_duration_policies(tenant_id,created_by,
            minimum_months,maximum_months,effective_from) VALUES($1,$2,4,3,clock_timestamp())`,[tenant,owner.id]),{code:"23514"});
        await assert.rejects(pool.query(`INSERT INTO installment_duration_policies(tenant_id,created_by,
            minimum_months,maximum_months,effective_from,effective_to)
            VALUES($1,$2,1,3,'2000-01-01','2001-01-01')`,[tenant,outsider.id]),{code:"23503"});
    });
    await runner({...options,direction:"down",count:2});
    options.ignorePattern="(016|055|056|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*";
    await t.test("060 rollback and reapplication preserve existing drafts and participants",async()=>{
        const draft = await call(201,manager,"../sale-drafts","POST",{guarantors:[
            {name:"Upgrade",cnic:"9234512345678",phone:"03001234567",address:"City",income:"90.00"}]});
        const snapshot = async () => (await pool.query(`SELECT d.version, d.number, p.* FROM sale_drafts d
            JOIN sale_draft_participants p ON (p.tenant_id,p.draft_id)=(d.tenant_id,d.id)
            WHERE d.tenant_id=$1 AND d.id=$2`,[tenant,draft.id])).rows;
        const before = await snapshot();
        assert.equal(before.length,1);
        await pool.query("UPDATE sale_drafts SET sale_mode='cash' WHERE tenant_id=$1 AND id=$2",[tenant,draft.id]);
        await assert.rejects(runner({...options,direction:"down",count:1}),/Clear commercial draft items/);
        await pool.query("UPDATE sale_drafts SET sale_mode=NULL WHERE tenant_id=$1 AND id=$2",[tenant,draft.id]);
        await runner({...options,direction:"down",count:1});
        assert.equal((await row("SELECT to_regclass('sale_draft_items') AS name")).name,null);
        assert.deepEqual(await snapshot(),before);
        await runner({...options,direction:"up"});
        assert.deepEqual(await snapshot(),before);
        assert.equal((await call(200,manager,"../sale-drafts/"+draft.id+"/commercial")).quote,null);
        await pool.query("DELETE FROM sale_drafts WHERE tenant_id=$1 AND id=$2",[tenant,draft.id]);
    });
    await t.test("059 rolls back to 058, rejects incompatible history and reapplies without data loss", async () => {
        const latest = async () => (await row("SELECT name FROM test_migrations ORDER BY id DESC LIMIT 1")).name;
        const history = async () => (await pool.query(
            "SELECT to_jsonb(p) AS version FROM commercial_pricing_policies p ORDER BY id")).rows;
        const before = await history();
        assert.equal(await latest(),"060_commercial_draft_items");
        await runner({...options,direction:"down",count:1});
        assert.equal(await latest(),"059_commercial_policy_boundaries");
        await runner({...options,direction:"down",count:1});
        assert.equal(await latest(),"058_commercial_policies");
        assert.deepEqual(await history(),before);
        const legacy = await row(`INSERT INTO commercial_pricing_policies
            (tenant_id,created_by,cash_markup,installment_markup,down_payment,effective_from,effective_to)
            VALUES ($1,$2,1000.01,1000.01,100,'2003-01-01','2004-01-01') RETURNING id`,[tenant,owner.id]);
        const incompatible = await history();
        await assert.rejects(runner({...options,direction:"up"}),{code:"23514"});
        assert.equal(await latest(),"058_commercial_policies");
        assert.deepEqual(await history(),incompatible);
        // Remove only the synthetic incompatible fixture before replaying the upgrade.
        await pool.query("DELETE FROM commercial_pricing_policies WHERE id=$1",[legacy.id]);
        await runner({...options,direction:"up",count:1});
        assert.equal(await latest(),"059_commercial_policy_boundaries");
        assert.deepEqual(await history(),before);
        await assert.rejects(pool.query("UPDATE commercial_pricing_policies SET cash_markup=1000.01 WHERE tenant_id=$1",[tenant]),
            {code:"23514",constraint:"commercial_cash_markup_ceiling"});
        await assert.rejects(pool.query("UPDATE commercial_pricing_policies SET installment_markup=1000.01 WHERE tenant_id=$1",[tenant]),
            {code:"23514",constraint:"commercial_installment_markup_ceiling"});
    });
    await runner({...options,direction:"down",count:3});
    assert.equal((await row("SELECT name FROM test_migrations ORDER BY id DESC LIMIT 1")).name,"054_participation_limit_policies");
}
