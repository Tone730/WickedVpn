import test from "node:test"; import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createStore, createAccount, verifyAccount, adminListUsers, verifyStripeWebhook,
  verifyPayPalWebhook, handlePaymentEvent, adminServerAction, reportServerHealth, pickServer,
  adminHealth, createTicket, userTickets, replyTicket, adminTickets, adminTicketAction,
  serializeStore, deserializeStore } from "../../server/backend/core.mjs";

function stripeEvent(store, type="checkout.session.completed", plan="pro", days=30, id="evt_1"){
  const userId = adminListUsers(store).users[0].id;
  return { id, type, data:{ object:{ payment_status:"paid", client_reference_id:userId, metadata:{plan,days:String(days)} } } };
}
test("stripe webhook signature verified, tamper + stale rejected", () => {
  const secret="whsec_test", body=JSON.stringify({id:"evt_x",type:"checkout.session.completed"});
  const t=Math.floor(Date.now()/1000);
  const sig=createHmac("sha256",secret).update(`${t}.${body}`).digest("hex");
  assert.equal(verifyStripeWebhook(body,`t=${t},v1=${sig}`,secret).ok,true);
  assert.equal(verifyStripeWebhook(body+" ",`t=${t},v1=${sig}`,secret).ok,false);
  assert.equal(verifyStripeWebhook(body,`t=${t-3600},v1=${sig}`,secret).ok,false);
  assert.equal(verifyStripeWebhook(body,`t=${t},v1=${sig}`,"").ok,false);
});
test("payment grants plan, idempotent, refund revokes", () => {
  const store=createStore(); const {accountNumber}=createAccount(store);
  const ev=stripeEvent(store);
  const r=handlePaymentEvent(store,"stripe",ev); assert.equal(r.ok,true);
  assert.equal(verifyAccount(store,accountNumber).plan,"pro");
  assert.equal(verifyAccount(store,accountNumber).access,"active");
  const dup=handlePaymentEvent(store,"stripe",ev); assert.equal(dup.duplicate,true);
  const refund={id:"evt_2",type:"charge.refunded",data:{object:{client_reference_id:adminListUsers(store).users[0].id,metadata:{}}}};
  assert.equal(handlePaymentEvent(store,"stripe",refund).result,"revoked");
  assert.equal(verifyAccount(store,accountNumber).plan,"none");
});
test("unpaid / unknown user / no plan = no grant", () => {
  const store=createStore(); const {accountNumber}=createAccount(store);
  const unpaid=stripeEvent(store); unpaid.data.object.payment_status="unpaid";
  assert.equal(handlePaymentEvent(store,"stripe",unpaid).ignored,"unpaid checkout");
  const ghost={id:"evt_g",type:"invoice.paid",data:{object:{client_reference_id:"ffffffffffff",metadata:{plan:"pro"}}}};
  assert.equal(handlePaymentEvent(store,"stripe",ghost).ok,false);
  const noPlan=stripeEvent(store,"invoice.paid","gold",30,"evt_np");
  assert.equal(handlePaymentEvent(store,"stripe",noPlan).ok,false);
  assert.equal(verifyAccount(store,accountNumber).plan,"none");
});
test("paypal verify via API + custom_id grant", async () => {
  const store=createStore(); const {accountNumber}=createAccount(store);
  const userId=adminListUsers(store).users[0].id;
  const event={id:"WH-1",event_type:"PAYMENT.CAPTURE.COMPLETED",resource:{custom_id:`${userId}:basic:30`}};
  const fetchFn=async(url)=>({json:async()=>url.includes("oauth")?{access_token:"tok"}:{verification_status:"SUCCESS"}});
  const env={PAYPAL_WEBHOOK_ID:"wh",PAYPAL_CLIENT_ID:"cid",PAYPAL_CLIENT_SECRET:"sec"};
  const v=await verifyPayPalWebhook(event,{},env,fetchFn); assert.equal(v.ok,true);
  assert.equal(handlePaymentEvent(store,"paypal",event).result,"granted:basic:30d");
  assert.equal(verifyAccount(store,accountNumber).plan,"basic");
  assert.equal((await verifyPayPalWebhook(event,{}, {},fetchFn)).ok,false);
});
test("server health + load balancing excludes down/stale, picks least loaded", () => {
  const store=createStore(); const now=Date.now();
  for(const id of ["us-a","us-b","us-c"]) adminServerAction(store,"add",{id,city:"NYC",country:"United States",host:id+".example"});
  reportServerHealth(store,"us-a",{loadPct:90,peers:50,latencyMs:20},now);
  reportServerHealth(store,"us-b",{loadPct:10,peers:2,latencyMs:30},now);
  reportServerHealth(store,"us-c",{loadPct:5,up:false},now);
  const pick=pickServer(store,{country:"United States"},now);
  assert.equal(pick.ok,true); assert.equal(pick.server.id,"us-b");
  assert.equal(adminHealth(store,now).servers.find(s=>s.id==="us-c").status,"down");
  // stale: 10 min later all excluded
  assert.equal(pickServer(store,{},now+10*60*1000).ok,false);
});
test("support tickets lifecycle + limits + persistence", () => {
  const store=createStore(); const {accountNumber}=createAccount(store);
  const t=createTicket(store,accountNumber,"Can't connect","Handshake fails");
  assert.equal(t.ok,true);
  assert.equal(adminTickets(store).open,1);
  assert.equal(adminTicketAction(store,t.ticket.id,"reply",{message:"Try port 51820"}).ticket.status,"answered");
  assert.equal(replyTicket(store,accountNumber,t.ticket.id,"Works now").ticket.status,"open");
  assert.equal(adminTicketAction(store,t.ticket.id,"close").ticket.status,"closed");
  assert.equal(replyTicket(store,accountNumber,t.ticket.id,"more").ok,false);
  assert.equal(userTickets(store,accountNumber).tickets.length,1);
  assert.equal(createTicket(store,"1111111111111111","x","y").ok,false);
  const restored=deserializeStore(serializeStore(store));
  assert.equal(adminTickets(restored).tickets.length,1);
});
