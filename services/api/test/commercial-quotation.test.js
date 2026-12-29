import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { CommercialQuotationService } from "../src/modules/sales/quotation/application/CommercialQuotationService.js";
import { CommercialPolicyService } from "../src/modules/organization-policies/application/services/CommercialPolicyService.js";
import { distributeInstallments, parseMoney, formatMoney, add } from "../src/shared/money.js";

function fixture(costs = ["0.01","1.01"]) {
    const actor = {role:"DATA_OPERATOR",tenantId:randomUUID(),branchId:randomUUID(),employeeId:randomUUID(),id:randomUUID()};
    const client = { query:assert.fail,getTransactionStatus:()=>"T" };
    const units = costs.map(()=>({inventoryUnitId:randomUUID(),productId:randomUUID()}));
    const rows = units.map((item,i)=>({...item,unitCost:costs[i],originBranchId:randomUUID(),
        purchaseId:randomUUID(),purchaseItemId:randomUUID()}));
    const pricing = {id:randomUUID(),minimumCashMarkupPercent:"0.01",minimumInstallmentMarkupPercent:"20.00",
        minimumDownPaymentPercent:"12.50"};
    const duration = {id:randomUUID(),minimumMonths:1,maximumMonths:12};
    const state = {pricing,duration};
    const read = key=>({current(tenant,tx) {
        assert.equal(tenant,actor.tenantId);
        assert.equal(tx,client);
        return state[key];
    }});
    const inventory = {
        lockCostScope(user,tx,purpose) {
            assert.equal(user,actor);
            assert.equal(tx,client);
            assert.equal(purpose,"quotation");
            return true;
        },
        unitCosts(user,ids,tx) {
            assert.equal(tx,client);
            assert.deepEqual(ids,units.map(u=>u.inventoryUnitId));
            return [...rows].reverse();
        }
    };
    const service = new CommercialQuotationService(inventory,new CommercialPolicyService(read("pricing"),read("duration")),
        {execute:work=>work(client)});
    const input = {mode:"installment",months:3,units};
    const quote = (changes={})=>service.quote(actor,{...input,...changes});
    return {actor,service,pricing,duration,state,client,rows,units,input,quote};
}

test("per-unit cash and installment markup rounds upward before aggregation and reveals only quoted fields",async()=>{
    const {actor,service,units,pricing,quote} = fixture();
    assert.deepEqual(await service.quote(actor,{mode:"cash",units}),{
        mode:"cash", pricingPolicyId:pricing.id, sellingPrice:"1.04",
        items:[{...units[0],sellingPrice:"0.02"},{...units[1],sellingPrice:"1.02"}]
    });
    const result = await quote();
    assert.equal(result.sellingPrice,"1.24");
    assert.equal(result.minimumDownPayment,"0.16");
    assert.equal(result.balance,"1.08");
    assert.deepEqual(result.installments,[{fromMonth:1,toMonth:3,amount:"0.36"}]);
    assert.doesNotMatch(JSON.stringify(result),/profit|cost|markup|purchase|originBranch/i);
});

test("earliest installments receive remaining paisa and reconcile exactly for every permitted term",async()=>{
    const {quote} = fixture(["100.01","50.02"]);
    for (let months=1; months<=12; months++) {
        const q = await quote({months,downPayment:"40.00"});
        const payments = q.installments.flatMap(r=>Array(r.toMonth-r.fromMonth+1).fill(r.amount));
        assert.deepEqual(payments,Array.from(distributeInstallments(parseMoney(q.balance,14),months),formatMoney));
        assert.equal(formatMoney(payments.reduce((sum,value)=>add(sum,parseMoney(value,12),14),
            parseMoney(q.downPayment,14))),q.sellingPrice);
    }
});

test("current policies are mandatory and commercial preparation cannot use stale inputs",async()=>{
    const {state,pricing,quote,service,actor,input,client} = fixture();
    state.pricing=null;
    await assert.rejects(quote(),{statusCode:409});
    await assert.rejects(service.prepareCommercialDraft(actor,input,client),{statusCode:409});
    state.pricing=pricing;
    state.duration=null;
    await assert.rejects(quote(),{statusCode:409});
    await assert.rejects(service.prepareCommercialDraft(actor,input,client),{statusCode:409});
    assert.equal((await service.quote(actor,{mode:"cash",units:input.units})).sellingPrice,"1.04");
});

test("percentage endpoints, full down payment, duration and monetary limits",async()=>{
    const {pricing,quote,duration} = fixture(["1.00"]);
    pricing.minimumInstallmentMarkupPercent="1000.00";
    pricing.minimumDownPaymentPercent="100.00";
    assert.deepEqual((await quote()).installments,[]);
    assert.equal((await quote()).downPayment,"11.00");
    await assert.rejects(quote({downPayment:"10.99"}),{statusCode:400});
    pricing.minimumDownPaymentPercent="0.00";
    pricing.minimumInstallmentMarkupPercent="0.00";
    assert.equal((await quote()).balance,"1.00");
    for (const patch of [{months:0},{months:13},{months:2.5},{downPayment:"0.001"},{downPayment:0.1},
        {downPayment:"1.01"},{downPayment:"0.99"},{unitCost:"1.00"},{months:"2"}])
        await assert.rejects(quote(patch),{statusCode:400});
    duration.maximumMonths=2147483647;
    await assert.rejects(quote({months:2147483647}),{statusCode:400});
    for (const markup of ["1000.01","-1","1.001"]) {
        pricing.minimumInstallmentMarkupPercent=markup;
        await assert.rejects(quote(),{statusCode:400});
    }
    for (const [count,rate,months] of [[1,"0.01",1],[2,"0",1],[101,"0",12]]) {
        const f=fixture(Array(count).fill("9999999999.99"));
        f.pricing.minimumInstallmentMarkupPercent=rate;
        f.pricing.minimumDownPaymentPercent="0";
        await assert.rejects(f.quote({months}),{statusCode:400});
    }
});

test("rejects forged fields, duplicates, unavailable items, invalid scope and untrusted costs safely",async()=>{
    const {quote,rows,units,service,actor,input} = fixture();
    for (const patch of [{units:[units[0],units[0]]},{units:[]},{tenantId:randomUUID()},
        {units:[{...units[0],unitCost:"1.00"}]},{units:[{...units[0],months:3}]}])
        await assert.rejects(quote(patch),{statusCode:400});
    await assert.rejects(service.quote({...actor,role:"OWNER"},input),{statusCode:403});
    await assert.rejects(service.prepareCommercialDraft(actor,input,{}),{statusCode:400});
    rows[0].unitCost=null;
    await assert.rejects(quote(),{statusCode:409,message:"Selected inventory unavailable"});
    rows.pop();
    await assert.rejects(quote(),{statusCode:409,message:"Selected inventory unavailable"});
});
