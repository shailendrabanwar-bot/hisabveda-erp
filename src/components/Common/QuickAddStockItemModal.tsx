import React, { useState } from 'react';
import { X, PackagePlus, PlusCircle, Sparkles, ScanBarcode, Warehouse, Gem } from 'lucide-react';
import { ItemMaster, Currency, FoodDietaryType, MenuPortionOption, JewelleryMetalType, MakingChargeType } from '../../types';
import { STANDARD_UNITS, getCustomUnits, saveCustomUnit } from '../../data/hsnDirectory';
import { generateEan13Barcode } from '../../utils/inventoryBatches';
import {
  APPAREL_SIZE_CHIPS,
  FOOTWEAR_SIZE_CHIPS,
  buildVariantSkuCode,
  generateVariantBarcode,
} from '../../utils/garmentVariants';
import {
  JEWELLERY_METAL_TYPES,
  JEWELLERY_PURITY_PRESETS,
  computeNetWeightGrams,
  sanitizeHuidNumber,
} from '../../utils/jewelleryHelpers';
import { getCurrencySymbol } from '../../utils/companyProfile';
import { loadAppConfig } from '../../utils/appConfig';
import { BarcodeSvg } from './BarcodeSvg';

interface QuickAddStockItemModalProps {
  isHindi: boolean;
  onSave: (item: ItemMaster) => void;
  onClose: () => void;
  initialBarcode?: string;
  initialName?: string;
  initialOpeningStock?: number;
  defaultGodownId?: string;
  defaultGodownName?: string;
  submitLabel?: string;
  currency?: Currency;
  gstEnabled?: boolean;
  cessEnabled?: boolean;
}

export const QuickAddStockItemModal: React.FC<QuickAddStockItemModalProps> = ({
  isHindi,
  onSave,
  onClose,
  initialBarcode = '',
  initialName = '',
  initialOpeningStock,
  defaultGodownId,
  defaultGodownName,
  submitLabel,
  currency = 'INR',
  gstEnabled = true,
  cessEnabled = false,
}) => {
  const currencySymbol = getCurrencySymbol(currency);
  const isFromBarcodeScan = Boolean(initialBarcode.trim());
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState('');
  const [code, setCode] = useState('');
  const [hsnSacCode, setHsnSacCode] = useState('');
  const [category, setCategory] = useState('');
  const [unit, setUnit] = useState('');
  const [sellingPrice, setSellingPrice] = useState<number>(0);
  const [wholesalePrice, setWholesalePrice] = useState<number>(0);
  const [purchasePrice, setPurchasePrice] = useState<number>(0);
  const [gstRate, setGstRate] = useState<number>(0);
  const [cessRate, setCessRate] = useState<number>(0);
  const [openingStock, setOpeningStock] = useState<number>(
    initialOpeningStock !== undefined ? initialOpeningStock : 0
  );
  const [barcode, setBarcode] = useState<string>(initialBarcode);
  const [mrp, setMrp] = useState<number>(0);
  const [trackBatchExpiry, setTrackBatchExpiry] = useState<boolean>(false);
  const appConfig = loadAppConfig();
  const isElectronicsMode = appConfig.industryPreset === 'ELECTRONICS_MOBILE' || Boolean(appConfig.enableSerialImei);
  const isGarmentsMode = appConfig.industryPreset === 'GARMENTS_FOOTWEAR' || Boolean(appConfig.enableSizeColorVariants);
  const isJewelleryMode = appConfig.industryPreset === 'JEWELLERY_SHOWROOM' || Boolean(appConfig.enableJewelleryFields);
  const isHospitalityMode =
    appConfig.industryPreset === 'RESTAURANT_CAFE' ||
    Boolean(appConfig.enableRestaurantKotPos) ||
    Boolean(appConfig.enableHotelRoomBooking);
  const [brand, setBrand] = useState('');
  const [modelVariant, setModelVariant] = useState('');
  const [warrantyMonths, setWarrantyMonths] = useState<number>(isElectronicsMode ? 12 : 0);
  const [trackSerialImei, setTrackSerialImei] = useState<boolean>(isElectronicsMode);
  const [articleStyleNo, setArticleStyleNo] = useState('');
  const [variantSize, setVariantSize] = useState('');
  const [variantColor, setVariantColor] = useState('');
  const [fabricMaterial, setFabricMaterial] = useState('');
  const [foodType, setFoodType] = useState<FoodDietaryType | ''>(isHospitalityMode ? 'VEG' : '');
  const [defaultPortion, setDefaultPortion] = useState<MenuPortionOption | ''>(isHospitalityMode ? 'Full' : '');
  const [portionHalf, setPortionHalf] = useState<string>('');
  const [portionFull, setPortionFull] = useState<string>('');
  const [portionRegular, setPortionRegular] = useState<string>('');
  const [portionLarge, setPortionLarge] = useState<string>('');
  const [metalType, setMetalType] = useState<JewelleryMetalType | ''>(isJewelleryMode ? 'Gold' : '');
  const [purity, setPurity] = useState<string>(isJewelleryMode ? '22K (916)' : '');
  const [grossWeightGrams, setGrossWeightGrams] = useState<string>('');
  const [stoneWeightGrams, setStoneWeightGrams] = useState<string>('');
  const [huidNumber, setHuidNumber] = useState<string>('');
  const [defaultMakingCharge, setDefaultMakingCharge] = useState<string>('');
  const [defaultMakingChargeType, setDefaultMakingChargeType] = useState<MakingChargeType>('PER_GRAM');
  const [barcodeErrorToast, setBarcodeErrorToast] = useState<boolean>(false);

  const handleAutoGenerateBarcode = () => {
    const clean = (name || '').trim();
    if (!clean || clean.length < 2) {
      setBarcodeErrorToast(true);
      setTimeout(() => setBarcodeErrorToast(false), 3000);
      return;
    }
    setBarcodeErrorToast(false);
    if (isGarmentsMode || variantSize.trim() || variantColor.trim() || articleStyleNo.trim()) {
      setBarcode(
        generateVariantBarcode({
          name: clean,
          articleStyleNo,
          color: variantColor,
          size: variantSize,
        })
      );
      if (!code.trim()) {
        setCode(
          buildVariantSkuCode({
            name: clean,
            articleStyleNo,
            color: variantColor,
            size: variantSize,
          })
        );
      }
    } else {
      setBarcode(generateEan13Barcode(`${clean}::${Date.now()}`));
    }
  };

  // Custom Unit States
  const [customUnits, setCustomUnits] = useState<string[]>(() => getCustomUnits());
  const [showAddUnitInput, setShowAddUnitInput] = useState(false);
  const [newUnitName, setNewUnitName] = useState('');

  const allAvailableUnits = Array.from(new Set([...STANDARD_UNITS, ...customUnits]));

  const handleAddNewCustomUnit = () => {
    if (!newUnitName.trim()) return;
    const cleanUnit = newUnitName.trim().toUpperCase();
    const updated = saveCustomUnit(cleanUnit);
    setCustomUnits(updated);
    setUnit(cleanUnit);
    setNewUnitName('');
    setShowAddUnitInput(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const id = 'item_' + Date.now();
    const finalBarcode = barcode.trim() || generateEan13Barcode(id);
    const stockQty = Math.max(0, Number(openingStock) || 0);
    const portionPricesObj = {
      ...(Number(portionHalf) > 0 ? { half: Number(portionHalf) } : {}),
      ...(Number(portionFull) > 0 ? { full: Number(portionFull) } : {}),
      ...(Number(portionRegular) > 0 ? { regular: Number(portionRegular) } : {}),
      ...(Number(portionLarge) > 0 ? { large: Number(portionLarge) } : {}),
    };
    const grossWt = Math.max(0, Number(grossWeightGrams) || 0);
    const stoneWt = Math.max(0, Number(stoneWeightGrams) || 0);
    const netWt = grossWt > 0 ? computeNetWeightGrams(grossWt, stoneWt) : 0;
    const newItem: ItemMaster = {
      id,
      name: name.trim(),
      description: description.trim() || name.trim(),
      code: code.trim() || ('ITM-' + Date.now()),
      hsnSacCode: hsnSacCode.trim() || (isJewelleryMode ? '7113' : ''),
      category: category || (isJewelleryMode ? 'Jewellery & Ornaments' : isHospitalityMode ? 'Restaurant Menu' : 'General Goods'),
      unit: unit || (isJewelleryMode ? 'GMS' : 'PCS'),
      salesPrice: Number(sellingPrice) || 0,
      sellingPrice: Number(sellingPrice) || 0,
      wholesalePrice: Number(wholesalePrice) > 0 ? Number(wholesalePrice) : undefined,
      purchasePrice: Number(purchasePrice) || 0,
      mrp: Number(mrp) || Number(sellingPrice) || 0,
      barcode: finalBarcode,
      trackBatchExpiry,
      brand: brand.trim() || undefined,
      modelVariant: modelVariant.trim() || undefined,
      warrantyMonths: Number(warrantyMonths) > 0 ? Math.floor(Number(warrantyMonths)) : undefined,
      trackSerialImei: trackSerialImei || undefined,
      articleStyleNo: articleStyleNo.trim() || undefined,
      variantSize: variantSize.trim() || undefined,
      variantColor: variantColor.trim() || undefined,
      fabricMaterial: fabricMaterial.trim() || undefined,
      foodType: foodType || undefined,
      defaultPortion: defaultPortion || undefined,
      portionPrices: Object.keys(portionPricesObj).length > 0 ? portionPricesObj : undefined,
      metalType: metalType || undefined,
      purity: purity.trim() || undefined,
      grossWeightGrams: grossWt > 0 ? grossWt : undefined,
      stoneWeightGrams: stoneWt > 0 ? stoneWt : undefined,
      netWeightGrams: netWt > 0 ? netWt : undefined,
      huidNumber: sanitizeHuidNumber(huidNumber) || undefined,
      defaultMakingCharge: Number(defaultMakingCharge) > 0 ? Number(defaultMakingCharge) : undefined,
      defaultMakingChargeType: Number(defaultMakingCharge) > 0 ? defaultMakingChargeType : undefined,
      taxRate: gstEnabled ? (Number(gstRate) || 0) : 0,
      gstRate: gstEnabled ? (Number(gstRate) || 0) : 0,
      cessRate: gstEnabled && cessEnabled ? (Number(cessRate) || 0) : 0,
      openingStock: stockQty,
      currentStock: stockQty,
      defaultGodownId: defaultGodownId || undefined,
      godownStocks: defaultGodownId ? { [defaultGodownId]: stockQty } : undefined,
      minStockLevel: 0,
      minStockAlert: 0
    };

    onSave(newItem);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fadeIn">
      <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden my-auto">
        {/* Modal Header */}
        <div className="hv-elevated px-5 py-3.5 border-b border-[var(--border-primary)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <div className={`p-2 rounded-xl border ${
              isFromBarcodeScan
                ? 'hv-pill-cyan'
                : 'hv-pill-emerald'
            }`}>
              {isFromBarcodeScan ? <ScanBarcode className="w-5 h-5" /> : <PackagePlus className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="font-bold text-sm text-[var(--text-primary)]">
                {isFromBarcodeScan
                  ? (isHindi ? 'स्कैन किए गए नए बारकोड से आइटम व स्टॉक जोड़ें' : 'Register Scanned Barcode & Add Stock')
                  : (isHindi ? 'त्वरित नया स्टॉक आइटम जोड़ें (+ Quick Add Stock Ledger)' : '+ Quick Create Stock Item / Ledger')}
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                {isFromBarcodeScan
                  ? (isHindi ? 'नाम, HSN कोड, विवरण व स्टॉक भरकर सीधे बिल में जोड़ें' : 'Enter Item Name, HSN Code, Description & Stock Qty to bill immediately')
                  : (isHindi ? 'इनवॉइस बनाते समय सीधे नया उत्पाद या स्टॉक ledger जोड़ें' : 'Add new product master directly during invoice creation')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] border border-[var(--border-primary)] rounded-xl transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
          {isFromBarcodeScan && (
            <div className="hv-pill-cyan border rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ScanBarcode className="w-4 h-4 shrink-0" />
                <div>
                  <div className="text-[10px] uppercase tracking-wider font-bold">
                    {isHindi ? 'स्कैन किया गया बारकोड' : 'Scanned Barcode'}
                  </div>
                  <div className="font-mono font-black text-sm text-[var(--text-primary)]">{initialBarcode}</div>
                </div>
              </div>
              {defaultGodownName && (
                <div className="flex items-center gap-1.5 hv-elevated border border-[var(--border-subtle)] px-2.5 py-1 rounded-lg text-[11px] text-amber-500 font-bold">
                  <Warehouse className="w-3.5 h-3.5" />
                  <span>{defaultGodownName}</span>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[var(--text-secondary)] font-bold mb-1">
                {isHindi ? 'सामग्री / उत्पाद का नाम (Item / Product Name) *' : 'Stock Item Name *'}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Wireless Ergonomic Mouse / Cotton Shirt"
                className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-semibold focus:border-emerald-500 outline-none"
                required
                autoFocus
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[var(--text-secondary)] font-bold mb-1">
                {isHindi ? 'उत्पाद विवरण (Description / Brand / Size / Spec)' : 'Item Description (Brand / Size / Spec)'}
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={isHindi ? 'उदा. 500ml पैक, लाल रंग, 1 साल वारंटी या अन्य विवरण...' : 'e.g. 500ml Pack, Model spec, color or customer bill note...'}
                className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 focus:border-cyan-500 outline-none"
              />
            </div>


            <div>
              <label className="block text-[var(--text-secondary)] font-bold mb-1">
                {isHindi ? 'एचएसएन / एसएससी कोड (HSN/SAC Code)' : 'HSN / SAC Code'}
              </label>
              <input
                type="text"
                value={hsnSacCode}
                onChange={(e) => setHsnSacCode(e.target.value)}
                placeholder="8517"
                className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-mono focus:border-emerald-500 outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[var(--text-secondary)] font-bold">
                  {isHindi ? 'मापक इकाई (Unit)' : 'Unit of Measurement (UOM)'}
                </label>
                <button
                  type="button"
                  onClick={() => setShowAddUnitInput(!showAddUnitInput)}
                  className="text-[10px] text-amber-500 hover:underline font-bold flex items-center gap-0.5 cursor-pointer"
                >
                  <PlusCircle className="w-3 h-3" />
                  <span>{isHindi ? '+ नई यूनिट' : '+ New Unit'}</span>
                </button>
              </div>

              {showAddUnitInput ? (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={newUnitName}
                    onChange={(e) => setNewUnitName(e.target.value)}
                    placeholder="e.g. ROLL / BUNDLE"
                    className="w-full hv-input text-amber-500 border border-amber-500/60 rounded-xl px-2 py-1.5 uppercase font-bold text-xs outline-none"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={handleAddNewCustomUnit}
                    className="px-2 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs rounded-xl cursor-pointer"
                  >
                    OK
                  </button>
                </div>
              ) : (
                <select
                  value={unit}
                  onChange={(e) => {
                    if (e.target.value === '__ADD_NEW__') {
                      setShowAddUnitInput(true);
                    } else {
                      setUnit(e.target.value);
                    }
                  }}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-semibold focus:border-emerald-500 outline-none"
                >
                  <option value="">{isHindi ? '-- इकाई चुनें --' : '-- Select Unit --'}</option>
                  {allAvailableUnits.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                  <option value="__ADD_NEW__">+ {isHindi ? 'नई यूनिट जोड़ें (Custom UOM)' : 'Add New Unit...'}</option>
                </select>
              )}
            </div>

            {gstEnabled && (
              <div>
                <label className="block text-[var(--text-secondary)] font-bold mb-1">
                  {isHindi ? 'जीएसटी दर % (GST Rate)' : 'GST Rate (%)'}
                </label>
                <select
                  value={gstRate}
                  onChange={(e) => setGstRate(Number(e.target.value))}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-bold focus:border-emerald-500 outline-none"
                >
                  <option value={0}>0% (Exempt)</option>
                  <option value={3}>3% GST (Jewellery)</option>
                  <option value={5}>5% GST</option>
                  <option value={12}>12% GST</option>
                  <option value={18}>18% GST</option>
                  <option value={28}>28% GST</option>
                </select>
              </div>
            )}

            {gstEnabled && cessEnabled && (
              <div>
                <label className="block text-amber-500 font-bold mb-1">
                  {isHindi ? 'सेस दर % (Cess Rate)' : 'Cess Rate (%)'}
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={cessRate || ''}
                  onChange={(e) => setCessRate(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="0"
                  className="w-full hv-input text-amber-500 border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-mono font-bold focus:border-amber-500 outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-[var(--text-secondary)] font-bold mb-1">
                {isHindi ? `बिक्री मूल्य - रिटेल (Retail Sale ${currencySymbol})` : `Retail Sale Price (${currencySymbol})`}
              </label>
              <input
                type="number"
                value={sellingPrice || ''}
                onChange={(e) => setSellingPrice(Number(e.target.value))}
                placeholder="0"
                className="w-full hv-input text-emerald-500 border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-mono font-bold focus:border-emerald-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-bold mb-1">
                {isHindi ? `थोक मूल्य (Wholesale Price ${currencySymbol})` : `Wholesale Price (${currencySymbol} Optional)`}
              </label>
              <input
                type="number"
                value={wholesalePrice || ''}
                onChange={(e) => setWholesalePrice(Number(e.target.value))}
                placeholder="0"
                className="w-full hv-input text-cyan-500 border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-mono font-bold focus:border-cyan-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-bold mb-1">
                {isHindi ? `खरीद दर / कॉस्ट (Purchase Rate ${currencySymbol})` : `Purchase Cost (${currencySymbol})`}
              </label>
              <input
                type="number"
                value={purchasePrice || ''}
                onChange={(e) => setPurchasePrice(Number(e.target.value))}
                placeholder="0"
                className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-mono focus:border-emerald-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-bold mb-1">
                {isHindi ? `एमआरपी (MRP ${currencySymbol} - वैकल्पिक)` : `MRP (${currencySymbol} - Optional)`}
              </label>
              <input
                type="number"
                value={mrp || ''}
                onChange={(e) => setMrp(Number(e.target.value))}
                placeholder="0"
                className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-mono focus:border-emerald-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-bold mb-1">
                {isHindi ? 'प्रारंभिक स्टॉक मात्रा' : 'Initial Opening Stock'}
              </label>
              <input
                type="number"
                value={openingStock || ''}
                onChange={(e) => setOpeningStock(Number(e.target.value))}
                placeholder="0"
                className="w-full hv-input text-amber-500 border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-mono font-bold focus:border-emerald-500 outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[var(--text-secondary)] font-bold">
                  {isHindi ? 'बारकोड / EAN-13 (खाली छोड़ने पर स्वतः बनेगा)' : 'Barcode / EAN-13 (Auto-generated if blank)'}
                </label>
                <button
                  type="button"
                  onClick={handleAutoGenerateBarcode}
                  className="text-[11px] hv-pill-cyan border font-bold px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition hover:opacity-90"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>{isHindi ? 'ऑटो बारकोड बनाएं' : 'Auto-Generate Barcode'}</span>
                </button>
              </div>
              {barcodeErrorToast && (
                <div className="mb-2 text-rose-500 bg-rose-500/10 border border-rose-500/30 px-3 py-1.5 rounded-xl font-bold text-[11px] animate-fadeIn">
                  {isHindi ? '⚠️ कृपया बारकोड जनरेट करने से पहले कम से कम 2 अक्षरों का आइटम नाम दर्ज करें।' : '⚠️ Please enter Item Name (at least 2 characters) before generating a barcode.'}
                </div>
              )}
              <input
                type="text"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="890..."
                className="w-full hv-input text-cyan-500 border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-mono focus:border-cyan-500 outline-none"
              />
              {barcode.trim() && (
                <div className="mt-2 bg-white rounded-xl p-2 flex items-center justify-between border border-slate-300">
                  <BarcodeSvg value={barcode.trim()} height={28} />
                  <span className="text-[10px] font-mono font-bold text-slate-700 px-2">POS READY</span>
                </div>
              )}
            </div>

            <div className="sm:col-span-2 space-y-2">
              <label className="flex items-center gap-2 cursor-pointer p-2 rounded-xl hv-elevated border border-[var(--border-primary)] text-[var(--text-secondary)] font-semibold">
                <input
                  type="checkbox"
                  checked={trackBatchExpiry}
                  onChange={(e) => setTrackBatchExpiry(e.target.checked)}
                  className="w-4 h-4 accent-cyan-500 rounded"
                />
                <span>{isHindi ? 'बैच एवं एक्सपायरी तिथि ट्रैक करें (Batch & Expiry Tracking)' : 'Enable Batch & Expiry Date Tracking (FEFO)'}</span>
              </label>
              {(isElectronicsMode || trackSerialImei) && (
                <div className="p-2.5 rounded-xl hv-pill-indigo border space-y-2">
                  <label className="flex items-center gap-2 cursor-pointer text-[var(--text-primary)] font-bold">
                    <input
                      type="checkbox"
                      checked={trackSerialImei}
                      onChange={(e) => setTrackSerialImei(e.target.checked)}
                      className="w-4 h-4 accent-violet-600 rounded"
                    />
                    <span>{isHindi ? 'IMEI / सीरियल नंबर ट्रैक करें' : 'Enable Serial / IMEI Tracking & Warranty'}</span>
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={brand}
                      onChange={(e) => setBrand(e.target.value)}
                      placeholder="Brand"
                      className="hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5"
                    />
                    <input
                      type="text"
                      value={modelVariant}
                      onChange={(e) => setModelVariant(e.target.value)}
                      placeholder="Model / Variant"
                      className="hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5"
                    />
                    <input
                      type="number"
                      min={0}
                      value={warrantyMonths || ''}
                      onChange={(e) => setWarrantyMonths(Math.max(0, parseInt(e.target.value || '0', 10)))}
                      placeholder="Warranty (Mo)"
                      className="hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 font-mono"
                    />
                  </div>
                </div>
              )}
              {(isGarmentsMode || Boolean(variantSize || variantColor || articleStyleNo || fabricMaterial)) && (
                <div className="p-3 rounded-xl hv-pill-amber border space-y-2.5">
                  <div className="font-bold text-[var(--text-primary)] flex items-center justify-between gap-2">
                    <span>
                      {isHindi
                        ? 'गारमेंट्स / फुटवियर वेरिएंट (Size, Color, Article & Fabric)'
                        : 'Garments & Footwear Variant Details'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <input
                      type="text"
                      value={brand}
                      onChange={(e) => setBrand(e.target.value)}
                      placeholder="Brand (e.g. Nike)"
                      className="hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5"
                    />
                    <input
                      type="text"
                      value={articleStyleNo}
                      onChange={(e) => setArticleStyleNo(e.target.value)}
                      placeholder="Article / Style No."
                      className="hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 font-mono"
                    />
                    <input
                      type="text"
                      value={variantColor}
                      onChange={(e) => setVariantColor(e.target.value)}
                      placeholder="Color (e.g. Red)"
                      className="hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5"
                    />
                    <input
                      type="text"
                      value={fabricMaterial}
                      onChange={(e) => setFabricMaterial(e.target.value)}
                      placeholder="Fabric / Material"
                      className="hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold text-[var(--text-secondary)] shrink-0">
                        {isHindi ? 'साइज:' : 'Size:'}
                      </span>
                      <input
                        type="text"
                        value={variantSize}
                        onChange={(e) => setVariantSize(e.target.value)}
                        placeholder="e.g. L, XL, 8, Free Size"
                        className="w-40 hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1 font-mono font-bold"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {APPAREL_SIZE_CHIPS.map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setVariantSize(sz)}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer transition ${
                            variantSize.toUpperCase() === sz.toUpperCase()
                              ? 'bg-indigo-600 text-white border-indigo-500 hv-keep-white'
                              : 'hv-surface border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-indigo-400'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                      {FOOTWEAR_SIZE_CHIPS.map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setVariantSize(sz)}
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border cursor-pointer transition ${
                            variantSize === sz
                              ? 'bg-amber-600 text-white border-amber-500 hv-keep-white'
                              : 'hv-surface border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-amber-400'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
              {(isHospitalityMode || Boolean(foodType || defaultPortion)) && (
                <div className="p-3 rounded-xl hv-pill-emerald border space-y-2.5">
                  <div className="font-bold text-[var(--text-primary)]">
                    {isHindi
                      ? 'रेस्टोरेंट मेनू विकल्प (Veg / Non-Veg व Portion दरें)'
                      : 'Restaurant Menu Options (Veg / Non-Veg & Portions)'}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <span className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                        {isHindi ? 'फूड टाइप (Dietary Type)' : 'Dietary Type'}
                      </span>
                      <div className="flex gap-1.5">
                        {(
                          [
                            { id: 'VEG', label: 'Veg', cls: 'border-emerald-500 bg-emerald-600 text-white' },
                            { id: 'NON_VEG', label: 'Non-Veg', cls: 'border-rose-500 bg-rose-600 text-white' },
                            { id: 'EGG', label: 'Egg', cls: 'border-amber-500 bg-amber-600 text-white' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setFoodType(foodType === opt.id ? '' : opt.id)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                              foodType === opt.id
                                ? `${opt.cls} hv-keep-white`
                                : 'hv-surface border-[var(--border-subtle)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <span className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                        {isHindi ? 'डिफ़ॉल्ट पोर्शन (Default Portion)' : 'Default Portion'}
                      </span>
                      <select
                        value={defaultPortion}
                        onChange={(e) => setDefaultPortion((e.target.value as MenuPortionOption) || '')}
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 font-semibold"
                      >
                        <option value="">{isHindi ? '-- कोई नहीं --' : '-- Standard --'}</option>
                        <option value="Half">Half</option>
                        <option value="Full">Full</option>
                        <option value="Regular">Regular</option>
                        <option value="Large">Large</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <input
                      type="number"
                      min={0}
                      value={portionHalf}
                      onChange={(e) => setPortionHalf(e.target.value)}
                      placeholder={`Half (${currencySymbol})`}
                      className="hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 font-mono"
                    />
                    <input
                      type="number"
                      min={0}
                      value={portionFull}
                      onChange={(e) => setPortionFull(e.target.value)}
                      placeholder={`Full (${currencySymbol})`}
                      className="hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 font-mono"
                    />
                    <input
                      type="number"
                      min={0}
                      value={portionRegular}
                      onChange={(e) => setPortionRegular(e.target.value)}
                      placeholder={`Regular (${currencySymbol})`}
                      className="hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 font-mono"
                    />
                    <input
                      type="number"
                      min={0}
                      value={portionLarge}
                      onChange={(e) => setPortionLarge(e.target.value)}
                      placeholder={`Large (${currencySymbol})`}
                      className="hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 font-mono"
                    />
                  </div>
                </div>
              )}
              {(isJewelleryMode || Boolean(metalType || purity || huidNumber || grossWeightGrams)) && (
                <div className="p-3 rounded-xl hv-pill-amber border space-y-2.5">
                  <div className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                    <Gem className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>
                      {isHindi
                        ? 'ज्वेलरी व हॉलमार्क विवरण (Metal, Purity, Weight & HUID)'
                        : 'Jewellery Weight, Purity & HUID Specifications'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <div>
                      <span className="block text-[10px] font-semibold text-[var(--text-secondary)] mb-1">Metal Type</span>
                      <select
                        value={metalType}
                        onChange={(e) => setMetalType((e.target.value as JewelleryMetalType) || '')}
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 font-semibold"
                      >
                        <option value="">-- Select --</option>
                        {JEWELLERY_METAL_TYPES.map((m) => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <span className="block text-[10px] font-semibold text-[var(--text-secondary)] mb-1">Purity</span>
                      <select
                        value={purity}
                        onChange={(e) => setPurity(e.target.value)}
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 font-semibold"
                      >
                        <option value="">-- Select --</option>
                        {JEWELLERY_PURITY_PRESETS.map((p) => (
                          <option key={p} value={p}>{p}</option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <span className="block text-[10px] font-semibold text-[var(--text-secondary)] mb-1">HUID (6-Char)</span>
                      <input
                        type="text"
                        maxLength={6}
                        value={huidNumber}
                        onChange={(e) => setHuidNumber(sanitizeHuidNumber(e.target.value))}
                        placeholder="e.g. H89K2L"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 font-mono uppercase font-bold"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <span className="block text-[10px] font-semibold text-[var(--text-secondary)] mb-1">Gross Wt (g)</span>
                      <input
                        type="number"
                        min={0}
                        step="0.001"
                        value={grossWeightGrams}
                        onChange={(e) => setGrossWeightGrams(e.target.value)}
                        placeholder="0.000"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <span className="block text-[10px] font-semibold text-[var(--text-secondary)] mb-1">Stone/Less (g)</span>
                      <input
                        type="number"
                        min={0}
                        step="0.001"
                        value={stoneWeightGrams}
                        onChange={(e) => setStoneWeightGrams(e.target.value)}
                        placeholder="0.000"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <span className="block text-[10px] font-semibold text-[var(--text-secondary)] mb-1">Net Wt (g)</span>
                      <div className="hv-elevated border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 font-mono font-bold tabular-nums text-amber-500">
                        {computeNetWeightGrams(Number(grossWeightGrams) || 0, Number(stoneWeightGrams) || 0).toFixed(3)} g
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="block text-[10px] font-semibold text-[var(--text-secondary)] mb-1">Default Making Charge</span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={defaultMakingCharge}
                        onChange={(e) => setDefaultMakingCharge(e.target.value)}
                        placeholder="e.g. 550 or 10%"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 font-mono"
                      />
                    </div>
                    <div>
                      <span className="block text-[10px] font-semibold text-[var(--text-secondary)] mb-1">Making Type</span>
                      <select
                        value={defaultMakingChargeType}
                        onChange={(e) => setDefaultMakingChargeType(e.target.value as MakingChargeType)}
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 font-semibold"
                      >
                        <option value="PER_GRAM">Per Gram ({currencySymbol}/g)</option>
                        <option value="PERCENT">Percentage (%)</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="pt-3 border-t border-[var(--border-primary)] flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] font-bold text-xs rounded-xl transition cursor-pointer"
            >
              {isHindi ? 'रद्द करें' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold text-xs rounded-xl transition shadow-lg shadow-emerald-600/30 flex items-center gap-1.5 cursor-pointer"
            >
              <PackagePlus className="w-4 h-4" />
              <span>{submitLabel || (isHindi ? 'स्टॉक आइटम सेव करें' : 'Save & Add Item')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
