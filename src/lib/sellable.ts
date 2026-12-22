// Sellable pack: honest pricing + checkout placeholders. Empty link =
// payments not open. Never put secret keys in client code.
export const PRICING = [
  { id:"free", name:"Free", priceUsd:0, devices:1, live:true },
  { id:"basic", name:"Basic", priceUsd:3, devices:5, live:false },
  { id:"pro", name:"Pro", priceUsd:5, devices:10, live:false },
] as const;
export type CheckoutConfig = { stripe:Record<string,string>; paypal:Record<string,string> };
export const EMPTY_CHECKOUT: CheckoutConfig = { stripe:{}, paypal:{} };
export function checkoutLink(cfg:CheckoutConfig, planId:string):string|null{
  const link = cfg.stripe[planId] || cfg.paypal[planId] || "";
  return /^https:\/\//.test(link) ? link : null;
}
export function planLabel(planId:string, cfg:CheckoutConfig=EMPTY_CHECKOUT):string{
  const p = PRICING.find(x=>x.id===planId); if(!p) return "Unknown plan";
  if(p.priceUsd===0) return "Free — available now";
  return checkoutLink(cfg,planId) ? `$${p.priceUsd}/mo` : `$${p.priceUsd}/mo planned — payments not open yet`;
}
export function validReferralCode(code:string):boolean{
  return /^WICKED-[0-9A-F]{8}$/.test(String(code??"").trim().toUpperCase());
}
