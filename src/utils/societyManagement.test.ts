import test from 'node:test';
import assert from 'node:assert/strict';
import { AppData, SocietyUnit } from '../types';
import { createFreshAppData } from './storage';
import { calculateAccountBalances, calculateAllPartyOutstandings } from './accounting';
import { ALL_INDUSTRY_DEMO_PACKAGES, clearDemoData, switchIndustryDemoData } from './demoDataEngine';
import {
  applyIndustryPreset,
  DEFAULT_APP_CONFIG,
  isNavTabEnabled,
} from './appConfig';
import {
  SOCIETY_ACCOUNT_IDS,
  buildSocietyDefaulterAgeingReport,
  buildSocietyIncomeExpenditureReport,
  buildSocietyWhatsAppReminderUrl,
  calculateLateFeeForBill,
  computeUnitMaintenanceCharges,
  createDefaultSocietyMaintenanceHeads,
  formatBillingMonthLabel,
  generateBulkMonthlySocietyBills,
  parseSocietyMemberRows,
  recordSocietyMaintenanceReceipt,
  resolveSocietyBillingPeriod,
} from './societyManagement';

function makeTestAppData(): AppData {
  const base = createFreshAppData('Gokul Dham Co-operative Housing Society Ltd.');
  return {
    ...base,
    societyWings: [
      { id: 'wing_a', name: 'Wing A', code: 'A', totalFloors: 10 },
    ],
    societyMaintenanceHeads: createDefaultSocietyMaintenanceHeads(),
  };
}

function assertTrialBalanceBalanced(data: AppData, label: string) {
  const balances = calculateAccountBalances(data);
  let totalDr = 0;
  let totalCr = 0;
  for (const row of balances.values()) {
    totalDr += row.debit || 0;
    totalCr += row.credit || 0;
  }
  assert.ok(totalDr > 0 && totalCr > 0, `${label}: Expected non-zero Trial Balance totals`);
  assert.ok(
    Math.abs(totalDr - totalCr) < 0.05,
    `${label}: Trial balance must balance (Dr=${totalDr.toFixed(2)}, Cr=${totalCr.toFixed(2)})`
  );
}

test('Society GST Toggle No: generates 0% Non-GST bills even when monthly charges exceed ₹7,500', () => {
  const unit: SocietyUnit = {
    id: 'u_big',
    wingId: 'wing_a',
    wingName: 'Wing A',
    unitNumber: 'A-901',
    unitType: 'PENTHOUSE',
    floor: '9',
    areaSqFt: 4000, // 4000 * 3.5 = 14000 + other fixed heads (> ₹15,000)
    ownershipType: 'TENANT',
    memberName: 'Big Flat Member',
    mobile: '9820012345',
    email: 'big@example.com',
    parkingSlots: 2,
    vehicleNumbers: 'MH12ZZ0001',
    openingArrears: 0,
    linkedPartyId: 'pty_soc_u_big',
    status: 'ACTIVE',
  };
  const heads = createDefaultSocietyMaintenanceHeads();
  const breakdown = computeUnitMaintenanceCharges(unit, heads, {
    gstApplicable: false,
    gstThresholdMonthly: 7500,
    gstRate: 18,
  });

  assert.ok(breakdown.currentChargesTotal > 15000);
  assert.equal(breakdown.gstApplied, false);
  assert.equal(breakdown.gstRate, 0);
  assert.equal(breakdown.cgstAmount, 0);
  assert.equal(breakdown.sgstAmount, 0);
  assert.equal(breakdown.totalTax, 0);
});

test('Society GST Toggle Yes: 0% at ₹7,500 exact, and 18% GST above ₹7,500 only on GST-applicable heads', () => {
  const heads = createDefaultSocietyMaintenanceHeads();
  // Keep only General Maintenance (gstApplicable: true, PER_SQ_FT) and Sinking Fund (gstApplicable: false, FIXED)
  const testHeads = heads.map((h) => {
    if (h.code === 'MAINT') return { ...h, rate: 5, gstApplicable: true, isActive: true };
    if (h.code === 'SINKING') return { ...h, rate: 500, gstApplicable: false, isActive: true };
    return { ...h, isActive: false };
  });

  const exact7500Unit: SocietyUnit = {
    id: 'u_7500',
    wingId: 'wing_a',
    wingName: 'Wing A',
    unitNumber: 'A-101',
    unitType: 'FLAT',
    floor: '1',
    areaSqFt: 1400, // 1400 * 5 = 7000 + 500 sinking = 7500 exact
    ownershipType: 'OWNER',
    memberName: 'Boundary Member',
    mobile: '9820011111',
    email: '',
    parkingSlots: 0,
    vehicleNumbers: '',
    openingArrears: 0,
    linkedPartyId: 'pty_soc_u_7500',
    status: 'ACTIVE',
  };

  const atLimit = computeUnitMaintenanceCharges(exact7500Unit, testHeads, {
    gstApplicable: true,
    gstThresholdMonthly: 7500,
    gstRate: 18,
  });
  assert.equal(atLimit.currentChargesTotal, 7500);
  assert.equal(atLimit.gstApplied, false);
  assert.equal(atLimit.totalTax, 0);

  const aboveLimitUnit: SocietyUnit = {
    ...exact7500Unit,
    id: 'u_7505',
    unitNumber: 'A-102',
    areaSqFt: 1401, // 7005 + 500 = 7505 (> 7500)
  };
  const aboveLimit = computeUnitMaintenanceCharges(aboveLimitUnit, testHeads, {
    gstApplicable: true,
    gstThresholdMonthly: 7500,
    gstRate: 18,
  });
  assert.equal(aboveLimit.currentChargesTotal, 7505);
  assert.equal(aboveLimit.gstApplied, true);
  // 18% GST applies ONLY on General Maintenance (7005), NOT Sinking Fund (500):
  // 7005 * 0.18 = 1260.90 -> cgst 630.45, sgst 630.45
  assert.equal(aboveLimit.cgstAmount, 630.45);
  assert.equal(aboveLimit.sgstAmount, 630.45);
  assert.equal(aboveLimit.totalTax, 1260.9);
});

test('Non-Occupancy Charges apply only to Tenant units and Per-Slot Parking multiplies slots', () => {
  const heads = createDefaultSocietyMaintenanceHeads();
  const baseUnit: SocietyUnit = {
    id: 'u_1',
    wingId: 'wing_a',
    wingName: 'Wing A',
    unitNumber: 'A-201',
    unitType: 'FLAT',
    floor: '2',
    areaSqFt: 1000,
    ownershipType: 'OWNER',
    memberName: 'Owner Member',
    mobile: '9820099999',
    email: '',
    parkingSlots: 2,
    vehicleNumbers: '',
    openingArrears: 0,
    linkedPartyId: 'pty_soc_u_1',
    status: 'ACTIVE',
  };

  const ownerRes = computeUnitMaintenanceCharges(baseUnit, heads, { gstApplicable: false });
  const tenantRes = computeUnitMaintenanceCharges(
    { ...baseUnit, ownershipType: 'TENANT' },
    heads,
    { gstApplicable: false }
  );

  assert.equal(ownerRes.lines.some((l) => l.headName.includes('Non-Occupancy')), false);
  assert.equal(tenantRes.lines.some((l) => l.headName.includes('Non-Occupancy')), true);
  assert.equal(tenantRes.currentChargesTotal - ownerRes.currentChargesTotal, 1000);

  const parkingLine = ownerRes.lines.find((l) => l.headName.includes('Parking'));
  assert.ok(parkingLine);
  assert.equal(parkingLine.quantity, 2);
  assert.equal(parkingLine.amount, 1000);
});

test('Bulk Monthly Billing, Receipts, BRS Voucher, Sinking Fund Split, and Trial Balance Dr=Cr', () => {
  let app = makeTestAppData();
  app.societyUnits = [
    {
      id: 'unit_a101',
      wingId: 'wing_a',
      wingName: 'Wing A',
      unitNumber: 'A-101',
      unitType: 'FLAT',
      floor: '1',
      areaSqFt: 1000,
      ownershipType: 'OWNER',
      memberName: 'Suresh Menon',
      mobile: '9820011223',
      email: 'suresh@example.com',
      parkingSlots: 1,
      vehicleNumbers: 'MH12AB1111',
      openingArrears: 2000,
      linkedPartyId: 'pty_soc_unit_a101',
      status: 'ACTIVE',
    },
    {
      id: 'unit_a102',
      wingId: 'wing_a',
      wingName: 'Wing A',
      unitNumber: 'A-102',
      unitType: 'FLAT',
      floor: '1',
      areaSqFt: 1200,
      ownershipType: 'TENANT',
      memberName: 'Priya Verma',
      mobile: '9820022334',
      email: 'priya@example.com',
      parkingSlots: 1,
      vehicleNumbers: 'MH12CD2222',
      openingArrears: 0,
      linkedPartyId: 'pty_soc_unit_a102',
      status: 'ACTIVE',
    },
  ];

  // Generate bills for 2026-04
  const gen1 = generateBulkMonthlySocietyBills(app, {
    billingMonth: '2026-04',
    billDate: '2026-04-01',
    dueDate: '2026-04-10',
  });
  assert.equal(gen1.generatedBills.length, 2);
  assert.equal(gen1.generatedInvoices.length, 2);
  app = gen1.updatedData;

  // Idempotency: re-running same month skips already billed units
  const gen2 = generateBulkMonthlySocietyBills(app, {
    billingMonth: '2026-04',
    billDate: '2026-04-01',
    dueDate: '2026-04-10',
  });
  assert.equal(gen2.generatedBills.length, 0);
  assert.equal(gen2.skippedAlreadyBilledCount, 2);

  assertTrialBalanceBalanced(app, 'After Bulk Society Billing');

  // Verify Sinking & Repair Fund ledgers received exact CR amounts
  const balAfterBill = calculateAccountBalances(app);
  const sinkingBal = balAfterBill.get(SOCIETY_ACCOUNT_IDS.SINKING_FUND);
  const repairBal = balAfterBill.get(SOCIETY_ACCOUNT_IDS.REPAIR_FUND);
  assert.equal(sinkingBal?.netBalance, 1000); // 500 * 2 units
  assert.equal(repairBal?.netBalance, 800); // 400 * 2 units

  // Verify Party Outstandings before payment (Unit A-101 has openingArrears 2000 + current bill)
  const billA101 = app.societyBills!.find((b) => b.unitId === 'unit_a101')!;
  const outsBefore = calculateAllPartyOutstandings(app);
  assert.equal(
    outsBefore.get(billA101.partyId)?.netBalance,
    2000 + billA101.grandTotal
  );

  // Collect receipt for A-101 with late fee ₹250 via UPI into acc_bank
  const rcRes = recordSocietyMaintenanceReceipt(app, {
    billId: billA101.id,
    amount: billA101.grandTotal,
    lateFeeCollected: 250,
    date: '2026-04-20',
    paymentMode: 'UPI',
    depositAccountId: 'acc_bank',
    referenceNo: 'UPI61029384',
  });
  app = rcRes.updatedData;

  assert.equal(rcRes.receipt.totalReceived, billA101.grandTotal + 250);
  assert.equal(app.vouchers.length, 2); // Principal receipt + Late fee receipt
  assert.equal(app.vouchers[0].bankAccountId, 'acc_bank');
  assertTrialBalanceBalanced(app, 'After Society Receipt + Late Fee');

  // Party outstanding for A-101 should drop cleanly to only the 2000 opening arrears (no double subtraction!)
  const outsAfter = calculateAllPartyOutstandings(app);
  assert.equal(outsAfter.get(billA101.partyId)?.netBalance, 2000);

  // Late Fee Income ledger should show ₹250 CR
  const balAfterRc = calculateAccountBalances(app);
  assert.equal(balAfterRc.get(SOCIETY_ACCOUNT_IDS.LATE_FEE_INCOME)?.netBalance, 250);
});

test('Late Fee, Defaulter Ageing Report, WhatsApp URL & Income-Expenditure Statement', () => {
  let app = makeTestAppData();
  app.societyUnits = [
    {
      id: 'unit_old',
      wingId: 'wing_a',
      wingName: 'Wing A',
      unitNumber: 'A-301',
      unitType: 'FLAT',
      floor: '3',
      areaSqFt: 1000,
      ownershipType: 'OWNER',
      memberName: 'Ramesh Iyer',
      mobile: '9820055566',
      email: '',
      parkingSlots: 1,
      vehicleNumbers: '',
      openingArrears: 1500,
      linkedPartyId: 'pty_soc_unit_old',
      status: 'ACTIVE',
    },
  ];
  app.societySettings = {
    ...app.societySettings!,
    societyName: 'Gokul Dham CHS',
    gstApplicable: false,
    lateFeeEnabled: true,
    lateFeeType: 'FIXED_PER_MONTH',
    lateFeeValue: 200,
    lateFeeGraceDays: 5,
    upiId: 'gokuldham@sbi',
  };

  app = generateBulkMonthlySocietyBills(app, {
    billingMonth: '2026-01',
    billDate: '2026-01-01',
    dueDate: '2026-01-10',
  }).updatedData;

  const bill = app.societyBills![0];
  const lf = calculateLateFeeForBill(bill, app.societySettings, '2026-03-20');
  assert.ok(lf.overdueDays > 60);
  assert.ok(lf.lateFeeAmount >= 400);

  const defaulters = buildSocietyDefaulterAgeingReport(app, '2026-03-20');
  assert.equal(defaulters.length, 1);
  assert.equal(defaulters[0].openingArrears, 1500);
  assert.ok(defaulters[0].bucket61to90 > 0);
  assert.ok(defaulters[0].totalDue > 1500 + bill.grandTotal);

  const waUrl = buildSocietyWhatsAppReminderUrl({
    societyName: 'Gokul Dham CHS',
    memberName: defaulters[0].memberName,
    mobile: defaulters[0].mobile,
    unitLabel: 'Wing A - A-301',
    totalDue: defaulters[0].totalDue,
    upiId: 'gokuldham@sbi',
  });
  assert.ok(waUrl.startsWith('https://wa.me/919820055566?text='));

  const ie = buildSocietyIncomeExpenditureReport(app);
  assert.ok(ie.totalIncome > 0);
  assert.equal(ie.sinkingFundBalance, 500);
  assert.equal(ie.repairFundBalance, 400);
});

test('CSV/Excel Member Row Parser creates wings, maps ownership/types, and skips duplicates', () => {
  const existingWings = [{ id: 'w1', name: 'Wing A', code: 'A', totalFloors: 10 }];
  const existingUnits: SocietyUnit[] = [
    {
      id: 'u_exist',
      wingId: 'w1',
      wingName: 'Wing A',
      unitNumber: 'A-101',
      unitType: 'FLAT',
      floor: '1',
      areaSqFt: 1000,
      ownershipType: 'OWNER',
      memberName: 'Existing',
      mobile: '',
      email: '',
      parkingSlots: 1,
      vehicleNumbers: '',
      openingArrears: 0,
      linkedPartyId: 'pty_1',
      status: 'ACTIVE',
    },
  ];

  const parsed = parseSocietyMemberRows(
    [
      { Wing: 'Wing A', 'Unit No': 'A-101', 'Member Name': 'Dup', 'Area SqFt': '1000' },
      {
        Wing: 'Wing C',
        'Unit No': 'C-401',
        'Unit Type': 'SHOP',
        Floor: 'G',
        'Area SqFt': '850',
        'Ownership Type': 'TENANT',
        'Member Name': 'Anand Traders',
        Mobile: '9822334455',
        'Parking Slots': '1',
        'Opening Arrears': '1200',
      },
    ],
    existingWings,
    existingUnits
  );

  assert.equal(parsed.units.length, 1);
  assert.equal(parsed.wingsToCreate.length, 1);
  assert.equal(parsed.wingsToCreate[0].name, 'Wing C');
  assert.equal(parsed.units[0].ownershipType, 'TENANT');
  assert.equal(parsed.units[0].unitType, 'SHOP');
  assert.equal(parsed.units[0].openingArrears, 1200);
  assert.equal(parsed.errors.length, 1); // Duplicate A-101
});

test('HOUSING_SOCIETY 12th Demo Preset & AppConfig Module Toggle & Clear Demo Safety', () => {
  const defaultCfg = DEFAULT_APP_CONFIG;
  assert.equal(defaultCfg.enableHousingSociety, false);
  assert.equal(isNavTabEnabled('society', defaultCfg), false);
  assert.equal(isNavTabEnabled('society', { ...defaultCfg, enableHousingSociety: true }), true);

  const societyCfg = applyIndustryPreset(DEFAULT_APP_CONFIG, 'HOUSING_SOCIETY');
  assert.equal(societyCfg.industryPreset, 'HOUSING_SOCIETY');
  assert.equal(societyCfg.enableHousingSociety, true);

  const pkg = ALL_INDUSTRY_DEMO_PACKAGES.HOUSING_SOCIETY;
  assert.ok(pkg);
  assert.ok((pkg.societyWings?.length || 0) >= 2);
  assert.ok((pkg.societyUnits?.length || 0) >= 6);
  assert.ok((pkg.societyBills?.length || 0) >= 10);
  assert.ok((pkg.societyReceipts?.length || 0) >= 5);

  const baseData = createFreshAppData('Live Test Co');
  const { nextData } = switchIndustryDemoData(baseData, 'HOUSING_SOCIETY');
  assert.ok((nextData.societyUnits?.length || 0) >= 6);
  assertTrialBalanceBalanced(nextData, 'HOUSING_SOCIETY Demo Preset');

  const cleared = clearDemoData(nextData);
  assert.equal(cleared.societyUnits?.length || 0, 0);
  assert.equal(cleared.societyBills?.length || 0, 0);
  assert.equal(cleared.societyReceipts?.length || 0, 0);
});

test('Society Billing Frequency (Monthly/Quarterly/Half-Yearly/Yearly): Multipliers & Proportional GST Threshold', () => {
  const heads = createDefaultSocietyMaintenanceHeads().map((h) => {
    if (h.code === 'MAINT') return { ...h, rate: 5, gstApplicable: true, isActive: true };
    if (h.code === 'SINKING') return { ...h, rate: 500, gstApplicable: false, isActive: true };
    return { ...h, isActive: false };
  });

  // 1400 sqft * 5 + 500 = ₹7,500/month exact (at monthly limit)
  const atThresholdUnit: SocietyUnit = {
    id: 'u_thresh',
    wingId: 'wing_a',
    wingName: 'Wing A',
    unitNumber: 'A-501',
    unitType: 'FLAT',
    floor: '5',
    areaSqFt: 1400,
    ownershipType: 'OWNER',
    memberName: 'Threshold Member',
    mobile: '9820010101',
    email: '',
    parkingSlots: 0,
    vehicleNumbers: '',
    openingArrears: 0,
    linkedPartyId: 'pty_soc_u_thresh',
    status: 'ACTIVE',
  };

  // Quarterly (3x): ₹22,500 vs ₹22,500 threshold -> exempt!
  const qAt = computeUnitMaintenanceCharges(
    atThresholdUnit,
    heads,
    { gstApplicable: true, gstThresholdMonthly: 7500, gstRate: 18 },
    'QUARTERLY'
  );
  assert.equal(qAt.billingMonths, 3);
  assert.equal(qAt.effectiveGstThreshold, 22500);
  assert.equal(qAt.currentChargesTotal, 22500);
  assert.equal(qAt.gstApplied, false);
  assert.equal(qAt.totalTax, 0);

  // Half-Yearly (6x): ₹45,000 vs ₹45,000 threshold -> exempt!
  const hAt = computeUnitMaintenanceCharges(
    atThresholdUnit,
    heads,
    { gstApplicable: true, gstThresholdMonthly: 7500, gstRate: 18 },
    'HALF_YEARLY'
  );
  assert.equal(hAt.billingMonths, 6);
  assert.equal(hAt.effectiveGstThreshold, 45000);
  assert.equal(hAt.currentChargesTotal, 45000);
  assert.equal(hAt.gstApplied, false);

  // Yearly (12x): ₹90,000 vs ₹90,000 threshold -> exempt!
  const yAt = computeUnitMaintenanceCharges(
    atThresholdUnit,
    heads,
    { gstApplicable: true, gstThresholdMonthly: 7500, gstRate: 18 },
    'YEARLY'
  );
  assert.equal(yAt.billingMonths, 12);
  assert.equal(yAt.effectiveGstThreshold, 90000);
  assert.equal(yAt.currentChargesTotal, 90000);
  assert.equal(yAt.gstApplied, false);

  // Slightly above threshold: 1402 sqft => ₹7,510/mo => ₹22,530 Quarterly (> ₹22,500) => 18% GST on MAINT head only
  const aboveUnit: SocietyUnit = { ...atThresholdUnit, id: 'u_above', areaSqFt: 1402 };
  const qAbove = computeUnitMaintenanceCharges(
    aboveUnit,
    heads,
    { gstApplicable: true, gstThresholdMonthly: 7500, gstRate: 18 },
    'QUARTERLY'
  );
  assert.equal(qAbove.billingMonths, 3);
  assert.equal(qAbove.currentChargesTotal, 22530); // (7010 + 500) * 3
  assert.equal(qAbove.gstApplied, true);
  // 18% GST on MAINT line (21030 * 0.18 = 3785.40 -> 1892.70 + 1892.70)
  assert.equal(qAbove.totalTax, 3785.4);

  // Non-GST Society stays 0% even on Yearly ₹90,000+
  const nonGstYearly = computeUnitMaintenanceCharges(
    aboveUnit,
    heads,
    { gstApplicable: false, gstThresholdMonthly: 7500, gstRate: 18 },
    'YEARLY'
  );
  assert.equal(nonGstYearly.billingMonths, 12);
  assert.equal(nonGstYearly.gstApplied, false);
  assert.equal(nonGstYearly.totalTax, 0);
});

test('Society Billing Frequency Labels & Bulk Period Overlap Protection', () => {
  assert.equal(resolveSocietyBillingPeriod('2026-Q1').label, 'Q1 (Apr–Jun 2026)');
  assert.equal(resolveSocietyBillingPeriod('2026-H1').label, 'H1 (Apr–Sep 2026)');
  assert.equal(resolveSocietyBillingPeriod('FY2026-27').label, 'FY 2026-27');
  assert.equal(formatBillingMonthLabel('2026-12'), 'Dec 2026');

  let app = makeTestAppData();
  app.societyUnits = [
    {
      id: 'unit_q1',
      wingId: 'wing_a',
      wingName: 'Wing A',
      unitNumber: 'A-701',
      unitType: 'FLAT',
      floor: '7',
      areaSqFt: 1000,
      ownershipType: 'OWNER',
      memberName: 'Kavita Rao',
      mobile: '9820088776',
      email: '',
      parkingSlots: 1,
      vehicleNumbers: '',
      openingArrears: 0,
      linkedPartyId: 'pty_soc_unit_q1',
      status: 'ACTIVE',
    },
  ];
  app.societySettings = {
    ...app.societySettings!,
    billingFrequency: 'QUARTERLY',
    gstApplicable: false,
  };

  // Generate Quarterly bill for Q1 (Apr–Jun 2026)
  const qGen = generateBulkMonthlySocietyBills(app, {
    billingMonth: '2026-Q1',
    billingFrequency: 'QUARTERLY',
    billDate: '2026-04-01',
    dueDate: '2026-04-15',
  });
  assert.equal(qGen.generatedBills.length, 1);
  const qBill = qGen.generatedBills[0];
  assert.equal(qBill.billingFrequency, 'QUARTERLY');
  assert.equal(qBill.billingMonths, 3);
  assert.equal(qBill.billingPeriodLabel, 'Q1 (Apr–Jun 2026)');
  assert.equal(qBill.billingStartDate, '2026-04-01');
  assert.equal(qBill.billingEndDate, '2026-06-30');
  app = qGen.updatedData;
  assertTrialBalanceBalanced(app, 'After Quarterly Society Billing');

  // Overlapping Monthly bill for 2026-05 (inside Q1 Apr–Jun) must skip already billed unit
  const overlapMonthly = generateBulkMonthlySocietyBills(app, {
    billingMonth: '2026-05',
    billingFrequency: 'MONTHLY',
    billDate: '2026-05-01',
    dueDate: '2026-05-10',
  });
  assert.equal(overlapMonthly.generatedBills.length, 0);
  assert.equal(overlapMonthly.skippedAlreadyBilledCount, 1);

  // Overlapping Half-Yearly H1 (Apr–Sep) also overlaps Q1 and must skip
  const overlapHalfYearly = generateBulkMonthlySocietyBills(app, {
    billingMonth: '2026-H1',
    billingFrequency: 'HALF_YEARLY',
    billDate: '2026-04-01',
    dueDate: '2026-04-15',
  });
  assert.equal(overlapHalfYearly.generatedBills.length, 0);
  assert.equal(overlapHalfYearly.skippedAlreadyBilledCount, 1);

  // Non-overlapping Q2 (Jul–Sep 2026) generates cleanly!
  const q2Gen = generateBulkMonthlySocietyBills(app, {
    billingMonth: '2026-Q2',
    billingFrequency: 'QUARTERLY',
    billDate: '2026-07-01',
    dueDate: '2026-07-15',
  });
  assert.equal(q2Gen.generatedBills.length, 1);
  assert.equal(q2Gen.generatedBills[0].billingPeriodLabel, 'Q2 (Jul–Sep 2026)');
  assertTrialBalanceBalanced(q2Gen.updatedData, 'After Q2 Quarterly Billing');
});

