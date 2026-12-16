import test from 'node:test';
import assert from 'node:assert/strict';
import { AppData, SocietyComplaint, SocietyNotice } from '../types';
import { createFreshAppData } from './storage';
import { createDefaultSocietyMaintenanceHeads, DEFAULT_SOCIETY_SETTINGS } from './societyManagement';
import {
  SHARDED_COLLECTION_KEYS,
  assembleAppDataFromShardsAndHeader,
  buildShardsForCollection,
  getCloudSyncDiagnostics,
  mergeCloudAndLocalAppData,
} from './cloudSync';

function makeHousingSocietyAppData(idSuffix: string): AppData {
  const base = createFreshAppData(`cmp_soc_${idSuffix}`, `Evergreen CHS ${idSuffix}`);
  const heads = createDefaultSocietyMaintenanceHeads();
  return {
    ...base,
    company: {
      ...base.company,
      id: `cmp_soc_${idSuffix}`,
      isConfigured: true,
      industryPreset: 'HOUSING_SOCIETY',
      industryType: 'HOUSING_SOCIETY',
      societyGstApplicable: true,
    },
    societySettings: {
      ...DEFAULT_SOCIETY_SETTINGS,
      societyName: `Evergreen CHS ${idSuffix}`,
      gstApplicable: true,
      registrationNumber: 'MUM/HSG/9988',
    },
    societyWings: [
      { id: `wing_a_${idSuffix}`, name: 'Wing A', code: 'A', totalFloors: 10 },
    ],
    societyUnits: [
      {
        id: `unit_a101_${idSuffix}`,
        wingId: `wing_a_${idSuffix}`,
        wingName: 'Wing A',
        unitNumber: 'A-101',
        unitType: 'FLAT',
        floor: '1',
        areaSqFt: 1100,
        ownershipType: 'OWNER',
        memberName: 'Rajesh Sharma',
        mobile: '9820011223',
        email: 'rajesh@example.com',
        parkingSlots: 1,
        openingArrears: 500,
        linkedPartyId: `pty_soc_a101_${idSuffix}`,
        status: 'ACTIVE',
      },
    ],
    societyMaintenanceHeads: heads,
    societyHeads: heads,
    societyBills: [
      {
        id: `bill_202604_a101_${idSuffix}`,
        billNumber: 'MAINT/202604/A101-001',
        billingMonth: '2026-04',
        billDate: '2026-04-01',
        dueDate: '2026-04-10',
        unitId: `unit_a101_${idSuffix}`,
        wingId: `wing_a_${idSuffix}`,
        wingName: 'Wing A',
        unitNumber: 'A-101',
        memberName: 'Rajesh Sharma',
        ownershipType: 'OWNER',
        areaSqFt: 1100,
        parkingSlots: 1,
        partyId: `pty_soc_a101_${idSuffix}`,
        lines: [],
        currentChargesTotal: 5500,
        gstApplied: false,
        gstRate: 0,
        cgstAmount: 0,
        sgstAmount: 0,
        totalTax: 0,
        roundOff: 0,
        grandTotal: 5500,
        previousArrears: 500,
        lateFeeApplied: 0,
        lateFeePaid: 0,
        totalPayableWithArrears: 6000,
        amountPaid: 0,
        status: 'UNPAID',
        linkedInvoiceId: `inv_soc_202604_a101_${idSuffix}`,
      },
    ],
    societyReceipts: [
      {
        id: `rcpt_01_${idSuffix}`,
        receiptNumber: 'SRCP/2026/0001',
        date: '2026-04-05',
        billId: `bill_202604_a101_${idSuffix}`,
        billNumber: 'MAINT/202604/A101-001',
        billingMonth: '2026-04',
        unitId: `unit_a101_${idSuffix}`,
        wingName: 'Wing A',
        unitNumber: 'A-101',
        memberName: 'Rajesh Sharma',
        partyId: `pty_soc_a101_${idSuffix}`,
        amount: 500,
        lateFeeCollected: 0,
        totalReceived: 500,
        paymentMode: 'UPI',
        depositAccountId: 'acc_bank',
        depositAccountName: 'Bank Account',
        linkedVoucherId: `vch_soc_01_${idSuffix}`,
      },
    ],
    societyNotices: [
      {
        id: `notice_01_${idSuffix}`,
        title: 'Annual General Meeting',
        message: 'AGM scheduled on Sunday 10 AM at Clubhouse.',
        date: '2026-04-02',
        status: 'ACTIVE',
      },
    ],
    societyComplaints: [
      {
        id: `cmp_tkt_01_${idSuffix}`,
        ticketNumber: 'TKT-101',
        unitId: `unit_a101_${idSuffix}`,
        wingId: `wing_a_${idSuffix}`,
        wingName: 'Wing A',
        unitNumber: 'A-101',
        memberName: 'Rajesh Sharma',
        title: 'Lift light flickering',
        status: 'OPEN',
        date: '2026-04-03',
      },
    ],
  };
}

test('SHARDED_COLLECTION_KEYS covers all Housing Society collections', () => {
  for (const key of [
    'societyWings',
    'societyUnits',
    'societyMaintenanceHeads',
    'societyHeads',
    'societyBills',
    'societyReceipts',
    'societyNotices',
    'societyComplaints',
  ] as const) {
    assert.ok(SHARDED_COLLECTION_KEYS.includes(key), `Missing shard key: ${key}`);
  }
});

test('Housing Society sharded v2 upload serialization and download hydration round-trip', () => {
  const source = makeHousingSocietyAppData('dev1');
  const diagnostics = getCloudSyncDiagnostics(source);
  assert.ok(diagnostics.shardCount > 0);

  const shardDocs: Array<Record<string, any>> = [];
  for (const key of SHARDED_COLLECTION_KEYS) {
    const arr =
      key === 'societyHeads' || key === 'societyMaintenanceHeads'
        ? source.societyMaintenanceHeads || []
        : ((source as any)[key] || []);
    if (!Array.isArray(arr) || arr.length === 0) continue;
    const built = buildShardsForCollection(key, arr);
    for (const s of built) {
      shardDocs.push({
        id: s.shardId,
        collectionKey: key,
        shardIndex: s.shardIndex,
        items: s.items,
      });
    }
  }

  const hydrated = assembleAppDataFromShardsAndHeader(
    'cmp_user1',
    {
      syncSchemaVersion: 2,
      company: {
        name: source.company.name,
        industryType: 'HOUSING_SOCIETY',
        societyGstApplicable: true,
      },
      societySettings: source.societySettings,
    },
    shardDocs
  );

  assert.equal(hydrated.company.industryType, 'HOUSING_SOCIETY');
  assert.equal(hydrated.company.industryPreset, 'HOUSING_SOCIETY');
  assert.equal(hydrated.company.societyGstApplicable, true);
  assert.equal(hydrated.societySettings?.gstApplicable, true);
  assert.equal(hydrated.societyWings?.length, 1);
  assert.equal(hydrated.societyUnits?.length, 1);
  assert.equal(hydrated.societyMaintenanceHeads?.length, source.societyMaintenanceHeads?.length);
  assert.equal(hydrated.societyHeads?.length, source.societyMaintenanceHeads?.length);
  assert.equal(hydrated.societyBills?.length, 1);
  assert.equal(hydrated.societyReceipts?.length, 1);
  assert.equal(hydrated.societyNotices?.length, 1);
  assert.equal(hydrated.societyComplaints?.length, 1);
});

test('Housing Society legacy v1 hydration syncs company.societyGstApplicable, industryType, and societyHeads alias', () => {
  const hydratedV1 = assembleAppDataFromShardsAndHeader(
    'cmp_v1',
    {
      syncSchemaVersion: 1,
      company: {
        name: 'Legacy Society',
        industryType: 'HOUSING_SOCIETY',
        societyGstApplicable: true,
      },
      societyHeads: createDefaultSocietyMaintenanceHeads().slice(0, 2),
      societyNotices: [{ id: 'n1', title: 'Water Shutdown', date: '2026-04-08' }],
      societyComplaints: [{ id: 'c1', title: 'Gate InterCom', status: 'OPEN' }],
    },
    []
  );

  assert.equal(hydratedV1.company.industryPreset, 'HOUSING_SOCIETY');
  assert.equal(hydratedV1.company.societyGstApplicable, true);
  assert.equal(hydratedV1.societySettings?.gstApplicable, true);
  assert.equal(hydratedV1.societyMaintenanceHeads?.length, 2);
  assert.equal(hydratedV1.societyHeads?.length, 2);
  assert.equal(hydratedV1.societyNotices?.length, 1);
  assert.equal(hydratedV1.societyComplaints?.length, 1);
});

test('Multi-device merge deduplicates concurrent Society records while preserving unique additions and payment status', () => {
  const remote = makeHousingSocietyAppData('remote');
  // Remote has paid the April bill and resolved TKT-101
  remote.societyBills = remote.societyBills!.map((b) => ({
    ...b,
    amountPaid: 5500,
    status: 'PAID',
  }));
  remote.societyComplaints = remote.societyComplaints!.map((c) => ({
    ...c,
    status: 'RESOLVED',
    resolutionNote: 'Replaced LED driver',
  }));

  const local = makeHousingSocietyAppData('local');
  // Local had the same logical Wing A, A-101, same April bill (still UNPAID locally), same receipt SRCP/2026/0001,
  // PLUS a brand new offline unit A-102, a new notice, and a new complaint:
  local.societyUnits!.push({
    id: 'unit_a102_local',
    wingId: 'wing_a_local',
    wingName: 'Wing A',
    unitNumber: 'A-102',
    unitType: 'FLAT',
    floor: '1',
    areaSqFt: 1200,
    ownershipType: 'TENANT',
    memberName: 'Priya Verma',
    mobile: '9820022334',
    parkingSlots: 1,
    linkedPartyId: 'pty_soc_a102_local',
    status: 'ACTIVE',
  });
  local.parties.push({
    id: 'pty_soc_a102_local',
    code: 'SOC-WINGAA102',
    name: 'A-102 - Priya Verma',
    type: 'CUSTOMER',
    gstin: '',
    pan: '',
    email: '',
    phone: '9820022334',
    address: 'Wing A, Flat/Unit A-102',
    state: 'Maharashtra',
    stateCode: '27',
    creditLimit: 0,
    openingBalance: 0,
    balanceType: 'DR',
  });
  const extraNotice: SocietyNotice = {
    id: 'notice_02_local',
    title: 'Society Parking Sticker Drive',
    date: '2026-04-06',
    status: 'ACTIVE',
  };
  const extraComplaint: SocietyComplaint = {
    id: 'cmp_tkt_02_local',
    ticketNumber: 'TKT-102',
    unitId: 'unit_a102_local',
    wingId: 'wing_a_local',
    wingName: 'Wing A',
    unitNumber: 'A-102',
    title: 'Water leakage in balcony',
    status: 'OPEN',
    date: '2026-04-07',
  };
  local.societyNotices!.push(extraNotice);
  local.societyComplaints!.push(extraComplaint);

  const merged = mergeCloudAndLocalAppData(local, remote);

  // Deduplicated Wing A -> 1 wing
  assert.equal(merged.societyWings?.length, 1);
  // Wing A / A-101 deduplicated + A-102 kept -> 2 units total, both pointing to canonical remote wing_a_remote
  assert.equal(merged.societyUnits?.length, 2);
  assert.ok(merged.societyUnits?.every((u) => u.wingId === 'wing_a_remote'));
  // Linked party for new local unit A-102 preserved
  assert.ok(merged.parties.some((p) => p.id === 'pty_soc_a102_local'));
  // Bill deduplicated -> 1 bill with PAID status retained
  assert.equal(merged.societyBills?.length, 1);
  assert.equal(merged.societyBills?.[0].status, 'PAID');
  assert.equal(merged.societyBills?.[0].amountPaid, 5500);
  // Receipt deduplicated by receiptNumber -> 1 receipt
  assert.equal(merged.societyReceipts?.length, 1);
  // Notice: AGM deduplicated + Parking Sticker kept -> 2 notices
  assert.equal(merged.societyNotices?.length, 2);
  // Complaint: TKT-101 deduplicated with RESOLVED status + TKT-102 kept -> 2 complaints
  assert.equal(merged.societyComplaints?.length, 2);
  const tkt101 = merged.societyComplaints?.find((c) => c.ticketNumber === 'TKT-101');
  assert.equal(tkt101?.status, 'RESOLVED');
  // Baseline-aware remote deletion: if an item was in baselineIds and removed in remote, do not resurrect
  const afterDeleteRemote: AppData = {
    ...merged,
    societyNotices: merged.societyNotices!.filter((n) => n.id !== 'notice_02_local'),
  };
  const mergedWithDeletion = mergeCloudAndLocalAppData(merged, afterDeleteRemote, {
    baselineIds: {
      societyNotices: new Set(['notice_01_remote', 'notice_02_local']),
    },
  });
  assert.equal(mergedWithDeletion.societyNotices?.length, 1);
  assert.equal(mergedWithDeletion.societyNotices?.[0].title, 'Annual General Meeting');
});
