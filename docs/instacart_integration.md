# InstaCart Payment Integration: APIs, Processor Pathways, and Web3 Explorations

## Executive Summary

InstaCart’s payment ecosystem spans three distinct surfaces that serve different audiences and purposes: Instacart Connect for retailer integrations, the Instacart Developer Platform for third‑party applications, and Instacart Storefront for consumer checkout configuration. Together, these surfaces define how orders are created, paid for, reconciled, and attributed, but they do so without exposing public endpoints that would let an external processor initiate checkout or handle funds directly. Instead, InstaCart operates the checkout and payment orchestration layer, relying on Stripe for card processing and on Braintree for PayPal and Venmo, while also supporting alternative methods such as Apple Pay, Google Pay, Klarna, and SNAP EBT for eligible orders. This division of responsibilities means third parties integrate around Instacart’s commerce and fulfillment APIs rather than substituting their own PSPs into Instacart’s checkout flow.[^1][^2][^3][^5]

A core responsibility of any grocery marketplace is accurate financial reconciliation between what customers pay online and what actually rings at the point of sale (POS). Instacart Connect’s Transactions API and its companion file-upload mechanism provide the pathway for retailers to send POS transaction data—ideally within 10 minutes of purchase—to support reconciliation, invoice adjustments, and compliance with marketplace facilitator tax rules where applicable.[^6][^7][^8] These capabilities emphasize that external processors do not replace InstaCart’s payment flow; they feed authoritative transaction detail into InstaCart’s financial operations.

Web3 and stablecoin payment assertions appear in third‑party coverage that references Stripe Connect infrastructure enabling stablecoin flows. However, there is no official InstaCart documentation confirming live stablecoin or crypto acceptance in production. As a result, any such claims should be treated as market context rather than a committed InstaCart capability.[^19]

Strategic recommendations for prospective integrators are straightforward. First, plan to integrate with Instacart’s Developer Platform for cart and shopping flows while relying on Instacart’s checkout and Instacart’s processors. Second, use Connect’s Transactions API or scheduled file uploads to ensure POS data is available for timely reconciliation. Third, if you operate a marketplace or multi‑merchant platform, model your flows on Stripe Connect patterns (e.g., destination charges, application fees) rather than attempting to insert a separate processor into Instacart’s flow. Finally, treat crypto/stablecoin payments as a forward‑looking area to monitor, and maintain compliance disciplines for alternative methods like SNAP EBT and BNPL.

## InstaCart Integration Surfaces and Payment Responsibilities

InstaCart’s documentation delineates three primary integration surfaces that map to different business needs:

- Instacart Connect: retailer‑facing APIs to add Instacart fulfillment (scheduling, shopping, delivery, pickup), transaction reporting, and post‑checkout experiences into a retailer’s branded e‑commerce. Connect emphasizes operational integration around orders and reconciliation, not the substitution of payment processors.[^1]

- Instacart Developer Platform (IDP): app‑developer APIs to embed Instacart shopping (recipes, lists, product search, retailer discovery) into third‑party experiences, with Instacart handling checkout. IDP does not offer public endpoints for processing payments directly.[^2]

- Instacart Storefront: retailer‑facing configuration for the consumer checkout experience and payment methods. Storefront documents which payment methods are supported and how they are processed, reinforcing that InstaCart orchestrates the checkout and routes methods to its processors.[^3][^4]

Across these surfaces, InstaCart retains ownership of payment orchestration and checkout. The Developer Platform allows third parties to send users into Instacart‑managed checkout; Connect equips retailers with fulfillment and transaction reporting; and Storefront defines how end‑users pay at checkout. No public documentation indicates a way for external PSPs to process payments directly within Instacart’s checkout.[^1][^2][^3][^5]

To clarify responsibilities, Table 1 compares the three surfaces and their payment scope.

To illustrate this division of responsibilities, the following table summarizes each surface’s purpose and its implications for payments.

Table 1. InstaCart Integration Surfaces vs Payment Responsibilities

| Surface | Primary Audience | Purpose | Typical Capabilities | Payment Responsibilities |
|---|---|---|---|---|
| Instacart Connect | Retailers | Add Instacart fulfillment to retailer e‑commerce | Scheduling, shopping, delivery, pickup; post‑checkout; transaction reporting; sandbox testing | Accepts no external PSPs; retailers send POS transaction data for reconciliation; InstaCart handles consumer payment flows | 
| Instacart Developer Platform | App developers | Embed Instacart shopping into third‑party apps | Product discovery, cart creation, retailer discovery, tutorials, references | InstaCart handles checkout; no public endpoints to process payments directly |
| Instacart Storefront | Retailers | Configure consumer checkout | Payment method configuration (cards, wallets, BNPL, SNAP EBT); loyalty prompts; delivery/pickup options | InstaCart orchestrates checkout and routes methods to processors (e.g., Stripe for cards; Braintree for PayPal/Venmo) |

As shown above, each surface complements the others. Developers and retailers integrate around discovery, cart building, fulfillment, and post‑checkout experiences, while InstaCart continues to own the checkout and payments layer.

## Supported Payment Methods and Processors (Storefront)

Instacart Storefront lists the payment methods retailers can offer and identifies their processors. Core methods must be supported; alternative methods can be configured based on retailer preference and eligibility. The most salient configuration considerations for integrators are method availability by vertical (e.g., SNAP EBT only for eligible items), processor mapping, and mutual exclusivity rules that affect cart composition.

To make the method landscape actionable, Table 2 enumerates the core and alternative methods, their processors, and notable constraints.

Table 2. Storefront Payment Methods, Processors, and Constraints

| Category | Method | Processor | Key Constraints and Notes |
|---|---|---|---|
| Core | Credit card (Visa, Mastercard, Discover, American Express) | Stripe | Required; baseline method across delivery and pickup |
| Core | Debit card | Stripe | Required; baseline method across delivery and pickup |
| Core | Prepaid card | Stripe | Subject to issuer-specific authorizations; declines handled by issuer |
| Core | PayPal | Braintree | Not usable for orders containing alcohol or prescriptions; opt‑out possible for Storefront Pro 5 |
| Core | Venmo | Braintree | Not usable for orders containing alcohol or prescriptions; opt‑out possible for Storefront Pro 5 |
| Core | Apple Pay | N/A | Available on iOS and Safari; wallet routing handled by InstaCart |
| Core | Klarna | N/A | BNPL; mutually exclusive with SNAP EBT; opt‑out possible for Storefront Pro 5 |
| Alternative | Instacart credits | N/A | Issued for referrals, issue resolution, and Instacart+ pickup eligibility |
| Alternative | Instacart gift cards | N/A | Redeemable within Instacart apps |
| Alternative | SNAP EBT | N/A | Eligible items only; cannot be combined with Klarna |

Two practical implications follow. First, method configuration must reflect the retailer’s product mix; alcohol and prescription orders, for example, cannot use PayPal or Venmo. Second, eligibility and mutual exclusivity rules (e.g., SNAP EBT versus Klarna) affect cart construction and user experience, and retailers should test these edge cases to prevent checkout friction.[^3]

### Constraints and Mutual Exclusions

Method constraints primarily protect regulatory compliance and card network rules. PayPal and Venmo are excluded for alcohol and prescription orders, while SNAP EBT is limited to eligible items and cannot coexist with Klarna on the same order. Retailers can opt out of certain alternative methods—such as Klarna, PayPal, or Venmo—through Instacart when business or risk priorities warrant it. InstaCart’s checkout pages guide users through these constraints and present viable alternatives when a selected method is unavailable for a given cart.[^3]

## How Payments Move: Stripe Connect Marketplace Model

InstaCart’s use of Stripe Connect underpins its marketplace operations. The company has relied on Stripe since its early growth, using Connect’s configuration to route payments correctly, ensure merchants remain the merchant of record for regulated categories (such as alcohol), and provide dashboards for shoppers and merchants. The platform also benefits from Connect’s onboarding and KYC tooling and its ability to customize statement descriptors, which reduces customer confusion and support volume.[^9]

Technically, InstaCart has described its marketplace charge flows in detail. Retailers are onboarded as connected accounts via OAuth; InstaCart stores each retailer’s connected account ID. Charges can be created with authorization and later capture, or captured immediately, and funds can be routed directly to retailers using the destination parameter. Application fees are used to retain Instacart’s share. Refunds are handled across the platform and connected accounts, with specific API parameters and manual transfer reversals used to keep financial outcomes aligned with the originating flow. Chargebacks are deducted from the platform account. This architecture is illustrative for any integrator that aspires to operate a multi‑merchant grocery marketplace: it shows how marketplace money movement, fees, and refunds can be modeled within Stripe Connect rather than by introducing a new PSP into InstaCart’s checkout.[^10][^11]

Table 3 translates these flows into a concise reference for engineering and product teams.

Table 3. Stripe Connect Flow Reference for Marketplaces

| Flow Element | Purpose | Key Parameters / API Use | Practical Notes |
|---|---|---|---|
| Onboarding | Create and link a retailer’s Stripe connected account | OAuth; store connected account ID | Enables direct payments and account‑level KYC |
| Charges: Auth/Capture | Authorize now, capture later; or immediate capture | charge.amount; customer; capture=false for auth; capture=true for immediate capture | Support inventory holds or instant fulfillment |
| Destination Charges | Route funds directly to retailer | destination=connected_account_id (cannot be changed after charge creation) | Keeps retailer as merchant of record |
| Application Fees | Retain platform’s fee | application_fee_amount (on capture or immediate charge) | Adjusts economics without extra transfers |
| Full Refund | Reverse all components | refund_application_fee=true; reverse_transfer=true | Ensures full reversal across accounts |
| Partial Refund (Retailer Portion) | Reverse portion from retailer | Refund from platform; transfer.reversals.create from retailer | Aligns refunds with who benefited |
| Partial Refund (Instacart Portion) | Reverse portion from platform | Normal refund from platform | Standard platform accounting |
| Chargebacks | Debit from platform | N/A | Platform bears initial chargeback impact |

In practice, these mechanics allow InstaCart to compartmentalize money movement among customers, retailers, and the platform, while preserving compliance and clarity for regulated items and financial reporting.[^10][^11]

## Retailer Data Handoff: POS Transaction Reconciliation via Connect Transactions

Reconciliation is the backbone of accurate invoicing in a grocery marketplace where the physical POS determines the final price, tax, and itemization. Instacart’s Transactions API enables retailers to send POS transaction information programmatically; alternatively, retailers can upload CSV or TXT files via SFTP. Instacart matches these transactions to online orders using both order‑level and item‑level keys and uses the data to adjust customer invoices prior to finalization. In states with marketplace facilitator taxes, tax amounts from the POS feed are used to compute invoices. Timeliness matters: retailers are encouraged to transmit transaction data within 10 minutes of purchase to enable near‑real‑time reconciliation and to prevent mismatches or operational escalations (such as shopper warnings or deactivations).[^6][^7][^8]

Table 4 clarifies the two transmission options and their trade‑offs.

Table 4. Transaction Transmission Options and Operational Trade‑offs

| Option | Latency | Integration Effort | Best Fit |
|---|---|---|---|
| Transaction API | Target within 10 minutes of purchase | Requires API integration and monitoring | Near‑real‑time reconciliation and automated workflows |
| File Upload (SFTP) | Batch cadence (retailer‑defined) | Minimal upfront integration; scheduled file generation and upload | Lower technical lift; operational reconciliation with acceptable delay |

From a compliance perspective, facilitator tax states require accurate tax data to compute invoices. The item‑level and order‑level matching—using keys such as BIN, timestamp, totals, subtotal, and taxes—reduces invoice errors and improves customer trust. InstaCart’s ability to adjust invoices when POS data arrives before finalization is essential to maintaining alignment between what a customer sees online and what they are charged at the register.[^6][^7][^8]

## Developer Platform (IDP): Shopping Journeys and Checkout Attribution

The Instacart Developer Platform equips app developers to build rich, shoppable experiences—recipes, lists, product discovery, and retailer connectivity—that hand off to Instacart’s checkout. The platform provides reference materials, tutorials, and API suites for shopping and retailer management. Crucially, it does not document any public endpoints to process payments directly; InstaCart handles the checkout, including in‑app checkout. For attribution and monetization, InstaCart operates an affiliate program via Impact that tracks conversions and pays commissions for attributed orders. Partners create an Impact account, obtain a partner ID, and apply specific URL parameters to their links for consistent attribution and reporting.[^2][^5][^12]

Table 5 maps IDP capabilities to the business outcomes they enable.

Table 5. IDP Capability Map and Business Outcomes

| Capability Area | Typical Developer Use Cases | Business Outcome |
|---|---|---|
| Shopping APIs | Product discovery; recipe pages with ingredient matching; smart lists mapped to local inventory | Drives add‑to‑cart with accurate pricing and availability; reduces out‑of‑stock friction |
| Retailer APIs | Store and location management; service areas; availability checks | Chooses the right pickup/delivery context; reduces failed fulfillment |
| Tutorials and References | Build recipe and list flows; connect AI agents | Accelerates integration and iteration; lowers support burden |
| Impact Attribution | Link parameterization; conversion tracking via Impact | Monetizes traffic with commissions; enables transparent reporting |

For payment teams, the key implication is that IDP is designed to integrate around InstaCart’s checkout rather than replace it. Conversion tracking and affiliate payouts are handled via Impact, not via custom payment integrations.[^2][^5][^12]

## External Payment Processor Integration: What’s Possible vs Not

Public documentation across Storefront, IDP, and Connect does not expose a path for third‑party PSPs to initiate or process payments within InstaCart’s checkout. InstaCart operates payment orchestration and routes payments to Stripe (for cards) and Braintree (for PayPal/Venmo), while supporting Apple Pay, Google Pay, Klarna, and SNAP EBT. For retailers using Connect, the primary obligation is to send accurate POS data for reconciliation; no documentation suggests swapping InstaCart’s processors for alternatives.[^1][^2][^3][^5][^6]

If your goal is to replicate Instacart‑like flows in your own marketplace, Stripe Connect is the relevant backbone. Use Connect’s marketplace tools to onboard retailers, route payments, collect fees, and handle refunds—without attempting to force a new PSP into InstaCart’s checkout. Equivalently, for an external retailer site, you could accept payments through Stripe and send order data to Instacart via Connect, but you would not redirect customers into InstaCart’s checkout and also process payments on your side.[^11]

Table 6 compares the realistic options.

Table 6. Integration Options Matrix

| Option | What You Get | Constraints |
|---|---|---|
| Build a marketplace using Stripe Connect | Multi‑party money movement; onboarding; KYC; fees; refunds | Requires full PSP integration; not applicable to InstaCart’s own checkout |
| Use IDP to embed InstaCart shopping | Seamless handoff to InstaCart checkout; attribution via Impact | No PSP substitution; InstaCart orchestrates payments |
| Use Connect as a retailer | Fulfillment capabilities; POS reconciliation; post‑checkout | InstaCart handles payments; no external PSP in checkout |

## Web3 / Blockchain: Current Signals vs Practical Paths

Third‑party media coverage in 2025 highlights a growing ecosystem in which Stripe Connect underpins stablecoin payment acceptance, and cites marketplaces such as DoorDash and Instacart as potentially offering stablecoin payments through this infrastructure. However, there is no official InstaCart documentation confirming that crypto or stablecoin payments are live on InstaCart’s marketplace today. Accordingly, crypto acceptance at InstaCart should be treated as industry context and a potential future capability rather than a present‑day pathway.[^19]

Conceptually, grocery marketplaces could explore Web3 rails for supplier payouts, driver settlements, and tokenized loyalty. Stablecoins might reduce cross‑border settlement costs and provide instant, 24/7 clearing; smart contracts could automate conditional releases upon delivery confirmation. Yet in the near term, practical integration paths likely run through existing payment infrastructure—platforms like Stripe Connect—augmented by wallet‑based offers (e.g., merchant loyalty stored in a wallet) rather than directly crypto‑native checkout. Regulatory onboarding and tax treatment add complexity that grocery operators must weigh carefully.

Table 7 frames assertions against evidence.

Table 7. Crypto/Stablecoin Assertion‑to‑Evidence Matrix

| Source | Assertion | Evidence Type | Practical Takeaway |
|---|---|---|---|
| Third‑party media (2025) | Stripe Connect enables stablecoin payments; DoorDash and Instacart users may access stablecoin options | Media coverage; no official product docs | Treat as market trend; monitor official InstaCart announcements before planning integration |

## Implementation Playbooks for Prospective Integrators

Different integrator goals require different technical tracks. The following playbooks synthesize the relevant surfaces and processors into actionable paths.

Playbook A: Marketplace Operator. If you are building a multi‑merchant grocery marketplace, use Stripe Connect to onboard retailers, create and capture charges, route funds with destination parameters, and retain application fees. Implement robust refund handling across platform and connected accounts, and use Connect dashboards for transparency.

Playbook B: Retailer Using Connect. Use Connect’s fulfillment APIs to enable delivery and pickup. Integrate the Transactions API to send item‑level and order‑level POS data within 10 minutes, or adopt SFTP file uploads if API integration is not feasible. Monitor reconciliation outcomes and use post‑checkout APIs to enhance the customer experience.

Playbook C: Third‑Party App via IDP. Build recipe and shopping list experiences with IDP shopping APIs. Instrument your links with Impact attribution parameters. Hand users off to Instacart’s checkout rather than attempting to process payments in‑app.

Playbook D: Web3 Pilot Concept. Explore supplier and driver payouts via stablecoin rails on a private or consortium ledger, governed by delivery confirmation events. Alternatively, pilot tokenized loyalty that lives in existing mobile wallets. Treat crypto acceptance at InstaCart as out‑of‑scope until official documentation appears.

Table 8 maps triggers to API families and operational ownership.

Table 8. Playbook‑to‑API Mapping

| Playbook | Trigger | API Families | Operational Ownership |
|---|---|---|---|
| A: Marketplace Operator | New retailer onboarding | Stripe Connect onboarding; charge creation; transfers; refunds | Platform team owns PSP integration and settlement |
| B: Retailer Using Connect | Launch delivery/pickup; need reconciliation | Fulfillment APIs; Transactions API or SFTP; Post‑checkout | Retailer ops owns POS data quality and timeliness |
| C: Third‑Party App via IDP | Build shoppable recipes/lists | Shopping APIs; Retailer APIs; Impact attribution | Product/engineering own UX and attribution; InstaCart owns checkout |
| D: Web3 Pilot Concept | Lower settlement costs; automate payouts | Private/consortium ledger; stablecoin wallets | Pilot team owns legal, tax, and compliance workstreams |

Across all playbooks, security and compliance considerations remain constant: tokenization, KYC/AML for marketplace participants, and adherence to program rules for alternative payment methods such as SNAP EBT.[^6][^11][^12][^13][^14]

## Compliance and Risk Considerations

Alternative payment methods and marketplace models introduce compliance obligations that must be embedded into design and operations.

- SNAP EBT. Instacart supports SNAP EBT for eligible items and retailers. When offering SNAP EBT, ensure cart composition excludes ineligible items and respect mutual exclusivity with BNPL. Operationally, confirm retailer and store eligibility and configure checkout pages accordingly. For broader context, the United States Department of Agriculture maintains a list of authorized SNAP eCommerce platform providers and stores accepting SNAP online, which highlights the regulatory expectations for secure and private transactions.[^3][^15][^16]

- Regulated categories. Ensuring merchants remain the merchant of record, as Stripe notes in Instacart’s case, is essential for categories such as alcohol. Marketplace payment routing must align with local regulations and card network rules.[^9]

- Chargebacks and refunds. Stripe Connect mechanics determine where funds are debited and how refunds are applied across platform and connected accounts. Operational policies should anticipate partial refunds and transfer reversals, and customer support should be trained to explain outcomes.[^11]

- Data handling and security. When integrating via IDP and Connect, follow InstaCart’s developer terms and policies, including data use limitations and support procedures. Retailers using Connect must protect consumer and transactional data and implement access controls for callbacks and POS data transmission.[^13][^1]

Table 9 outlines an actionable compliance checklist.

Table 9. Compliance Checklist

| Area | Action | Documentation Anchor |
|---|---|---|
| SNAP EBT eligibility | Validate retailer/store authorization; configure carts and checkout | Storefront payment methods; USDA FNS provider list and online stores |
| BNPL exclusions | Enforce mutual exclusivity (e.g., SNAP EBT vs Klarna) | Storefront payment methods |
| Regulated categories | Maintain merchant of record; document routing and disclosures | Stripe case study on Connect |
| Chargebacks | Define operational policy; allocate responsibilities | Stripe Connect refund mechanics |
| Developer terms | Align with IDP policies; secure data handling | Developer Platform Terms and Conditions |
| POS reconciliation | Meet 10‑minute API target or batch via SFTP; monitor mismatch resolution | Transactions API documentation |

## Appendix: Technical Artifacts and Resources

For implementation planning, the following index lists key resources and their practical use. Instead of URLs, each entry references the corresponding source in the References list.

Table 10. Resource Index

| Topic | Primary Reference(s) | Usage Notes |
|---|---|---|
| Instacart Connect overview | [^1] | Identify which APIs match your use case; plan onboarding and scopes |
| Developer Platform overview | [^2] | Build shopping journeys and hand off to Instacart checkout |
| IDP API reference overview | [^5] | Consult endpoint and data model details for Shopping and Retailer APIs |
| Storefront payment methods | [^3] | Configure wallets, BNPL, SNAP EBT; manage exclusions and constraints |
| Checkout configuration | [^4] | Align UI prompts, loyalty toggles, and delivery/pickup slots |
| Transactions API | [^6][^7][^8] | Send POS transaction data; use SFTP when API is not feasible |
| Stripe Connect model | [^11][^10][^9] | Implement marketplace payments, fees, and refunds |
| Impact attribution | [^12] | Apply URL parameters for partner tracking and commissions |
| Developer terms | [^13] | Ensure compliance with data use and support procedures |
| Order management via Connect | [^14] | Build post‑checkout flows and customer status pages |
| Web3/stablecoin context | [^19] | Monitor for future capability; do not assume production availability |
| Digital payments trends | [^18] | Align roadmap with 2025 trends (wallets, A2A, BNPL, real‑time) |
| Grocery digital transformation | [^17] | Prioritize mobile‑first flows and accurate real‑time inventory |

## Information Gaps

Several topics lack public, official documentation and should be treated as open questions for product and legal teams:

- No public documentation confirms the ability for external PSPs to integrate directly into InstaCart’s checkout flows; processors and orchestration appear to be InstaCart‑managed (Stripe for cards; Braintree for PayPal/Venmo).[^3]
- There is no official InstaCart documentation confirming crypto or stablecoin payments in production. Third‑party media references exist but are not corroborated by InstaCart docs.[^19]
- Detailed developer controls over the Instacart Checkout API are referenced in terms but not documented at the endpoint level in public materials (beyond high‑level attribution and affiliate programs).[^13][^2][^5]
- Exact webhook/callback authentication configuration examples for Connect are referenced but not fully documented at the code‑sample level in public sources.[^1]
- Current availability of advanced fraud tools (e.g., network‑level tokens, 3‑D Secure routing per processor) is not detailed in the captured public documentation.

These gaps do not hinder core integration plans but should inform risk assessments and exploratory conversations with InstaCart.

## References

[^1]: Instacart Connect APIs. https://docs.instacart.com/connect/
[^2]: Instacart Developer Platform API: Introduction. https://docs.instacart.com/developer_platform_api/
[^3]: Storefront Payment Methods. https://docs.instacart.com/storefront/learn_about_your_storefront/payments/payment_methods/
[^4]: Storefront Checkout. https://docs.instacart.com/storefront/learn_about_your_storefront/cart_and_checkout/checkout/
[^5]: Developer Platform API Reference Overview. https://docs.instacart.com/developer_platform_api/api/overview/
[^6]: Instacart Connect Transactions. https://docs.instacart.com/connect/transactions/
[^7]: Send POS Transaction Information. https://docs.instacart.com/connect/api/transaction/send_pos_transaction/
[^8]: Transactions Guide: Reconciliation. https://www.instacart.com/connect/transactions_guide/concepts/reconciliation
[^9]: How Instacart powers online grocery delivery with Stripe. https://stripe.com/customers/instacart
[^10]: Using Stripe Connect to directly pay retailers. https://tech.instacart.com/using-stripe-connect-to-directly-pay-retailers-e331f645868f
[^11]: Stripe Connect: Platform and Marketplace Payments. https://stripe.com/connect
[^12]: Conversion Tracking and Affiliate Payments. https://docs.instacart.com/developer_platform_api/guide/concepts/launch_activities/conversions_and_payments/
[^13]: Developer Platform Terms and Conditions. https://docs.instacart.com/developer_platform_api/guide/terms_and_policies/developer_terms/
[^14]: Instacart Connect Post‑checkout API. https://docs.instacart.com/connect/post-checkout/
[^15]: SNAP Online Retailers: USDA FNS. https://www.fns.usda.gov/snap/online
[^16]: SNAP eCommerce Platform Providers List. https://www.fns.usda.gov/snap/retailer/ecommerce-platform-providers
[^17]: Digital Transformation of Online Grocery Shopping and Stores in 2025. https://www.yelowxpress.com/blog/digital-transformation-of-online-grocery-shopping-and-stores/
[^18]: 10 Key Payment Trends Shaping 2025 (Worldline). https://worldline.com/en-us/home/main-navigation/resources/blogs/10-key-payment-trends-shaping-the-market-in-2025-and-why-they-matter-for-software-providers
[^19]: Top Crypto Payment Integrations in H1 2025 (CoinsPaid Media). https://coinspaidmedia.com/business/top-7-key-crypto-payment-integrations-know-h1-2025/