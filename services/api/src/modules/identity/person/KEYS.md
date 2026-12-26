# Person identity keys

[Identity deployment prerequisites](../../../../../../docs/person-management/technical/module-integration.md#operational-prerequisites)

Inject secrets at runtime from a secret manager. Keep them out of source control, migration SQL, logs and database backups. Generate independent random 32-byte keys with a secure random generator and encode as canonical standard Base64.

- PERSON_LOOKUP_KEY_V1 supplies the stable tenant-bound HMAC-SHA256 index.
- PERSON_ENCRYPTION_VERSION selects a positive integer, initially 1.
- PERSON_ENCRYPTION_KEY_V1 supplies AES-256-GCM encryption. Provide each additional version as PERSON_ENCRYPTION_KEY_V followed by its number.

Provision keys before draft writes. A draft write can pin non-secret key checks before any sale approval. Missing, malformed or mismatched keys must stop protected operations. Never replace a missing key with a freshly generated one for an existing database.

Back up all versions separately under restricted access and test a paired database and key restore in isolation. Before switching writers, distribute the new encryption key to every reader. Keep old keys available through re-encryption, verification and backup retention. Migration 048 blocks permanent CNIC ciphertext replacement. Re-encryption requires a separately reviewed maintenance operation using fresh nonces and matching tenant, person and version as authenticated data.

Lookup rotation requires a coordinated migration with writes paused, a second unique tenant index, verified recomputation from authenticated ciphertext, collision checks and an atomic cutover of index, key checks and application configuration. Never change the lookup key in place. Disable request body capture and sensitive SQL parameter logging on identity routes.
