import {
  AppData,
  ProductionBatchExecutionPayload,
  StockAdjustmentRecord,
} from '../types';
import {
  ensureGodowns,
  reconcileGodownStocksMap,
  resolveDefaultGodownId,
} from './inventoryBatches';

/**
 * Pure, atomic Manufacturing Journal executor.
 * - Deducts Raw Material quantities (and godown balances)
 * - Adds Finished Good quantity (and godown balance)
 * - Updates Finished Good's effective unit cost valuation (weighted average / production cost)
 * - Records StockAdjustmentRecord entries & ProductionBatchRecord
 * - Strictly NEVER creates Sales/Purchase/Journal ledger vouchers or alters financial balances
 */
export function applyProductionBatchToAppData(
  prev: AppData,
  payload: ProductionBatchExecutionPayload,
  adjustedBy: string
): AppData {
  const godownsList = ensureGodowns(prev.godowns);
  const defaultGid = resolveDefaultGodownId(godownsList);
  const today = payload.batchRecord.date || new Date().toISOString().split('T')[0];

  const rawByItemId = new Map<string, { consumedQty: number; godownId?: string }>();
  for (const adj of payload.rawAdjustments || []) {
    const qty = Math.max(0, Number(adj.consumedQty) || 0);
    if (!adj.itemId || qty <= 0) continue;
    const prevEntry = rawByItemId.get(adj.itemId);
    rawByItemId.set(adj.itemId, {
      consumedQty: Math.round(((prevEntry?.consumedQty || 0) + qty) * 10000) / 10000,
      godownId: adj.godownId || prevEntry?.godownId,
    });
  }

  const producedQty = Math.max(0, Number(payload.producedQuantity) || 0);
  const totalProdCost = Math.max(0, Number(payload.totalProductionCost) || 0);
  const effectiveUnitCost = Math.max(0, Number(payload.effectiveUnitCost) || 0);

  const newStockAdjustments: StockAdjustmentRecord[] = [];
  let seq = 0;

  const updatedItems = (prev.items || []).map((item) => {
    let nextItem = item;
    const rawCons = rawByItemId.get(item.id);
    const isFinished = item.id === payload.finishedGoodId;

    if (!rawCons && !isFinished) return item;

    let currentQty = Number(nextItem.currentStock || 0);
    let godownMap = reconcileGodownStocksMap(nextItem, godownsList);

    if (rawCons && rawCons.consumedQty > 0) {
      const srcGid = rawCons.godownId || nextItem.defaultGodownId || defaultGid;
      const srcGodown = godownsList.find((g) => g.id === srcGid);
      const nextQty = Math.max(0, Math.round((currentQty - rawCons.consumedQty) * 1000) / 1000);
      const diff = Math.round((nextQty - currentQty) * 1000) / 1000;

      godownMap = { ...godownMap };
      godownMap[srcGid] = Math.max(0, Math.round(((Number(godownMap[srcGid]) || 0) + diff) * 1000) / 1000);
      if (nextQty === 0) {
        Object.keys(godownMap).forEach((gid) => {
          godownMap[gid] = 0;
        });
      }

      seq += 1;
      newStockAdjustments.push({
        id: `mfg_rm_${Date.now()}_${seq}_${Math.random().toString(36).slice(2, 5)}`,
        itemId: nextItem.id,
        itemName: nextItem.name,
        itemCode: nextItem.code,
        date: today,
        previousStock: currentQty,
        newStock: nextQty,
        difference: diff,
        reason: 'Production Consumption',
        notes: `Consumed in Batch ${payload.batchRecord.batchNumber}`,
        adjustedBy,
        godownId: srcGid,
        godownName: srcGodown?.name,
      });

      currentQty = nextQty;
      nextItem = {
        ...nextItem,
        currentStock: currentQty,
        godownStocks: godownMap,
        closingStockValue: undefined,
        importedClosingQty: undefined,
      };
    }

    if (isFinished && producedQty > 0) {
      const dstGid = payload.targetGodownId || nextItem.defaultGodownId || defaultGid;
      const dstGodown = godownsList.find((g) => g.id === dstGid);
      const prevStock = Math.max(0, currentQty);
      const nextQty = Math.round((prevStock + producedQty) * 1000) / 1000;
      const prevCostRate = Number(nextItem.purchasePrice || 0);
      const blendedUnitCost =
        prevStock > 0 && prevCostRate > 0 && nextQty > 0
          ? Math.round(((prevStock * prevCostRate + totalProdCost) / nextQty) * 100) / 100
          : effectiveUnitCost > 0
            ? Math.round(effectiveUnitCost * 100) / 100
            : prevCostRate;

      godownMap = { ...godownMap };
      godownMap[dstGid] = Math.round(((Number(godownMap[dstGid]) || 0) + producedQty) * 1000) / 1000;

      seq += 1;
      newStockAdjustments.push({
        id: `mfg_fg_${Date.now()}_${seq}_${Math.random().toString(36).slice(2, 5)}`,
        itemId: nextItem.id,
        itemName: nextItem.name,
        itemCode: nextItem.code,
        date: today,
        previousStock: currentQty,
        newStock: nextQty,
        difference: Math.round((nextQty - currentQty) * 1000) / 1000,
        reason: 'Production Output',
        notes: `Produced in Batch ${payload.batchRecord.batchNumber} @ ${effectiveUnitCost}/unit`,
        adjustedBy,
        godownId: dstGid,
        godownName: dstGodown?.name,
      });

      nextItem = {
        ...nextItem,
        currentStock: nextQty,
        godownStocks: godownMap,
        purchasePrice: blendedUnitCost > 0 ? blendedUnitCost : nextItem.purchasePrice,
        closingStockValue: undefined,
        importedClosingQty: undefined,
      };
    }

    return nextItem;
  });

  const existingBatches = Array.isArray(prev.productionBatches) ? prev.productionBatches : [];

  return {
    ...prev,
    godowns: godownsList,
    items: updatedItems,
    stockAdjustments: [...newStockAdjustments, ...(prev.stockAdjustments || [])],
    productionBatches: [payload.batchRecord, ...existingBatches],
  };
}
