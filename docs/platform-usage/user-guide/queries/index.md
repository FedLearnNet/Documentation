---
title: Creating queries
sidebar_position: 4
slug: /platform-usage/user-guide/creating-queries
---

# Creating queries

A **query** asks every connected clinic how many of its patients match a set of conditions. You build it once on the Platform. Each clinic checks its own data locally and sends back only a rounded count, so no patient records leave the clinic.

## What you get

- **A patient count** for each query, shown in the **Query workspace**. Small counts are shown as `0` and larger counts are rounded for privacy.
- **Cross-clinic statistics** for the matching patients. Statistics is a separate request, so it is only available if the clinics accept that request.
- **A reusable definition.** You can edit a query, run a new version, and compare earlier versions.

## Query statuses

| Status | Meaning |
| --- | --- |
| **Draft** | Saved but not sent to any clinic. |
| **Pending** | Sent to the clinics, waiting for their replies. |
| **Finished** | All clinics replied and the count is available. |
| **Failed** | The query did not complete. Check the query detail page for the reason. |

## Next steps

- [Create a query step by step](create-a-query.md): build and run a basic query, with screenshots.
- [Advanced query options](advanced-queries.md): advanced filters, temporal relationships, and JSON preview.
- [Condition reference](condition-reference.md): what each operator, value mode, and aggregation does, with examples.
- [Use found data for federated data analysis](../../create-fl-project.md): turn a cohort into a project.
- [Walkthrough: Create a Query](../../../tutorials/walkthroughs/wt-query.md): the privacy rules behind the counts and statistics.
