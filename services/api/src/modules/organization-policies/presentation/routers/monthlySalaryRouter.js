import { Router } from "express";

export function createMonthlySalaryRouter(monthly, authorize) {
    const router = Router();
    const path = "/months/:month/employees/:employeeId";
    router.get(path,authorize("salary-policy:view"),async (req,res) => {
        const data = await monthly.execute(req.user,req.params,false,req.query);
        res.json({success:true,data});
    });
    router.post(path + "/settle",authorize("salary-policy:manage"),async (req,res) => {
        const data = await monthly.execute(req.user,req.params,true,req.body);
        res.status(201).json({success:true,data});
    });
    return router;
}
