
export const PACKAGE_CONFIG = Object.freeze({
    basic: {
        maxBranches: 2
    },

    standard: {
        maxBranches: 3
    },

    premium: {
        maxBranches: 10
    },

    enterprise: {
        maxBranches: 50
    }
});

export const getPackageConfig = (packageType) => {
    if (!packageType) {
        return null;
    }

    return PACKAGE_CONFIG[packageType.toLowerCase()] ?? null;
};
