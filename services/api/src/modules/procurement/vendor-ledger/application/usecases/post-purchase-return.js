import {check} from "../../domain/vendor-payment.js";

export class PostPurchaseReturn {
    async execute(repo,doc) {
        check(doc.status==="approved" && doc.approvedAt,409,"Approved return required");
        return repo.postReturn(doc);
    }
}
