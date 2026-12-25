
import PostgresAuditLogRepository from "./infrastructure/repositories/PostgresAuditRepository.js";
import {pool} from "../../config/database.js";

import CreateAuditLog from "./application/usecases/CreateAuditLog.js";
import GetAuditLogById from "./application/usecases/GetAusitLogById.js";
import GetAuditLogsByTenant from "./application/usecases/GetAuditLogsByTenant.js";

import AuditLogService from "./AuditLogService.js";

const auditLogRepository = new PostgresAuditLogRepository(pool);

export const hasVersionedEvent = auditLogRepository.hasVersionedEvent.bind(auditLogRepository);

const createAuditLog =
    new CreateAuditLog(auditLogRepository);

const getAuditLogById =
    new GetAuditLogById(auditLogRepository);

const getAuditLogsByTenant =
    new GetAuditLogsByTenant(auditLogRepository);

export const auditLogService = new AuditLogService(
    createAuditLog,
    getAuditLogById,
    getAuditLogsByTenant
);


/*const auditLog = await auditLogService.log({
    tenantId: req.user.tenantId,
    actorUserId: req.user.id,
    branchId: manager.branchId,

    action: 'CREATE',
    entityType: 'MANAGER',
    entityId: manager.id,

    oldValues: null,

    newValues: {
        name: manager.name,
        email: manager.email,
        phone: manager.phone
    },

    metadata: {
        module: 'MANAGER_MANAGEMENT',
        description: 'New manager created'
    }
}, client); */

/* {
    "id": "audit-uuid",
    "tenant_id": "tenant-uuid",
    "actor_user_id": "user-uuid",
    "branch_id": "branch-uuid",
    "action": "CREATE",
    "entity_type": "MANAGER",
    "entity_id": "manager-uuid",
    "old_values": null,
    "new_values": {
        "name": "Ali",
        "email": "ali@example.com",
        "phone": "03001234567"
    },
    "metadata": {
        "module": "MANAGER_MANAGEMENT",
        "description": "New manager created"
    },
    "created_at": "2026-12-15T06:00:00.000Z"
} */