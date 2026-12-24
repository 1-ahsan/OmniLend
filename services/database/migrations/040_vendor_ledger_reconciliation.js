// Idempotent cutover. Existing payments have no verifiable approval history.
export const up = pgm => pgm.sql(`
DO $$
DECLARE ambiguous bigint;
BEGIN
 PERFORM id FROM tenants ORDER BY id FOR UPDATE;
 SELECT count(*) INTO ambiguous FROM vendor_payments WHERE status='legacy';
 IF ambiguous>0 THEN RAISE EXCEPTION 'Review % historical vendor payments before ledger cutover',ambiguous; END IF;
 SELECT count(*) INTO ambiguous FROM purchases p WHERE status IN ('approved','received') AND
   (status='approved' OR received_at IS NULL OR total_amount<=0 OR
    total_amount IS DISTINCT FROM (SELECT sum(subtotal) FROM purchase_items WHERE tenant_id=p.tenant_id AND purchase_id=p.id)
    OR (SELECT count(*) FROM inventory_units WHERE tenant_id=p.tenant_id AND purchase_id=p.id AND origin_branch_id=p.branch_id)
      IS DISTINCT FROM (SELECT sum(quantity) FROM purchase_items WHERE tenant_id=p.tenant_id AND purchase_id=p.id));
 IF ambiguous>0 THEN RAISE EXCEPTION 'Review % ambiguous purchase receipts before ledger cutover',ambiguous; END IF;
END $$;
WITH posted AS (
 INSERT INTO vendor_ledger_entries(tenant_id,vendor_id,branch_id,purchase_id,source_version,entry_type,credit,transaction_date,description)
 SELECT tenant_id,vendor_id,branch_id,id,version,'purchase_received',total_amount,received_at,
   reference_number||' (cutover at current value)' FROM purchases WHERE status='received'
 ON CONFLICT DO NOTHING RETURNING *
)
INSERT INTO audit_logs(tenant_id,branch_id,action,entity_type,entity_id,new_values)
 SELECT tenant_id,branch_id,'purchase.ledger_reconciled','purchase',purchase_id,to_jsonb(posted) FROM posted;
DO $$ BEGIN
 IF EXISTS(SELECT FROM vendor_purchase_balances b JOIN purchases p USING(tenant_id,id)
   WHERE b.obligation IS DISTINCT FROM p.total_amount OR b.outstanding<0)
 OR EXISTS(SELECT FROM vendor_payment_balances b JOIN vendor_payments p USING(tenant_id,id)
   WHERE b.paid IS DISTINCT FROM p.amount OR b.available<0)
 THEN RAISE EXCEPTION 'Vendor reconciliation difference'; END IF;
END $$;
ALTER TABLE vendor_payments ALTER status DROP DEFAULT;
`);
export const down = pgm => pgm.sql("ALTER TABLE vendor_payments ALTER status SET DEFAULT 'legacy'");
