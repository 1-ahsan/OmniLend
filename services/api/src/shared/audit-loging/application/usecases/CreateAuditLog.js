
export default class CreateAuditLog {

    constructor(auditLogRepository) {
        this.auditLogRepository = auditLogRepository;
    }

    async execute(auditLog, client = undefined) {

        this.validate(auditLog);


        return await this.auditLogRepository.create(
            auditLog,
            client
        );
    }

    validate(auditLog) {

        if (!auditLog || typeof auditLog !== 'object') {
            throw new Error('Invalid audit log data');
        }

        const requiredFields = [
            ...(auditLog.tenantId === null && auditLog.entityType === "platform_account"
                && auditLog.action === "account.password_changed" && auditLog.userId === auditLog.entityId
                ? [] : ["tenantId"]),
            'action',
            'entityType',
            'entityId'
        ];

        for (const field of requiredFields) {
            if (!auditLog[field]) {
                throw new Error(`${field} is required`);
            }
        }

        const jsonFields = [
            'oldValues',
            'newValues',
            'metadata'
        ];

        for (const field of jsonFields) {

            const value = auditLog[field];

            if (
                value !== undefined &&
                value !== null &&
                (
                    typeof value !== 'object' ||
                    Array.isArray(value)
                )
            ) {
                throw new Error(
                    `${field} must be a JSON object`
                );
            }
        }
    }
}
