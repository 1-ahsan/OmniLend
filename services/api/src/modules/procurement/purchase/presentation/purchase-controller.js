export function createPurchaseController(service) {
    return (operation,history=false)=>async (req,res)=>{
        const result=await service.execute(operation,req.user,{
            id:req.params.id,body:req.body,filters:req.query,key:req.get("Idempotency-Key"),history
        });
        res.status(operation==="create" ? 201 : 200).json(result.pagination ? result : {data:result});
    };
}
