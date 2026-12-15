---
title: Create a query
sidebar_position: 5
---

# Create a query

This page walks through the Query Builder in the order you use it: from **Find Data** to a saved query, its result, and its statistics.

## 1. Open the Query workspace

Select **Find Data** in the navigation. The list shows your queries with their status and result.

![Query workspace list with the Add Query button, query statuses and results](/img/screenshots/tutorials/walkthrough/platform-usage/queries/1_find_data_list.png)

| Column | What it shows |
| --- | --- |
| **Name** | Opens the query detail page. |
| **Description** | The description you entered when you created the query. |
| **Query String** | A short summary of the conditions. |
| **Updated At** | When the latest version of the query was saved. |
| **Status** | Draft, Pending, Finished, or Failed. |
| **Result** | The rounded patient count. `—` until a result is available. |

Use the **⋮** menu on a draft to edit, run, or delete it. Use the edit icon on a query that has already been sent.

## 2. Add a query

Select **Add Query**. In the **Query Detail** dialog, enter:

- **Name of the Query:** a clear label, for example `Type 2 diabetes, adults 40+`.
- **Description:** the clinical question or inclusion criteria.

![Query Detail dialog with an empty name and description and a root AND group](/img/screenshots/tutorials/walkthrough/platform-usage/queries/2_add_query_dialog.png)

The query starts with one root group. The root group is set to **AND**.

## 3. Add a condition

A **condition** matches patients for one variable. Select **Condition** in a group header to add one.

![Condition card with Variable, Operator, Value and Data type filled in](/img/screenshots/tutorials/walkthrough/platform-usage/queries/3_condition_card.png)

| Field | What to enter |
| --- | --- |
| **Variable** | Start typing and pick a concept, for example *Age* or *Diagnosis*. |
| **Operator** | How the value is compared. The list depends on the variable's data type. |
| **Value** | The value to compare with. For some variables you choose it from a list. For **In** and **Not in**, enter several values separated by commas. |
| **Data type** | Read-only. It shows the data type of the selected variable, for example `DataType (FLOAT)` or `DataType (CATEGORICAL)`. You do not choose it. It is filled in when you select a **Variable**, and the **Operator** list and the **Value** field adapt to it. Hover over it to see the ontology of the variable. |
| **Datatype hint** | Optional and editable. Choose **Unset**, **String**, **Integer**, **Float**, or **Boolean**. Leave it on **Unset** unless you need it (see below). |

Fields with an info icon have a short explanation.

### Datatype hint

The **Data type** shows how the variable is defined. The **Datatype hint** is your own instruction for how to read the value you compare with. Use it when the stored value is text but the comparison should be numeric or boolean. This happens, for example, when a number is stored in a text or category variable.

| Hint | Effect |
| --- | --- |
| **Unset** (default) | The value is read according to the variable's data type. |
| **Integer** or **Float** | Numeric text stored in the variable is converted to a number, so numeric operators such as **Greater than** compare numbers instead of text. Values that cannot be read as a number never match. |
| **String** | The value is compared as text. |
| **Boolean** | The value is compared as a yes/no value. |

The hint is optional, so most queries leave it on **Unset**.

For the operators **Exists**, **Does not exist**, and **Has changed**, the **Value** field is disabled (greyed out). These operators only check whether a value is present or has changed, so they do not need a value to compare with. Select another operator to enable the field again.

Typical operators:

| Data type | Operators |
| --- | --- |
| Number (integer or decimal) | Equals, Not equal, Greater than, Greater than or equal, Less than, Less than or equal, In, Not in |
| Text | Equals, Not equal, Contains, Matches regex, Starts with, Ends with, In, Not in |
| Category | Equals, Not equal, Contains, Matches regex, Starts with, Ends with, In, Not in |
| Date | Equals, Not equal, Before, On or before, After, On or after |
| Yes/no | Equals, Not equal |

All data types also support **Exists**, **Does not exist**, **Has changed**, **Changed from**, and **Changed to**. The change operators compare each value with the previous one and require the **Delta** value mode under [Advanced query options](advanced-queries.md). The [condition reference](condition-reference.md#operators) explains every operator.

## 4. Group conditions with AND and OR

Each group combines its conditions with one connector:

- **AND** (*Match all*): every condition in the group must match.
- **OR** (*Match any*): at least one condition in the group must match.

![Group with AND and OR switch, two conditions, and a nested group](/img/screenshots/tutorials/walkthrough/platform-usage/queries/5_and_or_group.png)

Use the group header to add:

- **Condition:** a new condition in this group.
- **Group:** a nested group, for example an OR group inside the root AND group.
- **Temporal relationship:** a link between two conditions in this group (see [Advanced query options](advanced-queries.md#2-link-conditions-in-time)).

Nested groups can be collapsed, moved, duplicated, or deleted with the icons in their header.

For date filters, deltas, sliding time windows, occurrence counts, temporal relationships, and inspecting the JSON request, see [Advanced query options](advanced-queries.md).

## 5. Save or send the query

At the bottom of the dialog, choose one of the two actions:

![Dialog footer with Create query and Save and Run Query](/img/screenshots/tutorials/walkthrough/platform-usage/queries/7_save_buttons.png)

| Button | What happens |
| --- | --- |
| **Create query** | Saves the query as a **Draft**. The query is not executed and clinics are not contacted. |
| **Save and Run Query** | Saves the query and sends it to all connected clinics. The status changes to **Pending**. |

If a condition is incomplete or invalid, both buttons are disabled and the message *Complete the query or remove the invalid combination before saving* is shown. Check each condition card and temporal relationship for empty fields.

When you want to edit an already saved query, you can do it from the Query Builder part of the show query. The change is saved as a new version. Earlier results stay with the earlier version.

## 6. Read the result

Open a query from the list to view its detail page. The **Overview** tab shows the status, the result, and the query in words.

![Query detail page, Overview tab, showing status, result and the query text](/img/screenshots/tutorials/walkthrough/platform-usage/queries/9_query_detail_overview.png)

The result is a rounded patient count across all clinics that replied. A result of `0` can mean that no clinic had enough matching patients to report.

## 7. Versions and statistics

- **Versions:** after you edit and send a query, a **Versions** tab appears. It lists earlier versions, with their conditions and results. Earlier versions are read-only.

![Versions tab listing earlier versions of the query](/img/screenshots/tutorials/walkthrough/platform-usage/queries/10_versions_tab.png)

- **Statistics:** select **Request Statistics** in the header of the detail page, once the query has been sent. A **Statistics request** badge and the **Statistics** tab then appear. Statistics is a separate request, so results are only available from clinics that accept that request.

![Statistics tab with the Request Statistics button and a cross-clinic comparison](/img/screenshots/tutorials/walkthrough/platform-usage/queries/11_statistics_tab.png)

## Common messages

| Message | What to do |
| --- | --- |
| *Query has more than N conditions* | Remove conditions or split the query into two queries. |
| *Query has more than N temporal relations* | Remove some temporal relationships. |
| *Query is nested deeper than N levels* | Flatten some groups. |
| *Permission denied* | Ask the clinic's data access manager to check your permissions for the cohorts. |
| *Query was rejected by privacy measures* | The matching group is too small to report. Broaden the conditions. |
| Status stays **Pending** | Some clinics may be offline. Try again later. |

## Next steps

- [Advanced query options](advanced-queries.md): advanced filters, temporal relationships, and JSON preview.
- [Condition reference](condition-reference.md): what each operator, value mode, and aggregation does, with examples.
- [Use found data for federated data analysis](../../create-fl-project.md): turn the cohort into a project.
- [Walkthrough: Create a Query](../../../tutorials/walkthroughs/wt-query.md): the privacy rules behind counts and statistics.
