export function createInventoryController(service) {
    return {
        summary: async (req,res) => res.json(await service.getSummary(req.user,req.query)),
        units: async (req,res) => res.json(await service.searchUnits(req.user,req.query)),
        detail: async (req,res) => res.json({ data: await service.getUnitById(req.user,req.params.id) }),
        history: async (req,res) => res.json(await service.getUnitMovements(req.user,req.params.id,req.query)),
        movements: async (req,res) => res.json(await service.searchMovements(req.user,req.query))
    };
}
