import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HISABVEDA_LEAD_CAPTURED_KEY,
  hasCapturedWebsiteLead,
  isValidIndianMobile,
  isValidLeadEmail,
  normalizeIndianMobile,
  validateWebsiteDownloadLead,
  WEBSITE_LEAD_BUSINESS_TYPES,
} from './mobileVerification';

test('normalizeIndianMobile & isValidIndianMobile enforce strict 10-digit Indian numbers starting 6-9', () => {
  assert.equal(normalizeIndianMobile('+91 98765-43210'), '9876543210');
  assert.equal(normalizeIndianMobile('08109955303'), '8109955303');
  assert.equal(isValidIndianMobile('9876543210'), true);
  assert.equal(isValidIndianMobile('6000000000'), true);
  assert.equal(isValidIndianMobile('5876543210'), false);
  assert.equal(isValidIndianMobile('1234567890'), false);
  assert.equal(isValidIndianMobile('987654321'), false);
});

test('isValidLeadEmail validates email structure strictly', () => {
  assert.equal(isValidLeadEmail('owner@hisabveda.com'), true);
  assert.equal(isValidLeadEmail('user.name+tag@company.co.in'), true);
  assert.equal(isValidLeadEmail('invalid-email'), false);
  assert.equal(isValidLeadEmail('missing@tld'), false);
  assert.equal(isValidLeadEmail('@nodomain.com'), false);
});

test('validateWebsiteDownloadLead validates all mandatory fields and optional city', () => {
  const missingName = validateWebsiteDownloadLead({
    fullOrBusinessName: ' ',
    mobile: '9876543210',
    email: 'owner@shop.in',
    businessType: 'Kirana/Supermarket',
  });
  assert.equal(missingName.valid, false);

  const badMobile = validateWebsiteDownloadLead({
    fullOrBusinessName: 'Sharma Kirana Store',
    mobile: '4123456789',
    email: 'owner@shop.in',
    businessType: 'Kirana/Supermarket',
  });
  assert.equal(badMobile.valid, false);

  const badEmail = validateWebsiteDownloadLead({
    fullOrBusinessName: 'Sharma Kirana Store',
    mobile: '9876543210',
    email: 'owner@invalid',
    businessType: 'Kirana/Supermarket',
  });
  assert.equal(badEmail.valid, false);

  const missingType = validateWebsiteDownloadLead({
    fullOrBusinessName: 'Sharma Kirana Store',
    mobile: '9876543210',
    email: 'owner@shop.in',
    businessType: '',
  });
  assert.equal(missingType.valid, false);

  const validNoCity = validateWebsiteDownloadLead({
    fullOrBusinessName: 'Sharma Kirana Store',
    mobile: '+91 9876543210',
    email: ' owner@shop.in ',
    businessType: 'Kirana/Supermarket',
  });
  assert.equal(validNoCity.valid, true);
  assert.equal(validNoCity.normalized?.mobile, '9876543210');
  assert.equal(validNoCity.normalized?.email, 'owner@shop.in');
  assert.equal(validNoCity.normalized?.city, '');

  const validWithCity = validateWebsiteDownloadLead({
    fullOrBusinessName: 'Apex Pharma',
    mobile: '8109955303',
    email: 'apex@pharma.in',
    businessType: 'Medical/Pharmacy',
    city: 'Bhopal',
  });
  assert.equal(validWithCity.valid, true);
  assert.equal(validWithCity.normalized?.city, 'Bhopal');
});

test('WEBSITE_LEAD_BUSINESS_TYPES includes all 8 required trade options', () => {
  const expected = [
    'Kirana/Supermarket',
    'Medical/Pharmacy',
    'Garments/Footwear',
    'Electronics/Mobile',
    'Wholesale/Traders',
    'Restaurant/Cafe',
    'School/College/Coaching',
    'Other',
  ];
  assert.deepEqual([...WEBSITE_LEAD_BUSINESS_TYPES], expected);
});

test('hasCapturedWebsiteLead reads hisabveda_lead_captured flag safely', () => {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => store.set(k, String(v)),
    removeItem: (k: string) => store.delete(k),
  };

  assert.equal(hasCapturedWebsiteLead(), false);
  store.set(HISABVEDA_LEAD_CAPTURED_KEY, 'true');
  assert.equal(hasCapturedWebsiteLead(), true);
  delete (globalThis as any).localStorage;
});
