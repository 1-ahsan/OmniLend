import assert from "node:assert/strict";
import { runner } from "node-pg-migrate";

export async function canonicalCustomerTests(t,{pool,row,migration,first}) {
    const tables = ["persons","sales","sale_guarantors","guarantors","payments","sale_installments","customers"];
    const snapshot = async () => Promise.all(tables.map(async table =>
        (await pool.query(`SELECT * FROM ${table} ORDER BY id`)).rows));
    const before = await snapshot();
    await t.test("052 removes only profile columns and preserves immutable established relationships",async () => {
        const customer = await row("SELECT * FROM customers WHERE id=$1",[first.customerId]);
        assert.deepEqual(Object.keys(customer).sort(),["id","tenant_id","person_id","created_at","established_at",
            "established_branch_id","established_sale_id","established_by"].sort());
        assert.equal(customer.person_id,first.personId);
        await assert.rejects(pool.query("UPDATE customers SET established_at=clock_timestamp() WHERE id=$1",
            [customer.id]),{code:"23514"});
        await assert.rejects(pool.query("INSERT INTO customers(tenant_id) VALUES ($1)",[customer.tenant_id]),{code:"23502"});
    });
    await t.test("052 refuses conflicting data then replays on a populated 047 database without changing links",async () => {
        await runner({...migration,direction:"down",count:1});
        await pool.query("CREATE INDEX legacy_customer_email ON customers(email)");
        await assert.rejects(runner({...migration,direction:"up"}),/Unexpected Customer profile dependencies/);
        await pool.query("DROP INDEX legacy_customer_email");
        for (const field of ["name","phone","address"]) {
            const saved = await row(`SELECT ${field} AS value FROM customers WHERE id=$1`,[first.customerId]);
            await pool.query(`UPDATE customers SET ${field}='conflict' WHERE id=$1`,[first.customerId]);
            await assert.rejects(runner({...migration,direction:"up"}),/Customer reconciliation required/);
            assert.equal((await row(`SELECT ${field} AS value FROM customers WHERE id=$1`,[first.customerId])).value,"conflict");
            await pool.query(`UPDATE customers SET ${field}=$1 WHERE id=$2`,[saved.value,first.customerId]);
        }
        await runner({...migration,direction:"down",count:4});
        assert.equal((await row("SELECT name FROM test_migrations ORDER BY id DESC LIMIT 1")).name,"047_sale_draft_participants");
        await runner({...migration,direction:"up"});
        assert.deepEqual(await snapshot(),before);
    });
}
