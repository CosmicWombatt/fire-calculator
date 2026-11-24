# Confidence record

This file records how far each part of the model has been checked, and by what (ROADMAP M2 item 3). M2b completes it. It also holds the rule checks for M2 item 1 (decision D16).

## Rule checks

Each rule file in `src/rules` was checked against its official source on the date shown. When a check passes, the file's `retrievedAt` is set to the check date. A value that has changed is fixed test first, in a new dated rule version where the change has its own effective date.

| Rule file | Checked | Sources read | Result |
| --- | --- | --- | --- |
| `tax/2026-27.ts` | 2026-11-24 | ATO: Australian resident tax rates (last updated 13 Aug 2026), Low income tax offset (8 Jun 2026), Working Australians tax offset, Standard deduction for work-related expenses (2 Nov 2026); Act C2026A00049 Schedules 3 and 4 | All values match. |
| `tax/2027-28.ts` | 2026-11-24 | ATO: Personal income tax – new tax cuts for every Australian taxpayer (13 May 2026); Treasury Laws Amendment (More Cost of Living Relief) Act 2025 (C2025A00028); Acts C2026A00049 and C2026A00050 | Values match. Sources are wrong: every value cites C2026A00050, which only sets the rate on minimum-tax capital gains. The 14% rate comes from C2025A00028, LITO from the ATO LITO page, and WATO and the standard deduction from C2026A00049 (defect 88, extended). |
| `medicare/2026-27.ts` | 2026-11-24 | ATO: Medicare levy reduction for low-income earners and Medicare levy reduction – family income (both 30 Jun 2026, 2025–26 figures); Act C2026A00058 Schedule 5 | Values match the 2025–26 thresholds, which the Act applies from 2025–26. 2026–27 thresholds are not published yet, so holding them follows MODEL §7.6. The ATO worked example confirms the 10% phase-in rate. |
| `super/2026-27.ts` | 2026-11-24 | ATO: Super guarantee (17 Apr 2026), Concessional contributions cap (2 Jul 2026), Division 293 (24 Aug 2026), Transfer balance cap (27 Apr 2026), Division 296 (3 Nov 2026), Super withdrawal options (10 Jul 2026); Act C2026A00008 | All values match. The ATO states the maximum contribution base is the concessional cap × 100 ÷ SG rate, rounded down to $10, and the cap rises with AWOTE in $2,500 increments (relevant to defect 32). Division 296 rounding ($150,000 and $500,000 increments) is confirmed. Preservation age 60 from 1 July 1964 matches the inline value (defect 1). |
| `pension/2026-07.ts` | 2026-11-24 | Services Australia: How much Age Pension you can get, Deeming (Age Pension), Income test, Assets test (all last updated 20 Sep 2026), Who can get Age Pension | Out of date from 20 September 2026. Maximum rates rose to $1,237.70 single and $933.00 each for a couple (the file's $1,200.90 and $905.20 are the 20 March 2026 rates). Deeming rates rose to 1.75% and 3.75%, with the thresholds unchanged. The income test, the assets test, the tapers and Age Pension age 67 match. |
| `pension/2026-09.ts` | 2026-11-24 | Services Australia pages as above (all last updated 20 Sep 2026) | Added in M2a B4 from these pages: maximum rates $1,237.70 single and $933.00 each for a couple from 20 September 2026, deeming 1.75% / 3.75%. Other values carried over unchanged. `2026-07.ts` now ends on 19 September 2026, with its maximum rate dated from 20 March 2026. The exact start date of the 1.75% / 3.75% deeming rates isn't shown on the page; 20 September 2026 is taken from the page update date and secondary sources. |

## Known limitations in rule projection

- The concessional cap and transfer balance cap are projected from their rounded published figures ($32,500 and $2.1 million), not from the unrounded statutory base amounts, because the ABS index numbers have not yet been researched (MODEL §4.7, decision D18). Later steps may come one year later than the statute would give. The Division 296 threshold is exact: its base quarter is December 2025, so its 2026–27 base is the published $3 million.
- Age Pension threshold rounding increments ($500 assets, $2 income free area, $100 deeming) are not yet confirmed against the published indexation history (defect 45).
