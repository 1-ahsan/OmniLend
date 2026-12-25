export function isPlanDeletionConflict(action, error) {
    return action === "delete" && error.code === "23503";
}
