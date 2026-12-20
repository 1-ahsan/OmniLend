export default class EmployeeController {
    constructor(operations) { this.operations=operations; }

    handle = action => async (req,res) => {
        res.set("Cache-Control","no-store");
        const data=await this.operations[action].execute(req.user,req.params.id,
            req.method==="GET" ? req.query : req.body,req.params.transferId);
        res.status(["create","schedule"].includes(action)?201:200).json({success:true,data});
    };
}
