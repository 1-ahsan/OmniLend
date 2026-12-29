import { Router } from "express";
import { authorize } from "../../../system-foundations/authorization/index.js";
import { requirePayment } from "../domain/payment.js";

function body(req, keys) {
    const data = req.body ?? {};
    requirePayment(typeof data === "object" && !Array.isArray(data)
        && Object.keys(data).every(key => keys.includes(key)), 400, "Invalid payment fields");
    return data;
}

export class PaymentController {
    constructor(writes, reads, receipts) {
        Object.assign(this, { writes, reads, receipts });
    }

    record = async (req, res) => {
        const { saleId, amount } = body(req, ["saleId","amount"]);
        const data = await this.writes.record(req.user, {saleId, amount, requestKey:req.get("Idempotency-Key")});
        res.status(201).json({data});
    };

    confirm = async (req, res) => {
        body(req, []);
        res.json({data:await this.writes.confirm(req.user, req.params.id)});
    };

    reverse = async (req, res) => {
        const { reason } = body(req, ["reason"]);
        res.json({data:await this.writes.reverse(req.user, req.params.id, reason)});
    };

    void = async (req, res) => {
        const { reason } = body(req, ["reason"]);
        res.json({data:await this.writes.void(req.user, req.params.id, reason)});
    };

    history = async (req, res) => res.json(await this.reads.history(req.user, req.query));
    details = async (req, res) => res.json({data:await this.reads.details(req.user, req.params.id)});
    balance = async (req, res) => res.json({data:await this.reads.balance(req.user, req.query)});
    receipt = async (req, res) => res.json({data:await this.receipts.get(req.user, "payment", req.params.id)});
}

export function createPaymentRoutes(controller) {
    const router = Router();
    const view = authorize("payment:view");
    router.get("/", view, controller.history);
    router.get("/balance", view, controller.balance);
    router.get("/:id", view, controller.details);
    router.get("/:id/receipt", view, controller.receipt);
    router.post("/", authorize("payment:record"), controller.record);
    router.post("/:id/confirm", authorize("payment:confirm"), controller.confirm);
    router.post("/:id/void", authorize("payment:void"), controller.void);
    router.post("/:id/reverse", authorize("payment:reverse"), controller.reverse);
    return router;
}
