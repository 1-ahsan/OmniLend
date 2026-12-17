export const ADDON_MODULES = [
  {
    key: 'aiPredictor',
    name: 'AI Risk Predictor',
    shortName: 'AI Predictor',
    category: 'Risk Scoring',
    description: 'Predictive installment default scoring and credit evaluation.',
  },
  {
    key: 'mdmLock',
    name: 'MDM Device Lock',
    shortName: 'MDM Lock',
    category: 'Asset Security',
    description: 'Remote mobile locking capability for delinquent installment devices.',
  },
  {
    key: 'financialAnalytics',
    name: 'Advanced Analytics',
    shortName: 'Analytics BI',
    category: 'Intelligence',
    description: 'Executive cashflow forecasting and branch collection cohort analytics.',
  },
];

export const PACKAGE_PLANS = {
  BASIC: {
    id: 'BASIC',
    label: 'Basic',
    name: 'Basic Tier',
    monthlyAmount: 26000,
    priceLabel: 'PKR 26,000 / mo',
    desc: 'Ideal for 1-2 branch local businesses',
  },
  STANDARD: {
    id: 'STANDARD',
    label: 'Standard',
    name: 'Standard Tier',
    monthlyAmount: 48000,
    priceLabel: 'PKR 48,000 / mo',
    desc: 'Most popular for multi-branch retail chains',
    popular: true,
  },
  PREMIUM: {
    id: 'PREMIUM',
    label: 'Premium',
    name: 'Premium Tier',
    monthlyAmount: 85000,
    priceLabel: 'PKR 85,000 / mo',
    desc: 'Full capability with all Add-on APIs enabled',
  },
};
