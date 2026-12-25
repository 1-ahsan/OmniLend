export function createFinancialController(service) {
    return (operation,history)=>async (req,res)=>{
        const result=await service.execute(operation,req.user,{id:req.params.id,body:req.body,
            key:req.get("Idempotency-Key"),filters:req.query,history});
        res.status(operation==="create"?201:200).json(result.pagination?result:{data:result});
    };
}
