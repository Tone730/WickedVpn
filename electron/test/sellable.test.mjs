import test from "node:test"; import assert from "node:assert";
import { PRICING, checkoutLink, planLabel, validReferralCode, EMPTY_CHECKOUT } from "../../src/lib/sellable.ts";
import { createStore, createAccount, registerDevice, removeDevice, referralCode, applyReferral, adminAuthorized, adminStats, adminSetPlan, adminAction, PLANS } from "../../server/backend/core.mjs";
test("pricing honest: paid not live, no checkout link by default",()=>{
  assert.equal(PRICING.find(p=>p.id==="pro").priceUsd,5);
  assert.equal(checkoutLink(EMPTY_CHECKOUT,"pro"),null);
  assert.ok(planLabel("pro").includes("not open"));
  assert.equal(checkoutLink({stripe:{pro:"https://buy.stripe.com/x"},paypal:{}},"pro"),"https://buy.stripe.com/x");
  assert.equal(checkoutLink({stripe:{pro:"http://evil"},paypal:{}},"pro"),null);
});
test("device limits enforced per plan",()=>{
  const s=createStore(); const a=createAccount(s).accountNumber;
  assert.equal(registerDevice(s,a,"device-aaa1").ok,false); // pending: no access until admin grants
  adminAction(s,a,"grant-free");
  assert.ok(registerDevice(s,a,"device-aaa1").ok);
  assert.equal(registerDevice(s,a,"device-bbb2").ok,false); // free = 1
  assert.ok(adminSetPlan(s,a,"basic").ok);
  assert.ok(registerDevice(s,a,"device-bbb2").ok);
  assert.ok(removeDevice(s,a,"device-bbb2").ok);
  assert.equal(PLANS.pro.devices,10);
});
test("referrals + admin auth",()=>{
  const s=createStore(); const a=createAccount(s).accountNumber; const b=createAccount(s).accountNumber;
  assert.ok(validReferralCode(referralCode(a)));
  assert.ok(applyReferral(s,b,referralCode(a)).ok);
  assert.equal(applyReferral(s,b,referralCode(a)).ok,false);
  assert.equal(applyReferral(s,a,referralCode(a)).ok,false);
  assert.equal(adminAuthorized("","x"),false);
  assert.equal(adminAuthorized("secret-token","wrong"),false);
  assert.ok(adminAuthorized("secret-token","secret-token"));
  assert.equal(adminStats(s).accounts,2);
});
