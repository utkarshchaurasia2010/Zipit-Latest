/**
 * Unit tests for Commissions and Payouts Formulas
 * Run with: node commissions.test.js
 */

import {
  calculateShopCommissionFee,
  calculateShopShare,
  calculateRiderShare,
  calculatePlatformShare,
  calculateOrderCommission,
  round2,
  DEFAULT_COMMISSION_SETTINGS
} from './commissions.js';

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✓ ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failed++;
  }
}

function assertEquals(actual, expected, message) {
  const match = typeof expected === 'number' 
    ? Math.abs(actual - expected) < 0.001 
    : actual === expected;
  if (match) {
    console.log(`  ✓ ${message} [Expected: ${expected}, Got: ${actual}]`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message} [Expected: ${expected}, Got: ${actual}]`);
    failed++;
  }
}

console.log('--- TEST SUITE: COMMISSIONS & PAYOUTS FORMULAS (MODEL B) ---');

// 1. SHOPKEEPER MARKETPLACE COMMISSION & PAYOUT (percent = 7%, cap = 20 vs cap = 0)
console.log('\n1. Testing Shopkeeper Payout & Platform Fee (subtotals: 199, 250, 300, 349, 400)');
// 199 * 7% = 13.93 -> Fee 13.93, Shop Payout = 185.07
assertEquals(calculateShopCommissionFee(199, { shop_commission_percent: 7, shop_commission_cap: 20 }), 13.93, 'Subtotal 199 Platform Fee (Cap 20)');
assertEquals(calculateShopShare(199, { shop_commission_percent: 7, shop_commission_cap: 20 }), 185.07, 'Subtotal 199 Shop Payout (Cap 20)');
// 250 * 7% = 17.50 -> Fee 17.50, Shop Payout = 232.50
assertEquals(calculateShopShare(250, { shop_commission_percent: 7, shop_commission_cap: 20 }), 232.50, 'Subtotal 250 Shop Payout (Cap 20)');
// 300 * 7% = 21.00 -> hits cap 20 -> Fee 20.00, Shop Payout = 280.00
assertEquals(calculateShopCommissionFee(300, { shop_commission_percent: 7, shop_commission_cap: 20 }), 20.00, 'Subtotal 300 Platform Fee (Capped 20)');
assertEquals(calculateShopShare(300, { shop_commission_percent: 7, shop_commission_cap: 20 }), 280.00, 'Subtotal 300 Shop Payout (Cap 20)');
// 349 * 7% = 24.43 -> hits cap 20 -> Shop Payout = 329.00
assertEquals(calculateShopShare(349, { shop_commission_percent: 7, shop_commission_cap: 20 }), 329.00, 'Subtotal 349 Shop Payout (Cap 20)');
// 400 * 7% = 28.00 -> hits cap 20 -> Shop Payout = 380.00
assertEquals(calculateShopShare(400, { shop_commission_percent: 7, shop_commission_cap: 20 }), 380.00, 'Subtotal 400 Shop Payout (Cap 20)');

// Cap OFF (cap = 0): uncapped percentage
console.log('\n2. Testing Shopkeeper Payout with Cap OFF (cap = 0)');
assertEquals(calculateShopShare(300, { shop_commission_percent: 7, shop_commission_cap: 0 }), 279.00, 'Subtotal 300 Shop Payout (Cap OFF: 300 - 21)');
assertEquals(calculateShopShare(349, { shop_commission_percent: 7, shop_commission_cap: 0 }), 324.57, 'Subtotal 349 Shop Payout (Cap OFF: 349 - 24.43)');
assertEquals(calculateShopShare(400, { shop_commission_percent: 7, shop_commission_cap: 0 }), 372.00, 'Subtotal 400 Shop Payout (Cap OFF: 400 - 28)');

// 2. RIDER COMMISSION PERCENT MODE (percent = 4%, min = 10, max = 20)
console.log('\n3. Testing Rider Commission - Percent Mode (4%, min 10, max 20, distance 0-3km)');
assertEquals(calculateRiderShare(199, 2.0, false, { rider_commission_mode: 'percent', rider_commission_percent: 4, rider_commission_min: 10, rider_commission_max: 20 }), 10.00, 'Subtotal 199 (Min applied: 10)');
assertEquals(calculateRiderShare(250, 2.0, false, { rider_commission_mode: 'percent', rider_commission_percent: 4, rider_commission_min: 10, rider_commission_max: 20 }), 10.00, 'Subtotal 250 (Hits 10)');
assertEquals(calculateRiderShare(300, 2.0, false, { rider_commission_mode: 'percent', rider_commission_percent: 4, rider_commission_min: 10, rider_commission_max: 20 }), 12.00, 'Subtotal 300 (4% = 12)');
assertEquals(calculateRiderShare(349, 2.0, false, { rider_commission_mode: 'percent', rider_commission_percent: 4, rider_commission_min: 10, rider_commission_max: 20 }), 13.96, 'Subtotal 349 (4% = 13.96)');
assertEquals(calculateRiderShare(600, 2.0, false, { rider_commission_mode: 'percent', rider_commission_percent: 4, rider_commission_min: 10, rider_commission_max: 20 }), 20.00, 'Subtotal 600 (Max applied: 20)');

// 3. RIDER COMMISSION FLAT MODE (flat = 12)
console.log('\n4. Testing Rider Commission - Flat Mode (Flat 12)');
assertEquals(calculateRiderShare(199, 1.5, false, { rider_commission_mode: 'flat', rider_flat_amount: 12 }), 12.00, 'Subtotal 199 Flat mode');
assertEquals(calculateRiderShare(400, 2.5, false, { rider_commission_mode: 'flat', rider_flat_amount: 12 }), 12.00, 'Subtotal 400 Flat mode');

// 4. DISTANCE BANDS (0-3km: +0, 3-6km: +3, 6-8km: +6)
console.log('\n5. Testing Distance Bands');
assertEquals(calculateRiderShare(250, 2.1, false, { rider_commission_mode: 'flat', rider_flat_amount: 12, rider_distance_addon_3_6km: 3, rider_distance_addon_6_8km: 6 }), 12.00, 'Band 0-3km: no addon');
assertEquals(calculateRiderShare(250, 4.5, false, { rider_commission_mode: 'flat', rider_flat_amount: 12, rider_distance_addon_3_6km: 3, rider_distance_addon_6_8km: 6 }), 15.00, 'Band 3-6km: +3 addon');
assertEquals(calculateRiderShare(250, 7.2, false, { rider_commission_mode: 'flat', rider_flat_amount: 12, rider_distance_addon_3_6km: 3, rider_distance_addon_6_8km: 6 }), 18.00, 'Band 6-8km: +6 addon');
assertEquals(calculateRiderShare(250, 4.5, true, {}), 0.00, 'Store Pickup: Rider share is 0');

// 5. MODEL B PLATFORM SHARE FORMULA
console.log('\n6. Testing Model B Platform Share & Negative Margin Flag');
// subtotal: 300, shopShare: 280 (Platform Fee = 20), deliveryFee: 20, smallOrderFee: 0, riderShare: 15
// platform_share = (300 - 280) + 20 + 0 - 15 = 25.00
const pShare = calculatePlatformShare({
  subtotal: 300,
  deliveryFee: 20,
  smallOrderFee: 0,
  shopShare: 280,
  riderShare: 15
});
assertEquals(pShare, 25.00, 'Platform share positive calculation (Fee 20 + Del 20 - Rider 15)');

// Free delivery (deliveryFee = 0) on small order where rider payout > platform fee -> negative margin
// subtotal: 199, shopShare: 185.07 (Fee = 13.93), deliveryFee: 0, riderShare: 18
// platform_share = 13.93 + 0 - 18 = -4.07
const negPShare = calculatePlatformShare({
  subtotal: 199,
  deliveryFee: 0,
  smallOrderFee: 0,
  shopShare: 185.07,
  riderShare: 18
});
assertEquals(negPShare, -4.07, 'Platform share negative (flagged red)');
assert(negPShare < 0, 'Negative platform share correctly flagged');

// Full order calculation without wholesale cost_price
const mockDeliveredOrder = {
  id: 'ord-modelb-1',
  status: 'Delivered',
  total: 320,
  delivery_fee: 20,
  items: [{ id: 'p1', name: 'Atta', price: 300, qty: 1 }]
};
const fullCalc = calculateOrderCommission(mockDeliveredOrder, new Map(), { shop_commission_percent: 7, shop_commission_cap: 20 });
assertEquals(fullCalc.shop_share, 280.00, 'Full order shop_share = 280.00');
assert(fullCalc.platform_share !== null, 'Platform share is computed without requiring wholesale cost');

// 6. CANCELLED / REFUNDED ORDER TEST
console.log('\n7. Testing Cancelled / Refunded Order (Void Status)');
const mockRefundedOrder = {
  id: 'ord-test-refund-123',
  status: 'Refunded',
  total: 350,
  items: [{ id: 'p1', name: 'Milk', price: 50, qty: 2 }]
};
const refundCalc = calculateOrderCommission(mockRefundedOrder, new Map());
assertEquals(refundCalc.status, 'void', 'Refunded order status is void');
assertEquals(refundCalc.shop_share, 0, 'Void order shop share is 0');
assertEquals(refundCalc.rider_share, 0, 'Void order rider share is 0');

console.log(`\n========================================`);
console.log(`TEST SUMMARY: ${passed} Passed, ${failed} Failed`);
console.log(`========================================`);

if (failed > 0) {
  process.exit(1);
}
