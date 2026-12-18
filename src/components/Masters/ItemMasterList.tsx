import React from 'react';
import { InventoryModule } from '../Inventory/InventoryModule';
import {
  AppData,
  DebitCreditNote,
  Godown,
  ItemBatch,
  ItemMaster,
  ProductionBatchExecutionPayload,
  PurchaseInvoice,
  SalesInvoice,
  StockTransfer,
  UserRole,
} from '../../types';
import { AppConfiguration } from '../../utils/appConfig';
import { RolePermissions } from '../../utils/rbac';

export interface ItemMasterListProps {
  data: AppData;
  isHindi: boolean;
  appConfig?: AppConfiguration;
  initialSubTab?: 'items' | 'godowns' | 'batches' | 'serials' | 'expiry_alerts' | 'adjustments' | 'valuation' | 'transfers' | 'variant_matrix' | 'production_bom';
  openManufacturingJournalSignal?: number;
  onAddItem: (item: ItemMaster) => void;
  onUpdateItem?: (item: ItemMaster) => void;
  onDeleteItem: (id: string) => void;
  onStockAdjustment?: (itemId: string, newQuantity: number, reason: string, notes?: string, godownId?: string) => void;
  onBatchStockAdjustment?: (adjustments: Array<{ itemId: string; newQuantity: number; reason: string; notes?: string; godownId?: string }>) => void;
  onExecuteProductionBatch?: (payload: ProductionBatchExecutionPayload) => void;
  onSaveGodowns?: (godowns: Godown[]) => void;
  onSaveBatch?: (batch: ItemBatch) => void;
  onDeleteBatch?: (batchId: string) => void;
  onWriteOffBatch?: (batchId: string) => void;
  onExecuteStockTransfer?: (transfer: StockTransfer) => { ok: boolean; error?: string };
  onOpenBarcodePos?: () => void;
  onNavigateToPurchases?: () => void;
  onNavigateToSales?: () => void;
  onOpenInvoice?: (invoice: SalesInvoice) => void;
  onOpenPurchaseBill?: (bill: PurchaseInvoice) => void;
  onOpenDebitCreditNote?: (note: DebitCreditNote) => void;
  onOpenPartyLedger?: (partyNameOrId: string) => void;
  initialSearchQuery?: string;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
  onUpdateAppData?: (nextData: AppData) => void;
}

export const ItemMasterList: React.FC<ItemMasterListProps> = (props) => {
  return <InventoryModule {...props} />;
};

