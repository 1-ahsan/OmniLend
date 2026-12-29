import { Router } from "express";
import { authorize } from "../../../system-foundations/authorization/index.js";
import { requirePayment } from "../domain/payment.js";

function fields(req, allowed) {
    const data = req.body ?? {};
    requirePayment(typeof data==="object" && !Array.isArray(data) && Object.keys(data).every(k=>allowed.includes(k)),
        400,"Invalid handover fields");
    return data;
}

export class HandoverController {
    constructor(service, receipts) { Object.assign(this,{service,receipts}); }

    initiate = async (req,res) => {
        const data = fields(req,["amount","managerId"]);
        const result = await this.service.initiate(req.user,{...data,requestKey:req.get("Idempotency-Key")});
        res.status(201).json({data:result});
    };

    request = async (req,res) => {
        const data=fields(req,["amount","operatorId"]);
        const result=await this.service.request(req.user,{...data,requestKey:req.get("Idempotency-Key")});
        res.status(201).json({data:result});
    };

    handOver = async (req,res) => {
        fields(req,[]);
        res.json({data:await this.service.handOver(req.user,req.params.id)});
    };

    withdraw = async (req,res) => {
        fields(req,[]);
        res.json({data:await this.service.withdraw(req.user,req.params.id)});
    };

    cancel = async (req,res) => {
        fields(req,[]);
        res.json({data:await this.service.cancel(req.user,req.params.id)});
    };

    decide = async (req,res) => {
        const {countedAmount} = fields(req,["countedAmount"]);
        res.json({data:await this.service.decide(req.user,req.params.id,countedAmount)});
    };

    history = async (req,res) => res.json(await this.service.history(req.user,req.query));
    details = async (req,res) => res.json({data:await this.service.details(req.user,req.params.id)});
    balances = async (req,res) => res.json({data:await this.service.balances(req.user,req.query)});
    receipt = async (req,res) => res.json({data:await this.receipts.get(req.user,"cash_handover",req.params.id)});
}

export function createHandoverRoutes(controller) {
    const router = Router();
    const view = authorize("cash_handover:view");
    router.get("/",view,controller.history);
    router.get("/balances",view,controller.balances);
    router.get("/:id",view,controller.details);
    router.get("/:id/receipt",view,controller.receipt);
    router.post("/",authorize("cash_handover:initiate"),controller.initiate);
    router.post("/:id/cancel",authorize("cash_handover:cancel"),controller.cancel);
    router.post("/:id/decide",authorize("cash_handover:decide"),controller.decide);
    router.post("/requests",authorize("cash_handover:request"),controller.request);
    router.post("/:id/hand-over",authorize("cash_handover:hand_over"),controller.handOver);
    router.post("/:id/withdraw",authorize("cash_handover:withdraw"),controller.withdraw);
    return router;
}
