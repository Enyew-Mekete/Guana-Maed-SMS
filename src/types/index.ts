export type ModuleKey =
  | 'dashboard'
  | 'products'
  | 'categories'
  | 'inventory'
  | 'requisitions'
  | 'recipes'
  | 'purchases'
  | 'sales'
  | 'reports'
  | 'alerts'
  | 'roles'
  | 'users'
  | 'auditLogs'
  | 'settings';

export type ActionKey =
  | 'view'
  | 'create'
  | 'update'
  | 'delete'
  | 'export'
  | 'resetPassword'
  | 'manageUsers';

export type ModulePermissions = {
  view: boolean;
  create: boolean;
  update: boolean;
  delete: boolean;
  export: boolean;
};

export interface RolePermissions {
  modules: Record<ModuleKey, ModulePermissions>;
  special: {
    resetPassword: boolean;
    manageUsers: boolean;
    manualRecipeOverride: boolean;
    viewAllStockAllocations?: boolean;
    manageApprovedRequisitions?: boolean;
  };
}

export interface Role {
  id: string;
  name: string;
  description: string;
  isSystem: boolean;
  otpExpirationMinutes?: number;
  permissions: RolePermissions;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Branch {
  id: string;
  name: string;
  code: string;
  location: string;
  phone: string;
  isMain: boolean;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
  deletedAt: string | null;
}

export type BranchAccessMode = 'SINGLE' | 'SELECTED' | 'ALL';

export interface User {
  id: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  passwordHash?: string;
  roleId: string;
  branchId: string;
  branchAccessMode?: BranchAccessMode;
  allowedBranchIds?: string[];
  otpEnabled: boolean;
  otpChannel: 'SMS' | 'EMAIL';
  status: 'ACTIVE' | 'DISABLED' | 'LOCKED';
  mustChangePassword: boolean;
  failedAttempts: number;
  lockedUntil: string | null;
  passwordUpdatedAt: string;
  lastLogin: string | null;
  createdBy: string;
  createdAt: string;
  deletedAt: string | null;
}

export type PublicUser = Omit<User, 'passwordHash'> & {
  roleName?: string;
  branchName?: string;
  permissions?: RolePermissions;
};

export interface DeviceSession {
  id: string;
  userId: string;
  username: string;
  ipAddress: string;
  device: string;
  browser: string;
  location: string;
  status: 'SUCCESS' | 'FAILED' | 'OTP_PENDING';
  loginAt: string;
}

export type CategoryType = 'RAW_MATERIAL' | 'PRODUCT';

export interface Category {
  id: string;
  name: string;
  description: string;
  categoryType?: CategoryType;
  parentId: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
  deletedAt: string | null;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  barcode: string;
  categoryId: string;
  unit: string;
  variant: string;
  costPrice: number;
  sellingPrice: number;
  reorderLevel: number;
  currentQty: number;
  branchStocks: Record<string, number>;
  imageUrl?: string;
  trackExpiry: boolean;
  isFinishedGood: boolean;
  allowDirectSale?: boolean;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ProductBatch {
  id: string;
  productId: string;
  branchId: string;
  batchNumber: string;
  quantity: number;
  unitCost: number;
  receivedAt: string;
  expiryDate: string | null;
  deletedAt: string | null;
}

export type MovementType =
  | 'GRN_RECEIVE'
  | 'PURCHASE_RECEIVE'
  | 'SUPPLIER_RECEIVE'
  | 'PRODUCTION_IN'
  | 'SALE_OUT'
  | 'RECIPE_CONSUMPTION'
  | 'INTERNAL_CONSUMPTION'
  | 'DAMAGE'
  | 'EXPIRED'
  | 'ADJUSTMENT'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'ALLOCATION_OUT'
  | 'ALLOCATION_RETURN'
  | 'ALLOCATION_REVERSAL';

export interface StockMovement {
  id: string;
  productId: string;
  branchId: string;
  type: MovementType;
  reason: string;
  quantity: number;
  balanceAfter: number;
  reference: string;
  batchNumber?: string;
  actorId: string;
  actorName: string;
  createdAt: string;
}

export interface RecipeIngredient {
  ingredientId: string;
  quantity: number;
  unit: string;
}

export interface Recipe {
  id: string;
  name: string;
  finishedProductId: string;
  outputYieldQty: number;
  outputUnit: string;
  ingredients: RecipeIngredient[];
  calculatedUnitCost?: number;
  calculatedBatchCost?: number;
  sellingPrice?: number;
  branchIds?: string[]; // empty or undefined = All Branches
  notes: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface PurchaseItem {
  productId?: string;
  materialName?: string;
  categoryId?: string;
  categoryName?: string;
  sku?: string;
  barcode?: string;
  unit?: string;
  variant?: string;
  reorderLevel?: number;
  trackExpiry?: boolean;
  quantity: number;
  unitCost: number;
  batchNumber?: string;
  expiryDate?: string | null;
}

export type PurchaseStatus =
  | 'DRAFT'
  | 'PENDING_VERIFICATION'
  | 'VERIFIED'
  | 'RECEIVED'
  | 'REJECTED';

export interface Purchase {
  id: string;
  grnNumber: string;
  supplierName: string;
  branchId: string;
  items: PurchaseItem[];
  totalAmount: number;
  status: PurchaseStatus;
  purchaseDate?: string;
  verifiedById?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  confirmedById?: string;
  confirmedBy?: string;
  confirmedAt?: string;
  rejectedById?: string;
  rejectedBy?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  notes: string;
  attachmentName?: string;
  attachmentDataUrl?: string;
  createdBy: string;
  createdAt: string;
  deletedAt: string | null;
}

export interface SaleItem {
  productId: string;
  quantity: number;
  unitPrice: number;
  unitCost: number;
  recipeUsed?: boolean;
  recipeDeductions?: Array<{
    ingredientId: string;
    ingredientName: string;
    deductedQty: number;
    unit: string;
    allocationId?: string;
    allocationDeductedQty?: number;
    allocationUsedQty?: number;
    allocationRemainingQty?: number;
    allocationTotalQty?: number;
    allocationVarianceStatus?: VarianceStatus;
    warehouseDeductedQty?: number;
  }>;
}

export type DiscountType = 'PERCENTAGE' | 'FIXED';

export interface Sale {
  id: string;
  invoiceNumber: string;
  customerName: string;
  branchId: string;
  paymentMethod: 'CASH' | 'TELEBIRR' | 'BANK_TRANSFER' | 'CARD';
  items: SaleItem[];
  subtotal: number;
  discountType?: DiscountType;
  discountValue?: number;
  discountAmount?: number;
  discount: number;
  tax: number;
  totalAmount: number;
  totalCogs: number;
  manualOverride: boolean;
  salesPersonId?: string;
  createdBy: string;
  createdAt: string;
  deletedAt: string | null;
}

export interface StockTransfer {
  id: string;
  transferCode: string;
  fromBranchId: string;
  toBranchId: string;
  productId: string;
  quantity: number;
  notes: string;
  status: 'COMPLETED';
  createdBy: string;
  createdAt: string;
  deletedAt: string | null;
}

export type VarianceStatus = 'NORMAL' | 'LOSS' | 'MORE';

export interface StockRequisition {
  id: string;
  requestCode: string;
  productId: string;
  branchId: string;
  requestedById: string;
  requestedByName: string;
  requestedQty: number;
  approvedQty: number | null;
  unit: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVERSED';
  notes: string;
  reviewNotes?: string;
  reviewedById?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  allocationId?: string;
  reversedById?: string;
  reversedByName?: string;
  reversedAt?: string;
  reverseReason?: string;
  editedById?: string;
  editedByName?: string;
  editedAt?: string;
  createdAt: string;
  deletedAt: string | null;
}

export interface AllocationUsageEntry {
  saleId: string;
  invoiceNumber: string;
  finishedProductId: string;
  finishedProductName: string;
  finishedQty: number;
  ingredientUsedQty: number;
  createdAt: string;
}

export interface SalesAllocation {
  id: string;
  allocationCode: string;
  requisitionId: string;
  productId: string;
  branchId: string;
  salesPersonId: string;
  salesPersonName: string;
  allocatedQty: number;
  usedQty: number;
  remainingQty: number;
  returnedQty: number;
  actualConsumedQty: number;
  unitCost: number;
  varianceStatus: VarianceStatus;
  varianceQty: number;
  varianceAmount: number;
  unit: string;
  status: 'ACTIVE' | 'CLOSED' | 'REVERSED';
  usageHistory: AllocationUsageEntry[];
  approvedById: string;
  approvedByName: string;
  reversedById?: string;
  reversedByName?: string;
  reversedAt?: string;
  reverseReason?: string;
  createdAt: string;
  closedAt: string | null;
  notes?: string;
}

export interface AuditLog {
  id: string;
  eventId: string;
  eventName: string;
  description: string;
  actorId: string;
  actorName: string;
  action: string;
  impactedEntity: string;
  module: string;
  ipAddress: string;
  deviceInfo: string;
  browserInfo: string;
  location: string;
  createdAt: string;
}

export interface AlertNotification {
  id: string;
  type:
    | 'LOW_STOCK'
    | 'OUT_OF_STOCK'
    | 'NEAR_EXPIRY'
    | 'FAILED_LOGIN'
    | 'PASSWORD_EXPIRY'
    | 'REORDER_TRIGGER'
    | 'VARIANCE_LOSS';
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  title: string;
  message: string;
  productId?: string;
  branchId?: string;
  isRead: boolean;
  createdAt: string;
}

export interface SystemConfig {
  company: {
    name: string;
    tagline: string;
    address: string;
    phone: string;
    email: string;
    tin: string;
    currency: string;
  };
  smtp: {
    host: string;
    port: number;
    user: string;
    pass: string;
    from: string;
    enabled: boolean;
  };
  sms: {
    providerName: string;
    apiUrl: string;
    senderId: string;
    apiKey: string;
    enabled: boolean;
  };
  security: {
    globalOtpEnabled: boolean;
    defaultOtpChannel?: 'SMS' | 'EMAIL';
    otpExpirationMinutes?: number;
    sessionTimeoutMinutes: number;
    maxLoginAttempts: number;
    lockoutMinutes: number;
    jwtExpirationHours: number;
    twoFactorEnforced: boolean;
    passwordPolicy: {
      minLength: number;
      requireUppercase: boolean;
      requireNumber: boolean;
      requireSpecial: boolean;
      expiryDays: number;
    };
    auditRetentionDays: number;
  };
  theme: {
    mode: 'light' | 'dark';
    primaryColor: string;
    backgroundColor: string;
    textColor: string;
    buttonColor: string;
    sidebarBgColor?: string;
    sidebarTextColor?: string;
  };
  notifications: {
    dashboardAlerts: boolean;
    emailAlerts: boolean;
    smsAlerts: boolean;
    nearExpiryDays: number;
    autoReorderTrigger: boolean;
    lowStockAlerts?: boolean;
    outOfStockAlerts?: boolean;
    nearExpiryAlerts?: boolean;
    lossVarianceAlerts?: boolean;
    failedLoginAlerts?: boolean;
    passwordExpiryAlerts?: boolean;
    defaultReorderLevel?: number;
  };
  backup: {
    autoBackupEnabled: boolean;
    frequency: 'DAILY' | 'WEEKLY';
    lastBackupAt: string | null;
  };
}

export interface OfflineMutation {
  id: string;
  type:
    | 'CREATE_PRODUCT'
    | 'UPDATE_PRODUCT'
    | 'DELETE_PRODUCT'
    | 'CREATE_CATEGORY'
    | 'UPDATE_CATEGORY'
    | 'DELETE_CATEGORY'
    | 'STOCK_RECEIVE'
    | 'STOCK_OUT'
    | 'STOCK_TRANSFER'
    | 'CREATE_RECIPE'
    | 'UPDATE_RECIPE'
    | 'DELETE_RECIPE'
    | 'CREATE_PURCHASE'
    | 'CREATE_SALE';
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface AppDatabase {
  branches: Branch[];
  roles: Role[];
  users: User[];
  deviceSessions: DeviceSession[];
  categories: Category[];
  products: Product[];
  batches: ProductBatch[];
  movements: StockMovement[];
  recipes: Recipe[];
  purchases: Purchase[];
  sales: Sale[];
  transfers: StockTransfer[];
  requisitions: StockRequisition[];
  allocations: SalesAllocation[];
  auditLogs: AuditLog[];
  alerts: AlertNotification[];
  config: SystemConfig;
}
