import { Undo2, ShoppingCart, Banknote, Store, Boxes, Building2, UserCog, IdCard, Users, Wallet, Package, ScrollText, Settings } from 'lucide-react-native'

export const modules = [
  ['Branches', Building2, '/branches'],
  ['Managers', UserCog, '/managers'],
  ['Designations', IdCard, '/designations'],
  ['Employees', Users, '/employees'],
  ['Organization Policies', ScrollText, '/organization-policies'],
  ['Inventory', Boxes, '/inventory'],
  ['Vendors', Store, '/vendors'],
  ['Purchases', ShoppingCart, '/purchases'],
  ['Purchase Returns', Undo2, '/purchase-returns'],
  ['Vendor Payments', Banknote, '/vendor-payments'],
  ['Salary & Bonuses', Wallet],
  ['Products & Installment Plans', Package],
  ['Audit Logs', ScrollText],
  ['Settings', Settings],
]
