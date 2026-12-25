export function createVendorController(service) {
    return {
        create: async (req, res) => {
            const data = await service.create(req.user, req.body);
            res.status(201).json({ message: "Vendor created successfully.", data });
        },
        search: async (req, res) => res.json(await service.search(req.user, req.query)),
        get: async (req, res) => res.json({ data: await service.get(req.user, req.params.id) }),
        update: async (req, res) => res.json({ data: await service.update(req.user, req.params.id, req.body) }),
        status: active => async (req, res) => {
            const data = await service.changeStatus(req.user, req.params.id, active, req.body);
            res.json({ data });
        }
    };
}
