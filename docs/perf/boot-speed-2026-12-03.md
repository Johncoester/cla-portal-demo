# Boot speed measurements, Dec 3 2026 (PORTAL-BOOT-SPEED-1)

Headless Chrome, fake Supabase (getUser 450 ms, my_profile 280 ms, other reads 160 ms), HTTP/2 static server, 40 ms latency, 20 Mbps down / 5 up, cache disabled. Median of 3 runs, timed until the signed-in content is on screen. main = a5089deb. "(file party)" rows are outside agents and coordinators on a file; the plain Transaction Coordinator row is the TC account role. "demo" rows are demo accounts (a profile flagged is_demo, no View-as active); they are kept like any other account. A Super admin's active View-as (demo view) is never kept and is measured separately below.

| Role | Page | main (ms) | this PR (ms) |
|---|---|---:|---:|
| Admin | cold CRM Home | 2620 | 1600 |
| Admin | tab switch Home->Leads | 1616 | 706 |
| Admin | tab switch Leads->Home | 1102 | 349 |
| Super admin | cold CRM Home | 2620 | 1593 |
| Super admin | tab switch Home->Leads | 1620 | 711 |
| Super admin | tab switch Leads->Home | 1101 | 364 |
| Sales Person | cold CRM Home | 2641 | 1580 |
| Sales Person | tab switch Home->Leads | 1639 | 706 |
| Sales Person | tab switch Leads->Home | 1106 | 351 |
| Sales Team | cold CRM Home | 2671 | 1583 |
| Sales Team | tab switch Home->Leads | 1618 | 705 |
| Sales Team | tab switch Leads->Home | 1103 | 351 |
| Processor | cold CRM Home | 2652 | 1605 |
| Processor | tab switch Home->Leads | 1450 | 551 |
| Processor | tab switch Leads->Home | 1107 | 358 |
| Preprocessor | cold CRM Home | 2629 | 1606 |
| Preprocessor | tab switch Home->Leads | 1457 | 558 |
| Preprocessor | tab switch Leads->Home | 1103 | 350 |
| Admin | cold file page | 3997 | 2281 |
| Admin | file tab Overview->Tasks | 1152 | 366 |
| Super admin | cold file page | 4051 | 2275 |
| Super admin | file tab Overview->Tasks | 1155 | 376 |
| Sales Person | cold file page | 4088 | 2252 |
| Sales Person | file tab Overview->Tasks | 1318 | 530 |
| Sales Team | cold file page | 4013 | 2254 |
| Sales Team | file tab Overview->Tasks | 1318 | 530 |
| Processor | cold file page | 4027 | 2249 |
| Processor | file tab Overview->Tasks | 1157 | 381 |
| Preprocessor | cold file page | 4039 | 2101 |
| Preprocessor | file tab Overview->Tasks | 1155 | 367 |
| Transaction Coordinator | cold file page | 5422 | 2598 |
| Transaction Coordinator | file tab Overview->Tasks | 2904 | 1208 |
| Client-Buyer | cold file page | 3784 | 2456 |
| Client-Buyer | file tab Overview->Tasks | 2615 | 1533 |
| Client-Seller | cold file page | 3715 | 2433 |
| Client-Seller | file tab Overview->Tasks | 2607 | 1526 |
| Buyer Agent (file party) | cold file page | 3387 | 2102 |
| Buyer Agent (file party) | file tab Overview->Tasks | 1657 | 1030 |
| Listing Agent (file party) | cold file page | 3376 | 2100 |
| Listing Agent (file party) | file tab Overview->Tasks | 1653 | 1037 |
| Transaction Coordinator (file party) | cold file page | 3362 | 2098 |
| Transaction Coordinator (file party) | file tab Overview->Tasks | 1479 | 863 |
| demo Sales Person | cold CRM Home | 2629 | 1619 |
| demo Sales Person | tab switch Home->Leads | 1613 | 706 |
| demo Sales Person | tab switch Leads->Home | 1113 | 359 |
| demo Client-Buyer | cold file page | 3722 | 2422 |
| demo Client-Buyer | file tab Overview->Tasks | 2608 | 1527 |

## Super admin with an active demo view (View-as), never kept

| Page | main (ms) | this PR (ms) |
|---|---:|---:|
| cold CRM Home | 3233 | 2049 |
| Home -> Leads | 2369 | 1800 |
| Leads -> Home | 1845 | 1267 |

A demo view always takes the full sign-in check on every navigation (by design), so its tab switches stay above 1 s. Follow-up if John wants View-as fast too.
