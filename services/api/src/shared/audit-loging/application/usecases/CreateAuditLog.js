
export default class CreateAuditLog {

    constructor(auditLogRepository) {
        this.auditLogRepository = auditLogRepository;
    }

    async execute(auditLog, client = undefined) {

        this.validate(auditLog);

        console.log("createAuditLog is tuning")
        console.log(typeof(auditLogRepository))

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
            'tenantId',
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
