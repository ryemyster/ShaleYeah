# Public data

Open and government data that the agents can use, in one list, so that nobody researches a source twice.
Add a source here when you have read the publisher's own page and tried a real file.

Pages and terms change. Read them yourself, and write them into the source's usage policy and licence
notes. Public does not mean verified, and a private data room has its own contract.

## Monthly production

Used by the Reservoir Engineer. The Economist, Risk Analyst and Research Analyst can use it later. Read on
23 December 2026.

| Source | One row is | Days produced | How it is published | Terms, as the page states them | Decision |
| --- | --- | --- | --- | --- | --- |
| [Colorado, ECMC](https://ecmc.colorado.gov/data-maps-reports/downloadable-data-documents) | A month of a well and formation, since 1999 | Yes | One CSV for each year, also zipped, with a data dictionary | Maintained as a public service for "regulators, legislators, operators, researchers and the general public". **No licence is stated** | **Now** |
| [US Gulf, BSEE OGOR-A](https://www.data.bsee.gov/Main/OGOR-A.aspx) | A month of a well completion, since 1947 | Yes | One zipped text table for each year, without a header row. The columns are on a web page | "Some errors may exist"; not a legal document | **Now** |
| [North Dakota, NDIC](https://www.dmr.nd.gov/oilgas/mprindex.asp) | A month of a well and pool | Yes | One Excel file for each month | No warranty, use at your own risk. No licence is stated | Next. It needs the Excel reader for whole rows |
| [New Mexico, OCD](https://www.emnrd.nm.gov/ocd/ocd-data/statistics/) | A month of a well completion | Not confirmed | Full tables as zipped XML, monthly | Not confirmed | Next |
| [Pennsylvania, DEP](https://greenport.pa.gov/ReportExtracts/OG/OilGasWellProdReport) | A month for unconventional wells, a **year** for conventional wells | Not confirmed | Export for a chosen period | Not confirmed | Next, unconventional wells only |
| [Texas, RRC](https://www.rrc.texas.gov/resource-center/research/data-sets-available-for-download/) | A month of a **lease** | Not checked | CSV dump of more than 25 GB, monthly | The [site policy](https://www.rrc.texas.gov/site-policies/) allows copying "for noncommercial use, as long as the content remains unaltered" | Not for well forecasts: a lease total is not a well's history |
| Canada (Alberta, British Columbia, Saskatchewan) and the other US states | – | – | – | – | Wanted, not researched yet: [#1069](https://github.com/ryemyster/ShaleYeah/issues/1069) |

**Measured on real files:**

| File | Rows | Found |
| --- | ---: | --- |
| Colorado 2019 | 733,008 | No missing days, no negative volume, no volume without producing days, no month twice |
| Colorado 2023, 2024 and 2025 together | 2,083,077 | **193,229 months are in two files,** because a file also holds late reports. The oil value differs in 2,087 of them and the gas value in 3,263, always with a later date in one of the two. The 2025 file ends with October 2025, apart from a few wells |
| BSEE 2024 | 62,836 | No contradictions, no month twice |
| North Dakota, August 2026 | 22,596 | 247 wells not reported (`NULL`), 43 volumes without producing days |

**Live check on 23 December 2026:** `curve-smith` fetched three yearly files from each publisher, checked
them and wrote the histories of three Niobrara wells and one Gulf completion. A second program, written
separately, found the same values in all 129 months. The forecasts ran on them, with shut-in, partial and
unreported months listed. This shows that the path works. No engineer has judged the wells or the forecasts.
Since [#1068](https://github.com/ryemyster/ShaleYeah/issues/1068), fits with b above 0 also work on the Colorado wells, and
an independent tool gives the same curves.

To use one of these, see [import published production](../servers/curve-smith/docs/PRODUCTION_DATA.md).

## Prices, royalties and rates

Used by the Economist and the Market Analyst. The Risk Analyst and Research Analyst can use them later. Read on
23 December 2026, and the rows marked #905 on 25 December 2026.

| Source | What it has | How it is published | Terms, as the page states them | Decision |
| --- | --- | --- | --- | --- |
| [EIA API](https://www.eia.gov/opendata/), version 2 | Spot prices of WTI, Brent and Henry Hub: daily, monthly and yearly, WTI since 1986 | JSON, with a free key. At most 5,000 rows in one answer | [Public domain](https://www.eia.gov/about/copyrights_reuse.php). Name EIA and the date. The [API terms](https://www.eia.gov/opendata/terms-of-service.php) forbid changing content and still naming EIA as its source | **Now** |
| EIA API, first purchase prices (#905) | What was paid for crude oil at the lease on average, by month, for 25 states, federal offshore areas, regions and the US. About three months late | As EIA above, `petroleum/pri/dfp1` | As EIA above | **Now**, for the Market Analyst |
| EIA API, heat content (#905) | Btu in a cubic foot of the gas that consumers receive, by month and state | As EIA above, `natural-gas/cons/heat` | As EIA above | **Now**, for the Market Analyst. It is not the heat content at a wellhead |
| EIA API, gas storage (#905) | Working gas in storage each week, for the lower 48 states and their regions | As EIA above, `natural-gas/stor/wkly` | As EIA above | Next, as context for gas prices |
| EIA API, citygate prices (#905) | Gas price at the delivery to a local utility, by month and state | As EIA above, `natural-gas/pri/sum` | As EIA above | Later. It includes transport, so it is not what a producer is paid |
| [CFTC trader positions](https://publicreporting.cftc.gov/) (#905) | How producers, dealers and funds are positioned in oil and gas futures, each week | JSON or CSV, no key | [Public domain](https://www.cftc.gov/WebPolicy/index.htm). It asks to be named | Next. It is no price |
| [NOAA degree days](https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/cdus/degree_days/) (#905) | Heating and cooling degree days by state and region, weighted by population, as measured and as forecast for a week | Text tables, no key. Daily files since 1981 separate their columns with a bar | [Public domain](https://www.weather.gov/disclaimer) unless noted otherwise | Next, as context for gas demand |
| [FERC Form 552](https://data.ferc.gov/form-no.-552-download-data) (#905) | Volumes of wholesale gas trades by company and year | Tables on its data site. No file was tried | [No warranty](https://data.ferc.gov/disclaimer/). No licence is stated there | Not now: yearly, and no prices |
| Daily prices at regional gas hubs, such as Waha (#905) | – | No free source was found | – | Not now: the operator supplies a licensed export |
| [ONRR federal sales](https://revenuedata.onrr.gov/downloads/federal-sales/) | Yearly sales volume and value, royalty, allowances and effective royalty rate of federal leases, by state or offshore region, since 2013 | One CSV of 0.1 MB, no key | CC0, says the [data.gov catalog](https://catalog.data.gov/dataset/calendar-year-federal-sales-of-u-s-natural-resources) | **Now** |
| [US Treasury yields](https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve) | Daily yields from one month to 30 years, to compare a discount rate with | One CSV for each year, no key | Not confirmed: no terms found on its policy page | Works today as a `csv-table`. Read the terms first |
| [Bank of Canada](https://www.bankofcanada.ca/valet/docs) | Exchange rates, such as US to Canadian dollars by month | JSON or CSV, no key | [May be copied and distributed](https://www.bankofcanada.ca/terms/) if the Bank is named. A paid service must say that it is free there | Next, with Canada. Its CSV has several tables in one file |
| [EIA short-term outlook](https://www.eia.gov/outlooks/steo/) | EIA's own price forecast, about a year ahead | The same API, with other field names | As EIA above | Next. A forecast must not look like an observed price |
| [BLS producer prices](https://www.bls.gov/ppi/) | Cost trends, for example drilling (`PCU213111213111`) and support services (`PCU213112213112`) | JSON, three years without a key. The last four months are preliminary | Not confirmed: the page refuses automated reading | Next. It is an index, not a well's cost |
| [World Bank commodity prices](https://www.worldbank.org/en/research/commodity-markets) | Monthly world prices | One Excel file | Not confirmed | Later. EIA covers the US prices |
| State severance taxes | Rates by state | Laws, PDF and web pages. No table for programs was found | – | Not now: the operator supplies the fiscal terms |

**Measured on real files:** 2,862 prices of EIA (WTI and Brent by month, WTI by day and by year, Henry Hub by month)
had no missing month, no blank and one price below zero, WTI on 20 April 2020. ONRR's file has 940 rows for 2013 to
2025, and 4 of them belong to no commodity.

On 25 December 2026 (#905): 708 first purchase prices since January 2025 had 44 blanks, all in New York, offshore California,
South Dakota and Michigan. 1,092 heat contents had none. 468 citygate prices of 2026 had 46. The trader positions for WTI and Henry Hub had 104 reports each since
January 2025, not always a week apart.

**Live check on 23 December 2026:** `econobot` fetched ONRR's file twice, for Colorado oil and for Wyoming and New
Mexico gas, and the Treasury yields of 2025. It kept 13, 26 and 249 rows, the same as a second program. The
EIA prices above were downloaded with `curl` and then read by the same code. EIA's public demo key allows ten
requests a day, so **the importer itself has not fetched from EIA yet.** No economist has judged the data.

**Not checked live yet (#905):** Market's import has run only against a local copy of EIA's answers. On 25 December 2026
the demo key's ten requests were used up by the measurements above.

To use one of these, see [import published data](../servers/econobot/docs/PUBLIC_DATA.md) for the Economist, or
[import published prices](../servers/market/docs/PUBLIC_DATA.md) for the Market Analyst.

## Laws and rules

Used by the Legal Analyst. The Infrastructure Planner, Drilling Engineer and Research Analyst can use them later. Read on
24 December 2026.

| Source | What it has | How it is published | Terms, as the page states them | Decision |
| --- | --- | --- | --- | --- |
| [CFR yearly edition, govinfo.gov](https://www.govinfo.gov/app/collection/cfr) | The official text of all federal regulations, one edition a year | One XML file for each section, no key | US government works have [no copyright](https://www.govinfo.gov/about/policies) in the United States (17 USC 105) | **Now** |
| [eCFR versions service](https://www.ecfr.gov/developers/documentation/api/v1) | On which days the text of a section changed, since December 2016 | JSON, no key | Not confirmed: its pages refuse automated reading | **Now**, for the dates |
| [eCFR text](https://www.ecfr.gov/) | The text of any day | XML, only compressed | As above | Not now. The runtime hashes what a publisher sends, so it refuses compressed answers |
| [Federal Register](https://www.federalregister.gov/developers/documentation/api/v1) | New and proposed rules, with the date of effect and the CFR parts that they change | JSON, CSV and text, no key | Not confirmed: its pages refuse automated reading | Next: a list of pending changes to the parts of a matter |
| State rules: [Colorado](https://ecmc.colorado.gov/regulation/rules), [New Mexico](https://www.srca.nm.gov/parts/title19/19.015.0016.html), Texas | The rules of the oil and gas regulators | PDF and web pages. No file for programs was found | Not confirmed. New Mexico's page refuses automated reading | Later. The operator supplies them |
| [FERC](https://www.ferc.gov/) and [EPA](https://www.epa.gov/uic) guidance | Orders and guidance | Web pages and PDF | FERC's feed refuses automated reading | Later. Their regulations are in the CFR, titles 18 and 40 |

**Measured on real files:** three whole volumes of the 2025 edition, for titles 30, 40 and 43. 5,286 of 6,024 sections were
read, and every word was kept. The others were refused: 327 hold a table, picture, formula or footnote, 207 are reserved,
and 204 have no text or no clear number.

**Live check on 24 December 2026:** `legal` fetched 43 CFR 3162.7-1 with its dates. No lawyer has judged the text or its use.

To use one of these, see [import federal regulations](../servers/legal/docs/PUBLIC_DATA.md).

## Published documents

Used by the Research Analyst (#945). Every other role can use them later. Read on 28 December 2026.

| Source | What it has | How it is published | Terms, as the page states them | Decision |
| --- | --- | --- | --- | --- |
| [Federal Register](https://www.federalregister.gov/) | Rules, proposed rules and notices of all federal agencies, with title, abstract, action, dates and day of publication. About 1,100 mention oil and gas leasing | JSON for each document, no key | Not confirmed: its pages refuse automated reading | **Now** |
| [USGS publications](https://pubs.usgs.gov/) | Reports, among them assessments of oil and gas resources, with abstract and year. 1,041 match "oil gas assessment" | JSON, no key. A search answered | [US public domain](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits), except third-party material | Next |
| [OSTI](https://www.osti.gov/api/v1/docs) | Reports of research that the Department of Energy paid for, with title, authors and date | JSON, no key. A search answered | Some works have a copyright of their own, so each one has to be looked at | Next |
| [EIA, Today in Energy](https://www.eia.gov/todayinenergy/) | Short articles on energy markets | A feed with the newest articles. It answered | [Public domain](https://www.eia.gov/about/copyrights_reuse.php). Name EIA and the date | Next. The feed changes daily, so its hash does too |
| [SEC company filings](https://www.sec.gov/search-filings) | Annual reports, reserves and deals of listed companies | JSON and HTML | Its access page refused our request (403), and it asks programs to name a contact | Next. The operator has to decide which contact to give |
| [Regulations.gov](https://www.regulations.gov/) | Comments on proposed rules | JSON, with a free key (403 without one) | Not confirmed | Later |
| News and paid research | – | Each has its own licence | – | Not now: the operator supplies what the licence allows |

**Live check on 28 December 2026:** `research` fetched the rule 2026-21346 and the notice 2026-13779. A second program, written separately, found the
same words in all eight sections. The service answered twice with exactly the same bytes, so a hash holds. No research professional has judged the documents or their use.

To use them, see [import published documents](../servers/research/docs/PUBLIC_DATA.md).

## Hazards and incidents

Used by the Risk Analyst. The Drilling Engineer, Infrastructure Planner and Legal Analyst can use them later. Read on
24 December 2026.

| Source | What it has | How it is published | Terms, as the page states them | Decision |
| --- | --- | --- | --- | --- |
| [USGS earthquake catalog](https://earthquake.usgs.gov/fdsnws/event/1/) | Time, place, depth and magnitude of earthquakes worldwide. Old events are corrected | CSV or GeoJSON for any area and time, no key. At most 20,000 events in one answer | [US public domain](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits), except third-party material | **Now** |
| [NOAA storm events](https://www.ncei.noaa.gov/pub/data/swdi/stormevents/csvfiles/) | Hail, wind, floods and tornadoes by county, with injuries and damage | One gzip CSV for each year, republished several times a year under a new name | Not confirmed | Next. It needs a reader for gzip. In 2025, all 88 events of Weld County, Colorado, had a blank or zero damage: a blank is not "no damage" |
| [BSEE offshore incidents](https://www.bsee.gov/stats-facts/offshore-incident-statistics) | Injuries, fires, spills, collisions and lost well control offshore, since 1956 | One Excel file for most years since 2013, PDF before. The page says that totals may change | Not confirmed | Later. The sheet of 2024 is 321 MB when unpacked |
| [Colorado spills, ECMC](https://ecmc.colorado.gov/data-maps-reports/downloadable-data-documents) | Reported spills and releases, monthly | A download behind a disclaimer that a person has to accept | Not confirmed. The page refuses automated reading; this comes from a search summary | Next. Somebody has to read and accept the disclaimer first |
| [PHMSA pipeline incidents](https://catalog.data.gov/dataset/pipeline-incident-flagged-files) | Pipeline incidents with cause and cost | Zipped tables | US public domain, says the data.gov catalog | Next. PHMSA's own site refuses automated reading, so no file was tried |
| [OSHA severe injuries](https://www.osha.gov/severeinjury) | Amputations and hospital stays by industry since 2015, in states under federal OSHA only | Not confirmed | Not confirmed. The page refuses automated reading | Later |

**Live check on 24 December 2026:** `risk-analysis` fetched the earthquakes of magnitude 2 and above within 100 km of
Greeley, Colorado, since 2014: 19 events, the same as a second program. No risk professional has judged them.

To use one of these, see [import past events](../servers/risk-analysis/docs/PUBLIC_DATA.md).

## Offshore wells, plans and pipelines

Used by the Drilling Engineer (#915), the Development Planner (#925), the Infrastructure Planner (#935) and the Quality Assurance employee (#955). The Geologist,
Risk Analyst and Research Analyst can use them later. Read on 26 December 2026.

| Source | What it has | How it is published | Terms, as the page states them | Decision |
| --- | --- | --- | --- | --- |
| [BSEE boreholes](https://www.data.bsee.gov/Main/RawData.aspx) | Every offshore well with spud date, total depth date, measured and true vertical depth, water depth and status | One zipped text table of 3.5 MB, written again often. No key | [Public information, may be copied](https://www.bsee.gov/site-page/disclaimer). BSEE asks to be named and gives no warranty. [Some errors may exist](https://www.data.bsee.gov/Main/HtmlPage.aspx?page=Disclaimer) | **Now**, for the Drilling Engineer and the Quality Assurance employee |
| [BSEE plan submittals](https://www.data.bsee.gov/Main/RawData.aspx) | When exploration and development plans were received, counted as complete and decided | Five text tables in one zip of 5.8 MB. No key | As above | **Now**, for the Development Planner |
| [BSEE pipeline segments](https://www.data.bsee.gov/Main/RawData.aspx) | Start, end, size, product, status and length of each offshore pipeline segment | Two text tables in one zip of 4.7 MB. No key | As above | **Now**, for the Infrastructure Planner |
| BSEE drilling permits, directional surveys and weekly well reports, on the same page | Casing plans and geology of permits since 2001, bottom hole pressures, daily activity | Zipped text tables, up to 132 MB | As above | Next. The weekly reports are larger than the 8 MB that a source may have |
| [FracFocus](https://fracfocus.org/data-download) | Fluids and chemicals of fractured wells | One zip with CSV files, 446 MB, on five days a week | A download accepts its terms of use. They were not read in full | Later. Much larger than a source may be, and a person has to accept the terms |
| [Colorado ECMC](https://ecmc.colorado.gov/data-maps-reports/downloadable-data-documents) wells, permits and directional surveys | – | – | Not confirmed. The page refused automated reading (403) | Next. A person has to look at it |
| [Texas RRC](https://www.rrc.texas.gov/resource-center/research/data-sets-available-for-download/) drilling permits | Permits and wellbores | Not tried here | See [monthly production](#monthly-production): noncommercial use | Not now, because of the terms |
| [BLM reports](https://reports.blm.gov/reports/MLRS) of federal onshore permits | – | Web reports. No file for programs was found | Not confirmed | Later |
| [EIA energy atlas](https://atlas.eia.gov/) | Maps of pipelines and gas plants | A map site. Its service listed no pipeline or plant layer on that day | Not confirmed | Next. Somebody has to find the current address of the layers |
| [NPMS](https://www.npms.phmsa.dot.gov/) | Transmission pipelines | A public map viewer. The data itself is for government officials and pipeline operators, says its page | – | Not now. It has no gathering lines either |
| [PHMSA pipeline data](https://www.phmsa.dot.gov/data-and-statistics/pipeline/source-data) | – | – | Not confirmed. The page refused automated reading (403) | Next |
| EIA drilling productivity report, EPA well inventory | – | The addresses that we knew did not answer with a file (403 and 404) | – | Next |

**Measured on real files:**

| File | Rows | Found |
| --- | ---: | --- |
| Boreholes | 57,535 | No row twice, no vertical depth greater than the measured one, no total depth date before the spud date. 455 wells have `*****` in place of their depth. 1,062 have no spud date |
| Plan submittals | 34,665 | No row twice. 9,841 have no date of completeness and 1,000 no date of the final action. In 26 the final action came before the receipt |
| Pipeline segments | 19,616 | 93 repeat a segment number with other values. 407 have no length and 1,005 have zero. 1,273 have no allowed pressure |

BSEE's own pages define the columns, but do not state the unit of the water depth or of the allowed pressure, and their lists
of codes were empty. So the ready examples leave out both columns, and no page of ours explains a code.

**Live check on 26 December 2026:** the import programs of the three servers fetched their files. `drilling` kept 25 wells of Green Canyon 826,
`development` the 4 submittals of plan N-10181, and `infrastructure` the 3 segments that start in Green Canyon 782. A second
program, written separately, kept the same rows. No professional has judged the data or its use.

To use one of these, see the guide of the [Drilling](../servers/drilling/docs/PUBLIC_DATA.md),
[Development](../servers/development/docs/PUBLIC_DATA.md) or [Infrastructure](../servers/infrastructure/docs/PUBLIC_DATA.md)
server.

**As a reference for data checks:** the Quality Assurance employee (#955) compares an own list of wells with the boreholes. On 28 December 2026
it kept 1,723 finished boreholes of Green Canyon, each number once. 25 have `*****` instead of a depth, because it is withheld. They stay
in the table as unknown. The result was the same as that of a second program. To use it, see [import published wells](../servers/qa-server/docs/PUBLIC_DATA.md).

## Offshore lease bids

Used by the Investment Chair (#975). The Economist and the Market Analyst can use it later. Read on 28 December 2026.

| Source | What it has | How it is published | Terms, as the page states them | Decision |
| --- | --- | --- | --- | --- |
| [BOEM lease data](https://www.data.boem.gov/Main/Leasing.aspx) | Every federal offshore lease with the winning bid, area, royalty rate, rent, term and status | One zipped text table of 1.1 MB without separators and without column names, written again every month. The [layout](https://www.data.boem.gov/Main/HtmlPage.aspx?page=leaseData) is on a web page. No key | Not confirmed: no terms were found on the data page | **Now** |
| BOEM lease sale statistics | All bids of a sale, also the ones that lost | Files for each sale on its website. No file was tried | Not confirmed | Next |
| Onshore federal and state lease sales | Bonus bids by parcel | Each agency differs. No table for programs was looked for yet | Not confirmed | Next |
| Prices of private deals | – | No free source is known to us | – | Not now: the operator supplies a licensed export |

**Measured on the real file:** 31,721 leases, none twice. 613 have no bid, and none has a bid of zero. 16 lines are one character shorter,
because a blank at the end is missing; every column stands in its place. The definitions give the area in acres or hectares, but
no unit for the water depth, and do not explain the codes for the status.

**Live check on 28 December 2026:** `decision` fetched the file and kept 172 leases of Green Canyon from the sales 257, 259 and 261. A second program,
written separately, kept the same rows. No investment professional has judged the data or its use.

To use it, see [import published lease bids](../servers/decision/docs/PUBLIC_DATA.md).

## Leases and ownership

Used by the Title Analyst. The Legal Analyst, Economist and Research Analyst can use them later. Read on
24 December 2026.

| Source | What it has | How it is published | Terms, as the page states them | Decision |
| --- | --- | --- | --- | --- |
| [BOEM lease owners](https://www.data.boem.gov/Main/Leasing.aspx) | The current owners of each federal offshore lease, with their percentage and the dates of approval and effect | One zipped text table, written again every night. No key | Not confirmed: BOEM's disclaimer page was not found | **Now** |
| [BOEM assignments and serial register](https://www.data.boem.gov/Main/RawData.aspx) | Who assigned a lease to whom since the start, the depths of operating rights in words, remarks | Zipped text tables. The remarks have 39 MB when unpacked | As above | Next. The same command reads a table. The depths are free text, so a person has to read them |
| [BLM oil and gas leases](https://catalog.data.gov/dataset/blm-natl-mlrs-oil-and-gas-leases-9c0ca) | Federal onshore leases as areas | Map service, CSV, shapefile | "Neither legal documents nor land surveys", says the catalog | Next. The service that the catalog names did not answer with data, and the download is a redirect, which the runtime refuses |
| [BLM land office records](https://glorecords.blm.gov/) | Federal land patents and survey plats | Search page with images | Not confirmed | Later. No table for programs was found |
| [Texas General Land Office](https://www.glo.texas.gov/land/gis-maps-and-data) | Leases on state land, active and inactive | Map data through ArcGIS, weekly | No warranty of accuracy or completeness, says a search summary | Next. No file was tried |
| New Mexico and Wyoming state land offices | Leases on state trust land | Map data; status sheets | Not confirmed. From a search summary | Next |
| County records | Deeds, assignments, leases: the actual chain of title | Each county differs, often with a fee | Not confirmed for any county | Not now. Confirm access, fees and automated use for one county first. The operator supplies the instruments |

**Measured on real files:** BOEM's table had 3,551 rows for 1,791 leases. 262 rows repeat another one in every column.
Added up as published, 115 of 1,836 parts of a lease came to 200% or more. Without the repeats, every part came to exactly
100%. The import drops them.

**Live check on 24 December 2026:** `title` fetched the file and kept the four owners of lease G13964. No land professional
has judged them.

To use one of these, see [import public ownership records](../servers/title/docs/PUBLIC_DATA.md).

## Wells, geology and maps

Used by the Geologist. Read on 22 December 2026, unless the last column says otherwise.

| Source | What it has | How it is published | Terms, as the page states them |
| --- | --- | --- | --- |
| [Kansas Geological Survey](https://www.kgs.ku.edu/PRS/petroDB.html) | Wells, formation tops, well logs | Wells as CSV, KML, shapefile, GeoJSON, updated nightly. Tops as zipped text. Logs as LAS | None found. Its production page says that it does not certify completeness or accuracy |
| [Oklahoma Corporation Commission](https://oklahoma.gov/occ/divisions/oil-gas/oil-gas-data.html) | Wells, incidents, orphaned wells | CSV and shapefile nightly, Excel weekly | None found on that page |
| [Texas Railroad Commission](https://www.rrc.texas.gov/resource-center/research/data-sets-available-for-download/) | Wellbores, permits, production | Mostly fixed-width ASCII or EBCDIC, with a manual for each. Nightly to monthly | Free of charge. The [site policy](https://www.rrc.texas.gov/site-policies/) allows copying for noncommercial use, unaltered |
| [BSEE Data Center](https://www.data.bsee.gov/Main/RawData.aspx) | US offshore wells, surveys, paleontology, reserves | Zipped, quoted text tables | A working database that may contain errors; not a legal document |
| [USGS State Geologic Map Compilation](https://doi.org/10.5066/P1A3DQZK) | Geologic maps of 48 states in one map | The 2026 release uses the USGS map schema, GeMS; its file types were not listed on the page. The [earlier release](https://www.sciencebase.gov/catalog/item/5888bf4fe4b05ccb964bab9d) has tables as CSV (1.5 MB), shapefiles (634 MB) and a File Geodatabase | [US public domain](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits), except third-party material |
| [USGS earthquakes](https://earthquake.usgs.gov/earthquakes/feed/) | Recent earthquakes | Atom and GeoJSON feeds | Same |
| [USGS publications](https://pubs.usgs.gov/) | New reports | RSS feed | Same |
| [Macrostrat](https://macrostrat.org/api/v2) | Rock columns, units and ages for North America and beyond | CSV, and GeoJSON if you ask for `format=geojson_bare` | CC BY 4.0 |
| [Norwegian Offshore Directorate](https://factpages.sodir.no/) | Norwegian wells, stratigraphy, fields | Tables from its FactPages | Norwegian Licence for Open Government Data, except third-party material |
| [EPSG Dataset](https://epsg.org/) | What each reference system code means | Web pages and downloads | Free, with IOGP's own terms; not for resale |
| [Alaska Oil and Gas Conservation Commission](https://www.commerce.alaska.gov/web/aogcc/Data.aspx) | Wells and production | Microsoft Access, updated daily | **Not confirmed.** The page refuses automated reading; this comes from a search summary |
| [USGS marine seismic archive (NAMSS)](https://walrus.wr.usgs.gov/namss/) | Offshore seismic surveys | SEG-Y | **Not confirmed.** From a search summary |

No state agency was found that publishes permits as an RSS or Atom feed. They publish files, so
check those files again when you need them.

## Roles that need no source of their own

**The Reporter** (#965) writes only from work that other employees prepared and their reviewers approved. Public data reaches a
report through the employee who examined it, with its author, its unit and its limits. A source of its own would let a value into
a report that no specialist has looked at. See [how a reviewer shares work](../servers/reporter/docs/INPUTS.md#get-reviewed-work).
