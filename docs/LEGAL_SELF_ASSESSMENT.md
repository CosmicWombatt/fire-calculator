# Legal self-assessment

**This is not legal advice.** It is a self-assessment written by Claude (an AI model) for the person who runs Ocker Calcs and for future maintainers. No lawyer has reviewed it. It records what the law and ASIC's published guidance say, how they seem to apply to this site, and the cautious design choices taken where the answer is unclear (roadmap decision D9).

- **Date:** 30 November 2026. Every source below was checked on this date.
- **Site:** Ocker Calcs, https://ockercalcs.pages.dev (Cloudflare Pages, no custom domain). Contact: ockercalcs@gmail.com.
- **Cited from:** MODEL.md §2.7. The design requirements below go into UI_DESIGN.md, MODEL.md §26 and DEBT_RECYCLING.md in M7a and are built in M7b.
- **Amended 1 December 2026 (M8, roadmap D32 and D33)** by decisions of the person who runs the site. Debt Recycling's **Highest estimate** card has its accent styling back (requirement 8, section 4, risk 3). The default plan-through age is 92 (section 5, Decision A). The default returns come from 30 years of share index history, 8.0% in both calculators, with the publisher named only in the rule file (requirements 5 and 9, section 5). The Privacy page no longer describes hosting or the feedback inbox (requirement 17, section 10). Debt Recycling's **About these estimates** sits after the chart (requirement 1). No source was rechecked for these amendments; the date above still applies to the sources.

## Conclusion

Ocker Calcs can reasonably be released, free and unlicensed, if it meets the design requirements below. The position is defensible, but it carries some risk. The site's calculators could be treated as giving financial product advice: ASIC says superannuation forecasts "may involve personal advice" (RG 276.10). The Corporations Act counts an activity run "otherwise than for profit" as a business (s18), so being free isn't a defence. Debt Recycling relates to investments and a mortgage, not to super, so ASIC's Generic Calculators Instrument 2026/41 applies to it. It can meet every condition of that relief with wording changes, one of which is rewording **Highest projected**. (Amended 1 December 2026: the accent restored on the **Highest estimate** card weakens this; see risk 3.) The FIRE Planner relates to super, so 2026/41 excludes it. The relevant relief is the Superannuation Calculators Instrument 2022/603, which is repealed on 1 July 2027 unless ASIC extends it to 2032 as consultation CS 74 proposes. FIRE can meet that instrument's disclosure, printing and no-promotion conditions. It doesn't use ASIC's standard present-value rate (3.7% before retirement), and not every assumption can be edited. Its default drawdown period becomes ASIC's, to age 92, in M8c (amended 1 December 2026). So FIRE doesn't claim the relief, and the person who runs the site accepts that remaining risk. The risks under credit law (the NCCP Act), the Tax Agent Services Act and the Privacy Act are low if the requirements are kept. Overall confidence: **medium**.

## Facts this assessment relies on

If any of these changes, the assessment needs to be redone.

1. One individual runs the site. There is no company, Australian financial services (AFS) licence or credit licence, and the person isn't an authorised representative of a licensee.
2. It is free. It has no ads, accounts, affiliate links, sponsorship, referral fees or product links. No financial product, fund, lender or platform is named in the interface.
3. Every calculation runs in the visitor's browser. Inputs and results never leave the device (MODEL §25). Nobody running the site ever sees a visitor's figures.
4. GoatCounter counts feature use only, never an input or result (MODEL §25.1).
5. Donations go through a plain link to a Ko-fi page that takes one-off donations only. Donors get nothing in return (D25 as amended).
6. **FIRE Planner:** projects tax, Medicare, super, Division 293, the Age Pension, spending and investments, and estimates when a household could become financially independent and retire.
7. **Debt Recycling:** compares three strategies (**Prioritise offset**, **Invest directly** and **Debt recycle**) on projected after-tax wealth, and marks the highest of the three (UI_DESIGN §3A, DEBT_RECYCLING §18).

## Sources checked

| Source | Version checked | URL |
| --- | --- | --- |
| Corporations Act 2001 | Compilation 149, 19 September 2026 (C2026C00432) | https://www.legislation.gov.au/C2004A00818/latest/text |
| ASIC Corporations (Generic Calculators) Instrument 2026/41 | As made, in force from 18 March 2026 (F2026L00271) | https://www.legislation.gov.au/F2026L00271/asmade/text |
| ASIC Corporations (Superannuation Calculators and Retirement Estimates) Instrument 2022/603 | Compilation of 11 September 2024 (F2022L00895) | https://www.legislation.gov.au/F2022L00895/latest/text |
| ASIC CS 74 Proposed extension of relief for providers of superannuation forecasts | Released 19 November 2026, closes 23 December 2026 | https://www.asic.gov.au/regulatory-resources/find-a-document/consultations/cs-74-proposed-extension-of-relief-for-providers-of-superannuation-forecasts |
| RG 276 Superannuation forecasts | Issued 13 September 2024; the PDF is stamped 2 April 2026 (instrument references updated) | https://download.asic.gov.au/media/tlbldlxj/rg276-published-13-september-2024-20260402.pdf |
| RG 36 Licensing: Financial product advice and dealing | June 2016 | https://download.asic.gov.au/media/wdnk4aja/rg36-published-8-june-2016-20220328.pdf |
| RG 244 Giving information, general advice and scaled advice | December 2012 | https://download.asic.gov.au/media/tkqi11il/rg244-published-13-december-2012-20211208.pdf |
| RG 175 AFS licensing: Financial product advisers—Conduct and disclosure | November 2024 | https://www.asic.gov.au/regulatory-resources/find-a-document/regulatory-guides/rg-175-afs-licensing-financial-product-advisers-conduct-and-disclosure |
| National Consumer Credit Protection Act 2009 | Compilation 52, 1 July 2026 (C2026C00340) | https://www.legislation.gov.au/C2009A00134/latest/text |
| Tax Agent Services Act 2009 | Compilation 27, 1 October 2026 (C2026C00441) | https://www.legislation.gov.au/C2009A00013/latest/text |
| TPB(GS) 45/2023 What is a fee or other reward? | Last modified 30 April 2026 | https://www.tpb.gov.au/sites/default/files/2026-04/TPB(GS)%2045_%202023_What%20is%20a%20fee%20or%20other%20reward.pdf |
| TPB guidance on what a tax agent service is (TPB(I) 39/2023, which the TPB now cites as TPB(GS) 44/2023) | Issued 31 January 2023 | https://www.tpb.gov.au/sites/default/files/2024-10/TPB(I)%2039_2023%20What%20is%20a%20tax%20agent%20service.pdf |
| Competition and Consumer Act 2010, Schedule 2 (Australian Consumer Law) | Compilation of 27 October 2026 | https://www.legislation.gov.au/C2004A00109/latest/text |
| ASIC Act 2001 | Compilation of 19 September 2026 | https://www.legislation.gov.au/C2004A00819/latest/text |
| Privacy Act 1988 | Compilation of 4 June 2026 (C2026C00227) | https://www.legislation.gov.au/C2004A03712/latest/text |
| Ko-fi Terms | Effective 13 July 2026 | https://more.ko-fi.com/terms |
| Ko-fi Privacy Policy | Effective 25 August 2026 | https://more.ko-fi.com/privacy |
| Ko-fi fees | Not confirmed: Ko-fi's fee pages refuse automated reading (see question 12) | https://help.ko-fi.com/hc/en-us/articles/360002506494-Does-Ko-fi-take-a-fee |

## 1. Does the site give financial product advice?

**The rule.** Corporations Act s766A(1)(a): giving financial product advice is a financial service. Under s766B(1), financial product advice is "a recommendation or a statement of opinion, or a report of either of those things", that is intended to influence a decision about "a particular financial product or class of financial products", or that could reasonably be regarded as intended to. It is **personal advice** if the provider has considered one or more of the person's objectives, financial situation and needs, "or a reasonable person might expect the provider to have considered" them, "including by electronic means" (s766B(3)). Otherwise it is **general advice** (s766B(4)).

ASIC's guidance says:

- Financial product advice "will generally involve a qualitative judgement about, or an evaluation, assessment or comparison of" the features of financial products (RG 36.20, RG 244.26).
- Factual information is "objectively ascertainable information whose truth or accuracy cannot be reasonably questioned" and is not advice (RG 36.23, RG 244.24). It can become advice if it is presented to suggest that one option "compares more favourably than the other" (RG 36.24).
- Decisions about super contributions and investment options are decisions about financial products (RG 36.28, RG 36.29(b)). Decisions only about credit facilities are not, because credit is excluded from "financial product" (s765A(1)(h)(i); RG 36.30).
- "Superannuation forecasts ... may involve personal advice" (RG 276.10). Without relief, providers of super calculators who aren't trustees would need a licence covering personal advice (RG 276.11–RG 276.12).
- A forecast that needs assumptions about future contributions or earnings isn't factual information (RG 276.54–RG 276.55).
- RG 244 Example C4 describes an interactive web tool that asks detailed personal questions and leads the user to a recommendation. ASIC treats it as personal advice, and a general advice warning "does not alter this".

**How it applies.**

- **FIRE Planner.** Its results depend on assumptions about returns and inflation, so they aren't factual information. They bear on decisions about super (salary sacrifice, extra contributions) and investments, which are classes of financial product. The result is a numerical estimate and a date, not a recommendation. Even so, ASIC's view in RG 276.10 means it may be treated as advice, and possibly personal advice, because it works from the user's own figures.
- **Debt Recycling.** It compares keeping cash in an offset (credit, not a financial product) with investing (shares or funds, a class of financial product), with and without recycled borrowing. Marking one strategy **Highest projected** is a comparison that suggests one option "compares more favourably", which is the situation RG 36.24 describes.
- **Personal versus general.** Nobody running the site ever sees a visitor's figures (fact 3), so under s766B(3)(a) the provider doesn't "consider" them. The open question is s766B(3)(b): whether a reasonable person might expect the tool to have considered their circumstances. A tool that asks for income, balances and a mortgage creates some of that expectation.

**Confidence.** Medium. The FIRE output could be treated as advice. The Debt Recycling marker could be treated as a comparison amounting to advice.

**Cautious choice.** Assume both calculators may give financial product advice, possibly personal advice. Design them to fit the ASIC relief for calculators (questions 4 and 5). Keep every output a number and a description of that number, with no recommendation. State clearly that the result uses only the figures entered and doesn't consider the user's wider objectives, financial situation or needs.

## 2. Is the site carrying on a financial services business?

**The rule.** "A person who carries on a financial services business in this jurisdiction must hold an Australian financial services licence covering the provision of the financial services" (s911A(1)). Breaching this is an offence (s1311(1)). The Act doesn't define "financial services business" beyond the ordinary meaning of carrying on a business. Section 18 provides that carrying on a business includes carrying on a business "otherwise than for profit". Under s911D(1), a financial services business is carried on in Australia if, in the course of the business, the person engages in conduct "intended to induce people in this jurisdiction to use the financial services", or that is likely to have that effect. RG 36.22 says the way a provider is paid matters: advice is more readily inferred when the provider "stands to benefit depending on the decisions made by a client".

**How it applies.** A public website that is kept running, refreshed after every rule change, promoted to Australians and maintained over time has the system, repetition and continuity of a business. Section 18 stops "it's free" from being an answer. Donations add a commercial element but aren't needed to reach that view. They don't depend on any decision a visitor makes, so RG 36.22's concern about remuneration doesn't arise. The site targets Australians (Australian tax, super and Age Pension), so s911D is met if a business is carried on.

**Confidence.** Medium. A court could see a single hobby site as not a business, but the cautious reading is that it is one.

**Cautious choice.** Treat the site as carrying on a business. The question then becomes whether an exemption or ASIC relief applies (questions 3 to 5). Keep donations unconnected to any result, product or decision (requirements 18 and 19).

## 3. Exemptions in the Act itself

**The rule.** Section 911A(2) lists exemptions. The relevant ones are for general advice given in a newspaper or periodical (s911A(2)(ea)), through an "information service" (s911A(2)(eb), which includes "an online database service or a similar service", s911A(6)), or in recordings (s911A(2)(ec)). Each requires that "the sole or principal purpose" is not the provision of financial product advice, and each covers general advice only. Section 911A(2) also allows ASIC to grant exemptions; the calculator instruments are made under s926A(2)(a) and s951B(1)(a).

**How it applies.** The principal purpose of a calculator site is arguably to produce the output that may be advice, and these exemptions don't cover personal advice. Neither point supports relying on them.

**Confidence.** High that these exemptions shouldn't be relied on.

**Cautious choice.** Don't rely on s911A(2)(ea)–(ec). Rely on the calculator instruments where their conditions are met.

## 4. Debt Recycling and the Generic Calculators Instrument 2026/41

**The rule.** ASIC Corporations (Generic Calculators) Instrument 2026/41 commenced on 18 March 2026 and "is repealed at the start of 1 April 2031" (s9). It replaces Instrument 2016/207. Section 7(1) exempts "a person who provides financial product advice through, or through making available, a financial calculator" from the licence requirement in s911A(1).

- A **financial calculator** is a facility used to make a numerical calculation "relating to a financial product, other than a superannuation calculator". The definition's note says it "will not be a financial calculator to the extent that its output goes beyond the numerical result of a calculation and a description of what that result is", for example "a recommendation about a particular financial product" (s6).
- A **superannuation calculator** is one that "relates to a superannuation product or an RSA product", even if it also relates to something else such as the Age Pension (s6).
- The exemption is lost if a non-immaterial breach of a condition isn't notified to ASIC within 30 days (s7(2)).
- Under s8(2), each statement must contain "as much detail as a retail client ... would reasonably expect".

The conditions in s8(1) require the provider to take reasonable steps to ensure each of the following. The table assesses the current build against each.

| Condition (s8(1)) | Current build | Status |
| --- | --- | --- |
| (a) does not advertise or promote a specific financial product | No product, lender or platform is named | Met |
| (b) the user can change every assumption other than a statutory assumption | Return, income share, franking, inflation, interest rate and repayment are editable. Fixed: CGT assumes eventual sale after employment income stops; the split sizes; no lender fees | Mostly met. The fixed items are disclosed (requirement 7) |
| (c) default assumptions are reasonable | Inflation 2.5% (ASIC's own default); return 5.5% after fees | Met, subject to (d) |
| (d) displays an explanation of why the default assumptions are reasonable | No such explanation is shown | **Not met** (requirement 5) |
| (e)(i) a clear and prominent statement of purpose and limitations | Limitations are inside the collapsed **Details** (`DebtRecyclingPage.tsx:233`, `:266`) | **Not met** (requirements 1 and 3) |
| (e)(ii) a clear and prominent explanation of the impact of any significant limitation | Partly in **Details** | Partly met (requirement 3) |
| (e)(iii) a clear and prominent statement of the assumptions | Inside **Details** | Partly met (requirement 4) |
| (e)(iv) for amounts 2 or more years ahead, the present value (default inflation 2.5%) | Headline amounts are in today's dollars at the user's Inflation, default 2.5% (**Projected after-tax wealth in today's dollars.**) | Met (requirement 6 adds one defining sentence) |
| (e)(v) a clear and prominent statement that the calculator "is not intended to be relied on for the purposes of making a decision in relation to a financial product" and that users "should consider obtaining advice from a financial services licensee before making any financial decisions" | No such statement anywhere in Debt Recycling | **Not met** (requirement 1) |
| (f) the user can readily print or store the estimate | Print, CSV and JSON exports (UI_DESIGN §14A Printing, §16) | Met |
| (g) a copy of the calculator is kept for 7 years from when it is first made available | Git history exists, but releases aren't tagged | Partly met (requirement 15) |

**How it applies.** Debt Recycling relates to investments (financial products) and a home loan (credit), not to super, so it is a financial calculator under 2026/41. Its strategy marker has to stay within "the numerical result of a calculation and a description of what that result is". "The highest of these three estimates" describes a result. A badge styled to look like a winner, with no caveat, reads as a recommendation of a strategy. The strategies aren't "a particular financial product", but the cautious reading is to keep the marker purely descriptive.

**Confidence.** High that 2026/41 is the right instrument. Medium-high that the conditions can be met after requirements 1 to 8 and 15.

**Cautious choice.**

- Meet every condition in s8(1).
- Reword the badge to **Highest estimate** and remove its accent styling. Amended 1 December 2026: the badge stays **Highest estimate**, but the person who runs the site restored the accent (roadmap D32 (1)). That is a less cautious choice than recommended here; the caveat sentence and fixed card order are kept.
- Add a one-line caveat after the cards saying the result depends on the assumptions and isn't a recommendation (requirement 8).
- Tag releases so a copy of each version is kept.

## 5. The FIRE Planner and the Superannuation Calculators Instrument 2022/603

**The rule.** ASIC Corporations (Superannuation Calculators and Retirement Estimates) Instrument 2022/603 "is repealed on 1 July 2027" (s8). Section 5(1) exempts "a person who provides financial product advice through ... a superannuation calculator" from s911A(1), so it covers any provider, not only super trustees (RG 276.12).

- A superannuation calculator works out a calculation "relating to a superannuation product" and uses only information the user enters. It may also relate to the Age Pension. Output that "goes beyond the numerical result ... and a description" isn't covered (s4, notes 1 and 2).
- **CS 74** (released 19 November 2026; submissions close 5 pm AEDT on 23 December 2026) proposes extending the relief for five years to 1 July 2032, with "minor amendments to improve clarity" and the current default assumptions kept. ASIC also intends to rewrite RG 276. No draft instrument number has been given.

The conditions in s7(1) require reasonable steps to ensure each of the following. The table assesses the current build against each.

| Condition (s7(1)) | Current build | Status |
| --- | --- | --- |
| (a)(i) if a retirement age is used, use the assumed retirement age: the greater of the entered age and preservation age, or 67 if none is entered | FIRE solves for the retirement date. Super is accessed at the later of that date and the condition of release | Arguably met. FIRE doesn't take a retirement age as an input |
| (a)(ii) a drawdown period ending at 92 ("assumed drawdown period") or one the user enters | **Plan through age** defaults to 95 (`exampleInputs.ts:14`) and is editable. Amended 1 December 2026: the default becomes 92 (roadmap D32 (5)) | **Not met** for the default at this assessment's date; met from M8c |
| (b) does not advertise or promote a specific financial product | DHHF is used only as internal metadata for the example returns (`returnDefaults.ts:5–10`) and is never shown. Amended 1 December 2026: the defaults come from share index history; the UI names the index types and period, and the publisher appears only in the rule file (roadmap D33 (6)) | Met (RG 276.89–RG 276.90 allow defaults set with regard to a product) |
| (d)(i) the user can change "any and all of the assumptions" other than statutory assumptions and how the balance is drawn down | Fixed: the national wage-growth proxy used to index wage-linked caps (shown under **Government values used**, `governmentValuesView.ts:334`), the Sequence risk stress paths, and the condition-of-release assumption | **Not met** in full |
| (e) default assumptions are reasonable | Yes, but the reasons aren't shown | Met, subject to (g) |
| (f)(i)–(iii) clear and prominent statements of purpose, limitations, the impact of significant limitations, and the assumptions | Inside the collapsed **Important assumptions** (`App.tsx:382–393`) | Partly met (requirements 1, 3 and 4) |
| (f)(iv) a clear and prominent present value, identified as such. Before the assumed retirement age, present value is discounted at r = 3.7% (wage growth) unless the person enters another rate; after it, at 2.5% CPI | Today's dollars use the user's **Inflation** assumption (default 2.5%) throughout | **Not met** for the default rate before retirement. Today's dollars are explained (Important assumptions line 5) |
| (f)(v) the not-for-reliance statement and "consider obtaining advice from a financial services licensee" | `App.tsx:391` says the calculator "does not recommend any financial product" and suggests "an appropriately licensed professional", but it is collapsed and lacks the not-for-reliance element | **Not met** (requirement 1) |
| (g) an explanation of why the default assumptions are reasonable | Not shown | **Not met** (requirement 5) |
| (h) does not prevent printing or storing | Print, CSV and JSON exports | Met |
| (i) keep "a functioning copy" for 7 years from when the calculator is **last** made available | Git history, but no release tags | Partly met (requirement 15) |

RG 276 adds good practice:

- layer the disclosures and avoid confusing framing (RG 276.95–RG 276.96);
- test how users understand the forecast (RG 276.97; M7 item 9);
- refer users to ASIC's Moneysmart (RG 276.98);
- keep assumptions up to date and review them at least once a year. While they're out of date, show the date they're effective and "a clear and prominent warning message" (RG 276.218–RG 276.222; M7 item 4);
- ASIC's own defaults can be explained simply by saying that they are ASIC's defaults (RG 276.212).

**How it applies.** FIRE relates to super, so 2026/41 doesn't cover it (its s6 excludes superannuation calculators). Its only relief is 2022/603. FIRE can meet the disclosure, no-promotion, printing and record-keeping conditions with the requirements below. Three gaps were deliberate parts of the model; the second was closed on 1 December 2026:

1. FIRE expresses every amount in CPI-adjusted today's dollars. ASIC's present-value definition uses wage growth (3.7%) before retirement. Showing both figures would confuse users (RG 276.96), and switching would change the whole model.
2. The default plan-through age was 95, not 92. Closed: the default becomes 92 in M8c (roadmap D32 (5)).
3. The national wage-growth proxy, the stress paths and the condition-of-release assumption aren't editable. They are shown with their values.

Because these conditions aren't met "other than in an immaterial respect", FIRE can't safely claim the 2022/603 exemption. The instrument also ends on 1 July 2027 unless the CS 74 extension is made.

**Confidence.** High on the instrument's scope and conditions. Medium on how much the gaps matter in practice: they bear on presentation conventions, not on product promotion, and ASIC's stated concern is promotion and overreliance (RG 276.86–RG 276.87).

**Cautious choice.**

- FIRE does not claim reliance on 2022/603. MODEL §2.7 already says this.
- FIRE meets every disclosure and presentation condition it can: requirements 1 to 6, 13, 14 and 15.
- The remaining risk is recorded and accepted (Remaining risks, item 2).
- If the person running the site later wants to rely on the relief, the three changes listed under Decision A are needed.

## 6. The general advice warning (s949A and RG 175)

**The rule.** Section 949A requires a general advice warning only when the general advice is given "by a financial services licensee" or by an authorised representative of one (s949A(1)(a)). The warning says that the advice was prepared without taking account of the client's objectives, financial situation or needs, and that the client should consider whether it is appropriate (s949A(2)). It must be given at the same time and by the same means as the advice (s949A(3)). RG 175 gives the detail. RG 36.31 suggests that a provider who isn't giving advice should still use a disclaimer, and notes that a disclaimer "will not, of itself, determine whether a communication constitutes financial product advice".

**How it applies.** The site isn't a licensee, so s949A doesn't bind it. Copying the standard warning word for word would also be inaccurate: the calculator does use the user's financial situation, namely the figures they enter. A warning that says it doesn't consider their situation could mislead.

**Confidence.** High.

**Cautious choice.** Don't use the licensee wording. Say what is true instead: the results use only the figures entered and don't consider the user's wider objectives, financial situation or needs. Put this in the same statement that meets 2026/41 s8(1)(e)(v) and 2022/603 s7(1)(f)(v) (requirement 1).

## 7. Credit assistance (National Consumer Credit Protection Act)

**The rule.** NCCP Act s29(1) prohibits engaging in a credit activity without a credit licence. Credit assistance is a credit activity (s6). Under s8, a person provides credit assistance if, "in the course of, as part of, or incidentally to, a business", they suggest that a consumer "apply for a particular credit contract with a particular credit provider", apply for an increase to the credit limit of one, or "remain in a particular credit contract with a particular credit provider", or help them apply. Section 12(1) applies the Corporations Act's "carrying on business" rules, including s18 (not for profit).

**How it applies.** Both calculators model the user's own existing home loan, offset and loan splits without naming any lender or loan product. **Loan splits required** is described as "a modelled loan-structure count only" (`DebtRecyclingPage.tsx:238`). Nothing suggests applying for, increasing or staying in a particular contract with a particular credit provider.

**Confidence.** High.

**Cautious choice.** Never name a lender or loan product. Never link to one. Never suggest applying for, increasing or keeping a loan or split with any provider (requirement 11).

## 8. Tax Agent Services Act 2009

**The rule.** Under s90-5(1), a tax agent service is a service relating to "ascertaining liabilities, obligations or entitlements" under a taxation law, or "advising an entity about" them. It must also be provided "in circumstances where the entity can reasonably be expected to rely on the service" to satisfy those obligations or claim those entitlements. Providing one while unregistered is a civil penalty only if "you charge or receive a fee or other reward for providing the tax agent service" (s50-5(1)(c)). Advertising that you will provide a tax agent service while unregistered is a separate contravention with no fee element (s50-10(1)).

The TPB's guidance:

- whether something is a fee or other reward "is a question of fact", and a service given "on a pro bono basis" is neither (TPB(GS) 45/2023, paragraph 4 and Appendix A item 15);
- reliance depends on factors including whether the provider intends the client to rely on it, whether the provider encouraged the client to get further advice, and whether the matter is a "provisional opinion in speculative circumstances";
- general taxation advice that "does not involve the application or interpretation of a taxation law to the client's personal circumstances (for example ... published on a website)" isn't a tax agent service. Advising on the tax implications of salary sacrifice is.

**How it applies.** The calculators apply tax law to the user's own figures, but inside a long-range projection. They state that they are not a tax-return estimate (Important assumptions line 9) and don't determine whether loan interest is deductible (`DebtRecyclingPage.tsx:266`). They say to get further advice, and the user can't use them to lodge or claim anything. Reliance "to satisfy liabilities or obligations" is therefore unlikely. Donations are voluntary gifts with nothing in return, given to Ko-fi as "Tips ... freely given with no expectation of anything in return" (Ko-fi Terms). They aren't charged "for providing" any service.

**Confidence.** Medium-high.

**Cautious choice.**

- Describe tax figures as estimates inside a projection.
- Keep the "not a tax-return estimate" and deductibility lines.
- Point to a registered tax agent for tax decisions.
- Never describe the site as offering tax help, which s50-10 forbids regardless of fees.
- Never answer a personal tax question by email.
- Keep donation wording clear that a donation buys nothing (requirements 12, 18 and 20).

## 9. Misleading conduct and consumer guarantees (for the Terms of use page)

**The rule.**

- Corporations Act s1041H(1): a person must not engage in conduct "in relation to a financial product or a financial service" that is misleading or deceptive. This has no "trade or commerce" limit. Liability is civil, under s1041I.
- ASIC Act s12DA(1) prohibits misleading conduct in relation to financial services "in trade or commerce".
- Australian Consumer Law (Competition and Consumer Act 2010, Schedule 2):
  - s18 prohibits misleading conduct "in trade or commerce", which "includes any business or professional activity (whether or not carried on for profit)" (s2);
  - s60 guarantees that services supplied in trade or commerce to a consumer "will be rendered with due care and skill";
  - s64 voids contract terms that exclude the guarantees;
  - s64A allows limits only for services not "ordinarily acquired for personal, domestic or household use";
  - s29(1)(m) prohibits false or misleading representations about the existence or exclusion of a guarantee.
- The ACL consumer guarantees don't apply to financial services (CCA s131A). The ASIC Act implies similar warranties "in every contract for the supply of financial services ... in the course of a business" (s12ED).

**How it applies.** Calculation errors and overconfident wording are the main risks of misleading conduct. The site's accuracy work (M2, M5) and its estimate-only wording reduce them. Whether consumer guarantees apply to a free service with no contract is uncertain. The services are for household use, so s64A doesn't help. Terms that say "no warranties of any kind" could themselves breach s29(1)(m).

**Confidence.** Medium. The application to a free site is uncertain; the drafting rule is clear.

**Cautious choice.** The Terms say the service is provided as is, free, as estimates only and not advice. They limit liability only "to the extent permitted by law". They don't claim to exclude rights under the Australian Consumer Law or the ASIC Act (requirement 16). Corrections that change results are recorded on the Changes page (M7 item 6).

## 10. Privacy Act 1988

**The rule.** The Australian Privacy Principles bind "organisations", which excludes small business operators with an annual turnover of $3,000,000 or less (s6C, s6D(1) and (3)). A small business loses the exemption if it, among other things, "discloses personal information about another individual to anyone else for a benefit" (s6D(4)(c)). An individual's acts "other than in the course of a business" are also exempt (s7B(1)). The statutory tort for serious invasions of privacy (Schedule 2) applies to everyone.

**How it applies.** The site collects no personal information. GoatCounter receives the browser's IP address and user agent, which the site never sees and GoatCounter doesn't store (MODEL §25.1). Ko-fi collects donor details and shares the donor's name, email and transaction information with the person who runs the site (Ko-fi Privacy Policy). The feedback address, ockercalcs@gmail.com, receives whatever people write. That address is a Google account, so Google's terms apply to those emails. The person running the site is either not in business or a small business operator far below $3,000,000, and doesn't sell or disclose personal information.

**Confidence.** High that the APPs don't apply.

**Cautious choice.** Follow APP-style openness anyway. The Privacy page says what is stored on the device, what usage counts send, and what Ko-fi collects and shares with the site owner (requirement 17). Amended 1 December 2026 (roadmap D32 (3)): the person who runs the site chose a shorter page that doesn't describe the feedback inbox or how donor and feedback details are used. That is less cautious than recommended here, but the APPs still don't apply to the site.

## 11. Donations and the advice question

**The rule.** RG 36.22 says the way a provider is paid matters: advice is more readily inferred when the provider is "remunerated by the client or stands to benefit depending on the decisions made by a client". 2026/41 s8(1)(a) and 2022/603 s7(1)(b) forbid promoting a specific product. Australian Consumer Law s18 applies to what the donation panel says.

**How it applies.** Donations don't depend on any result, product or decision. They are optional and come after the results (M7 item 12), and they buy nothing. They don't make the output advice. The ask must be truthful: for example, "$5 covers a month of hosting" must match the real cost the person running the site gives (D28 (8)), and the donations aren't tax deductible because Ocker Calcs isn't a deductible gift recipient.

**Confidence.** High, if requirement 18 is kept.

**Cautious choice.** The donation wording follows requirement 18.

## 12. Ko-fi

**Confirmed from Ko-fi's own pages:**

- **Contracting party:** Ko-fi Labs Limited, a company registered in England and Wales (11087704), which acts as "a hosting and service provider only". Payments go from supporters to the creator through PayPal or Stripe (Terms, effective 13 July 2026).
- **Donations:** Tips are "freely given with no expectation of anything in return" (Terms).
- **Permitted use:** no specific restriction on financial information sites. The prohibited uses are illegal, adult, hateful or misleading content, paid raffles, tax avoidance, and anything breaking PayPal or Stripe rules (Terms).
- **Refunds and disputes:** Ko-fi "is not responsible for pricing, payment, delivery, refunds, chargebacks or disputes". Supporters contact the creator (Terms).
- **Data:** for a tip, Ko-fi collects the donor's name or username, email, PayPal or Stripe identifiers, the IP address linked to the transaction, device data and cookies, including advertising cookies. It may share the donor's name, email and transaction information with the creator. Purchase records are kept for 7 years, and data may be transferred outside the UK and EEA (Privacy Policy, effective 25 August 2026).
- **Creator obligations:** the creator must be 18 or older, is "solely responsible" for tax on donations, and is the data controller for supporter data they receive (Terms).

**Not confirmed: fees.** Ko-fi's fee pages (help.ko-fi.com and ko-fi.com/pricing) refuse automated reading, so the figures below come from Ko-fi's help-centre pages as shown in search results, not from reading them:

- 0% platform fee on one-off tips for a creator who is **not** a "Contributor" (formerly "Standard");
- Contributor status is the **default for new creators** and takes 5% of one-off tips;
- it can be turned off in Settings > Payment;
- memberships, shop and commission sales always carry 5%;
- PayPal or Stripe processing fees apply on top.

**Cautious choice.** At M7 T0, the person running the site confirms these figures on the pages above and in their Ko-fi dashboard. They also:

- turn Contributor status off, so one-off donations carry no Ko-fi fee as D25 assumes;
- turn off memberships, shop and commissions;
- write the Ko-fi page text within requirement 18;
- record the confirmed figures in UI_DESIGN.md with the date.

## Code wording review

Searched `src/` (excluding tests) for "Highest projected", "best", "should", "recommend", "safe", "optimal", "guarantee", "advice", "licensed" and "resident".

| Where | Text | Finding |
| --- | --- | --- |
| `src/features/debt-recycling/DebtRecyclingPage.tsx:227–229` | **Highest projected** badge on the winning card | Change to **Highest estimate**, with a caveat (requirement 8) |
| `src/App.css:688` | `.dr-outcome-card--best`: orange accent border and inset top bar | Winner styling. Make it neutral (requirement 8). The class name isn't user-facing, but rename it with the change |
| `src/App.tsx:382–393` | FIRE reliance note inside the collapsed **Important assumptions** | Not prominent, and missing the not-for-reliance and licensee elements (requirement 1) |
| `src/App.tsx:391` | "...does not recommend any financial product. For personal tax or financial-product decisions, consider advice from an appropriately licensed professional." | Replace with the requirement 1 wording |
| Debt Recycling page (whole file) | No reliance or not-advice statement | Missing (requirement 1) |
| `src/features/debt-recycling/DebtRecyclingPage.tsx:266` | **Assumptions and limitations** inside the collapsed **Details** | Fine as the detail layer. Needs a visible summary line (requirement 3) |
| `src/App.tsx:516` (About) | "Results are estimates and should not be relied on alone for financial-product or tax decisions." | "alone" implies partial reliance is intended. Replace with the requirement 1 wording |
| `src/App.tsx:496` | "no fixed safe-withdrawal-rate or 25× expenses shortcut" | Fine: names a method the calculator doesn't use |
| `src/features/calculator/returnDefaults.ts:5–13` | DHHF reference and the note "These are editable example assumptions and not recommendations." | Fine: the metadata isn't rendered. The note isn't shown; requirement 5 covers the explanation |
| `src/features/calculator/AssumptionsSection.tsx:30` | "how long the retirement plan should run" | Fine: refers to the user's choice |
| `src/features/calculator/PeopleSection.tsx:139`, `src/rules/super/2026-27.ts` | "super guarantee" | Fine: statutory name |
| `src/App.tsx:306`, `:693` | **Estimated retirement date**; "Estimate when your household could retire." | Fine |
| `src/features/debt-recycling/DebtRecyclingPage.tsx:258` | Loan-split table marks only **Selected**, never the highest | Fine. Keep it so |
| Strategy name **Prioritise offset** | Imperative-sounding label | Acceptable as the name of a strategy. No change needed |

No "you should", "recommended", "best", "optimal" or "guaranteed" appears in user-facing results copy. No ASIC approval is claimed. Nothing states who the calculators are for, or the date the rules are current to.

The tests that assert the old badge label are `tests/e2e/debtRecycling.spec.ts:428`, `:432` and `:541`. Line `:401` asserts that **Highest projected outcome** doesn't appear.

## Design requirements

"Spec" is where the requirement is written in M7a. "Status" is the code on branch `m7a/legal-wording` at commit `a0ddf42`.

| # | Requirement | Spec | Status |
| --- | --- | --- | --- |
| 1 | **Reliance statement, visible.** In both calculators, directly after the headline result and before secondary results (amended 1 December 2026: in Debt Recycling, directly after the chart and before **Details**, roadmap D33 (17). It stays visible, uncollapsed and before any detail, so the requirement is still met, though it sits further from the cards). Not collapsed, included in print, and shown with the example figures too. It says that results are estimates based only on the figures and assumptions entered; that they don't consider the user's wider objectives, financial situation or needs; that the calculator doesn't recommend any strategy or financial product and "isn't intended to be relied on when making a decision about a financial product"; that before making any financial decision the user can consider advice from a licensed financial adviser (an Australian financial services licensee), and for tax, a registered tax agent; that it is for Australian residents for tax purposes; and that the government rules are current to the refresh date. Suggested text: "These results are estimates based only on the figures and assumptions you enter. They don't consider your wider objectives, financial situation or needs, and they aren't a recommendation of any strategy or financial product. This calculator isn't intended to be relied on when making a decision about a financial product. Before making a financial decision, consider getting advice from a licensed financial adviser, and for tax, a registered tax agent. For Australian residents for tax purposes. Government rules current to {date}." About repeats it. | UI_DESIGN §14A (About these estimates, replacing the 26 November 2026 text), §3A Results, §3 About | **Not met.** FIRE: collapsed and incomplete (`App.tsx:391`). Debt Recycling: none |
| 2 | **Wording rules.** MODEL §26 allows the one "consider getting advice" sentence in requirement 1 as an exception to the no-instructions rule, because the ASIC instruments require it. It adds to the banned list "best", "optimal", "winner", "you can afford" and "on track", and bans any suggested action drawn from a result (such as "contribute $X more to retire earlier"). | MODEL §26 | Met in code. Spec change needed |
| 3 | **Purpose and significant limitations, visible.** One visible line in each calculator naming the biggest limits, linking to the full list. FIRE: deterministic returns, and what isn't modelled (MODEL §3). Debt Recycling: deterministic returns, no lender fees, doesn't decide deductibility. The full list stays in **Important assumptions** (FIRE) and **Assumptions and limitations** (Debt Recycling). | UI_DESIGN §14A, §3A | Partly met (collapsed only) |
| 4 | **Statement of assumptions.** Every assumption the calculation applies is listed with its value, including fixed ones. FIRE: wage-growth proxy, Sequence risk paths, condition of release. Debt Recycling: CGT eventual-sale context, split sizes, no fees. | UI_DESIGN §14A, §3A; DEBT_RECYCLING §21.3 | Partly met. FIRE lists most (`governmentValuesView.ts:334`, `resultAssumptions.ts:25`); Debt Recycling lists some (`DebtRecyclingPage.tsx:266`) |
| 5 | **Why the example figures are reasonable.** A collapsed **About the example figures** disclosure in each calculator, linked from the Example figures notice and the Returns section. It explains that Inflation 2.5% is the midpoint of the Reserve Bank's 2–3% target (also ASIC's default); that the return comes from 30 years of share index history for a stated mix, after a fee allowance and before tax, and that the income share and franking are estimates for the same mix (amended 1 December 2026, roadmap D32 (2)); that government values come from the official sources listed under **Government values used**, current to the refresh date; and that the household figures are illustrative and meant to be replaced with the user's own. No product is named (RG 276.89–RG 276.90). | UI_DESIGN §10, §12, §3A | **Not met** |
| 6 | **Present value.** Headline amounts stay in today's dollars, with one sentence defining today's dollars as future amounts converted back to today's value using the Inflation assumption. FIRE shows it within requirement 1's area or the capital summary (amended 1 December 2026: FIRE's Results say only **Amounts are in today's dollars.**, and the definition is in **Important assumptions** line 5, the user's call, roadmap D34. This is less cautious than the requirement as written, which wanted the definition beside the results. FIRE claims no relief under Instrument 2022/603 and 2026/41 excludes it, so no instrument condition depends on it). Debt Recycling's subtitle carries it. | UI_DESIGN §14, §3A | Partly met (Debt Recycling subtitle; FIRE Important assumptions line 5) |
| 7 | **Editable assumptions.** Every non-statutory assumption is editable, or else listed as fixed under requirement 4. No new fixed assumption is added without listing it. | UI_DESIGN §14A; MODEL §2.7 | Partly met (the fixed items are listed but not editable; accepted gap) |
| 8 | **Highest projected becomes Highest estimate.** The marked card has an accent border and top bar (amended 1 December 2026, roadmap D32 (1), reversing the earlier neutral styling), with the badge's words as the non-colour cue and ties shown as now. One sentence directly after the three cards: "Which strategy has the highest estimate depends on the assumptions entered, especially the investment return and interest rate. It isn't a recommendation of a strategy or financial product." Fixed card order and no reordering are kept. The loan-split table never marks the highest. | UI_DESIGN §3A Results, §14 (line about the badge); DEBT_RECYCLING §18, §21.1; MODEL §30 glossary | **Not met** (`DebtRecyclingPage.tsx:227–229`, `App.css:688`) |
| 9 | **Product-neutral.** No financial product, fund, platform, lender or adviser is named or linked in the interface, methodology, exports or Ko-fi page, except government sources and Moneysmart. No ads, affiliate links, sponsorship, referral or commission, ever. The publisher of the index history behind the default returns is named only in the rule file and spec metadata (amended 1 December 2026, roadmap D33 (6)). | UI_DESIGN §2 (Regulatory and projection posture); MODEL §2.7 | Met |
| 10 | **No instructions or recommendations from results.** Results stay numerical estimates and descriptions. No goal-seeking that proposes a contribution, product or strategy. | MODEL §26 | Met |
| 11 | **No credit assistance.** Never name or link a lender or loan product. Never suggest applying for, increasing or keeping a loan or split with any provider. **Loan splits required** stays described as a model count. | UI_DESIGN §3A, §9; DEBT_RECYCLING §21 | Met (`DebtRecyclingPage.tsx:238`, `:266`) |
| 12 | **Tax wording.** Keep "not a tax-return estimate" (Important assumptions line 9) and the line saying the calculator doesn't decide deductibility. Never describe the site as offering tax help or a tax estimate to lodge. | UI_DESIGN §14A, §3A | Met in the calculators |
| 13 | **Rule currency.** Show the date of the last confirmed rule refresh, and a **Needs attention** notice when it is stale (M7 item 4; RG 276.218–RG 276.222). | UI_DESIGN §14A | **Not met** (planned in M7b) |
| 14 | **Print and store.** Print and exports stay available. The requirement 1 statement and the rule date print. | UI_DESIGN §14A Printing, §16 | Partly met (print and export exist; requirement 1 isn't built) |
| 15 | **Keep a copy.** Tag every production deploy in git (each merge to `main`, which Pages deploys automatically) (for example `release-<date>`, with `MODEL_VERSION` in the tag message), list it on the Changes page, and keep the repository or an archive that can be built from the lockfile for at least 7 years after the site is last available (2026/41 s8(1)(g); 2022/603 s7(1)(i)). | UI_DESIGN (Changes page, D28 (3)); ROADMAP M7 item 6 | **Not met** (only the tag `engine-v1`) |
| 16 | **Terms of use page** (`/terms`). Plain words. Free to use and provided as is. Estimates only, not financial, tax or credit advice, and no strategy or product is recommended. Not intended to be relied on for decisions about a financial product. For Australian residents for tax purposes. The rules are current to the date shown and can change. The user is responsible for their inputs and decisions. Liability is limited "to the extent permitted by law", with a line that nothing in the Terms excludes rights under the Australian Consumer Law or the ASIC Act. Donations are gifts (requirement 18). Run by an individual; contact ockercalcs@gmail.com. Never "no warranties of any kind" (ACL s29(1)(m)). | UI_DESIGN (Terms page, D28 (3)) | **Not met** |
| 17 | **Privacy page** (`/privacy`). What is saved on the device and how to clear it. Usage counts and the switch (MODEL §25.1). That no figures leave the device. That the Ko-fi link leaves the site, Ko-fi's privacy policy applies, and Ko-fi shares the donor's name, email and message with the owner. Amended 1 December 2026 (roadmap D32 (3)): the page doesn't describe hosting or the feedback inbox, or how donor and feedback details are used. | UI_DESIGN §23 and the Privacy page; MODEL §25 | Partly met (usage counts on About, `App.tsx:518`; no Ko-fi or email text) |
| 18 | **Donation wording.** After the results and on About only, never before a result. It says that donations are optional gifts, buy nothing (no advice, support or features), aren't tax deductible, and are taken through Ko-fi. Any cost claim must be the real figure. No "you should", guilt, pressure or countdowns. No link between a donation and any result or input (M7 item 12). | UI_DESIGN (donations panel); ROADMAP M7 item 12 | **Not met** (not built) |
| 19 | **Ko-fi settings.** One-off donations only. Memberships, shop and commissions off. Contributor status off, so the platform fee is 0%. No rewards or perks. Page text within requirement 18. Figures confirmed and dated at M7 T0. | ROADMAP D25 / M7 T0; UI_DESIGN donations panel | **Not met** (to confirm) |
| 20 | **Feedback.** The mailto link to ockercalcs@gmail.com (D28 (5)). Replies cover how the calculators work and bug reports only, never what someone should do with their money, super, loan or tax. | UI_DESIGN (feedback); this document | **Not met** (not built) |
| 21 | **No compliance claims.** Never claim ASIC approval, compliance, or reliance on any relief instrument, anywhere including the Terms and README. | UI_DESIGN §2, §14A; MODEL §26 | Met |
| 22 | **Moneysmart referral.** Next to requirement 1 or on About, a plain link to Moneysmart's page on choosing a financial adviser (new tab, `rel="noopener noreferrer"`; RG 276.98). | UI_DESIGN §14A, §3 About | **Not met** |

## Decisions for the person running the site

**Decision A: FIRE and Instrument 2022/603.** The recommendation is to accept the gap: FIRE doesn't claim the relief, and meets requirements 1 to 7 and 13 to 15. To be able to rely on the relief instead, three changes would be needed:

1. Show present values at ASIC's rates (3.7% before retirement, 2.5% after) by default.
2. Set the default plan-through age to 92. (Done in M8c, roadmap D32 (5).)
3. Make the wage-growth proxy, the stress paths and the condition-of-release assumption editable, or statutory.

Change 1 conflicts with the model's CPI-based today's dollars and would confuse users. Revisit when ASIC finalises CS 74 and the RG 276 rewrite.

**Decision B: Highest projected.** The recommendation is requirement 8, which rewords and de-emphasises the badge. The more cautious alternative is to remove the marker altogether: the signed differences from **Prioritise offset** already show which strategy is highest. Choose before M7b.

**Optional.** A short CS 74 submission (by 23 December 2026, to rri.consultation@asic.gov.au) could ask ASIC to say how the relief applies to integrated FIRE calculators that use CPI today's dollars. This isn't needed: D28 (14) means no reply is awaited.

## Remaining risks the person running the site accepts

1. **Unlicensed advice.** ASIC or a court could treat either calculator as financial product advice, possibly personal advice, given in the course of a business without a licence (s911A(1), an offence under s1311(1)). Enforcement against a free, product-neutral calculator that meets these requirements seems unlikely, but it isn't ruled out.
2. **FIRE isn't covered by relief.** FIRE doesn't meet every condition of 2022/603 (Decision A), and that instrument ends on 1 July 2027 unless it is extended.
3. **Debt Recycling depends on the conditions.** Its relief under 2026/41 depends on meeting every s8 condition through reasonable steps. A later change that breaks one, such as a new fixed assumption or a recommendation-like label, risks the exemption unless the breach is fixed or notified to ASIC within 30 days (s7(2)). The accent on the **Highest estimate** card (roadmap D32 (1), 1 December 2026) makes the marker look more like a recommendation, which weakens this case.
4. **Misleading conduct.** A calculation error or overconfident wording could be misleading conduct (s1041H applies without a trade or commerce limit) and found civil liability (s1041I). Mitigation: the accuracy suites, the estimate wording and the Changes page.
5. **Consumer guarantees.** These may apply to the free service and can't be fully excluded.
6. **Personal liability.** The site is run by an individual, not a company, so any liability is personal.
7. **Third parties.** Ko-fi's terms or fees and GoatCounter's practices can change. Donor and feedback personal information is held in Ko-fi and Gmail.
8. **This assessment.** It is not legal advice. It was written by an AI model from primary sources, and it may be wrong.

## Dates to recheck at each rule refresh (R)

At each refresh, check these and update this document, MODEL §2.7 and UI_DESIGN.md if anything has changed:

- **Instrument 2022/603:**
  - repeal date 1 July 2027;
  - the outcome of CS 74 (closes 23 December 2026; the proposed new end is 1 July 2032) and the number of any replacement instrument;
  - its default assumptions (3.7% wage growth, 2.5% CPI, retirement age 67, drawdown to 92).
- **Instrument 2026/41:**
  - repeal date 1 April 2031;
  - any amendment to s6 or s8.
- **ASIC guides:**
  - RG 276: issued 13 September 2024; a rewrite is planned after CS 74;
  - RG 36 (June 2016), RG 244 (December 2012) and RG 175 (November 2024), for any reissue;
  - any advice reform (Delivering Better Financial Outcomes) that changes s766B, s911A or s949A.
- **Acts:** the current compilations of the Corporations Act (149, 19 September 2026), NCCP Act (52, 1 July 2026), Tax Agent Services Act (27, 1 October 2026), Privacy Act (4 June 2026, including any removal of the small business exemption), Competition and Consumer Act (27 October 2026) and ASIC Act (19 September 2026).
- **TPB(GS) 45/2023:** last modified 30 April 2026.
- **Ko-fi:**
  - Terms (13 July 2026) and Privacy Policy (25 August 2026);
  - the fee for one-off tips, and that Contributor status is still off.
