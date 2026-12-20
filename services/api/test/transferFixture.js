// Only for the private test clusters. Advance the pending deadline without waiting for midnight.
export async function makeDue(pool) {
    await pool.query(`ALTER TABLE employee_transfers DISABLE TRIGGER protect_transfer;
        UPDATE employee_transfers SET requested_at=now()-interval '1 day',effective_at=clock_timestamp()
        WHERE status='pending';
        ALTER TABLE employee_transfers ENABLE TRIGGER protect_transfer`);
}
