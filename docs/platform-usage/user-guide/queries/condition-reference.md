---
title: Condition reference
sidebar_position: 7
---

# Condition reference

This page explains what each part of a condition does. Use it as a lookup. For the step-by-step flow, see [Create a query](create-a-query.md) and [Advanced query options](advanced-queries.md).

## Parts of a condition

A condition has a main row that is always visible, and an **Advanced filters** section that you open below it. Parts marked **Yes** under *Advanced filter* are only shown after you select **Advanced filters** under the condition. Select **Hide advanced filters** to collapse them again.

| Part | Advanced filter | Required | What it decides |
| --- | --- | --- | --- |
| **Variable** | No | Yes | Which concept is checked. |
| **Operator** | No | Yes | How the recorded value is compared. |
| **Value** | No | Depends on the operator | The value to compare with. Disabled for **Exists**, **Does not exist**, and **Has changed**. |
| **Data type** | No | Filled in automatically (read-only) | The data type of the selected variable, for example `DataType (FLOAT)`. You cannot edit it, and it stays empty until you select a variable. It decides which operators and values are offered. Hover over it to see the variable's ontology. |
| **Datatype hint** | No | No (default *Unset*) | How to read the value when it is stored as text: **Unset**, **String**, **Integer**, **Float**, or **Boolean**. See [Datatype hint](#datatype-hint). |
| **Value mode** | Yes | No (default *Absolute*) | Whether the recorded value or the change between readings is checked. See [Value mode](advanced-queries.md#2-value-mode). |
| **Time filter** | Yes | No (default *Anytime*) | Which dates are considered. See [Time filter](advanced-queries.md#1-time-filter). |
| **Time aggregation** | Yes | No (default *None*) | Which events of the variable are used. See [Aggregation](advanced-queries.md#3-aggregation-time-aggregation-and-value-aggregation). |
| **Value aggregation** | Yes | No (default *Any*) | Whether one value or the average of several values is compared. See [Aggregation](advanced-queries.md#3-aggregation-time-aggregation-and-value-aggregation). |
| **At least / At most** | Yes | No | How many matching events a patient must have. See [Occurrences](advanced-queries.md#4-occurrences-at-least--at-most). |

## Variables and data types

A variable is an ontology concept together with a data type. When you pick a variable, the read-only **Data type** field next to **Value** shows its type. The data type decides which operators are offered and which kind of value you can enter. For categorical and boolean variables, you choose the value from a list.

| Data type | Holds | Operators offered |
| --- | --- | --- |
| Integer | Whole numbers | Numeric comparisons, In, Not in, Exists, changes |
| Float | Decimal numbers | Numeric comparisons, In, Not in, Exists, changes |
| String | Text | All text operators, numeric comparisons, In, Not in, Exists, changes |
| Categorical | Text from a fixed set of categories | Text operators, In, Not in, Exists, changes |
| Boolean | `true` or `false` | Equals, Not equal, Exists, changes |
| Date | A calendar date | Equals, Not equal, Before, On or before, After, On or after, Exists, changes |

## Datatype hint

The **Data type** is fixed by the variable. The **Datatype hint** is an optional setting you choose yourself. It tells the query how to read the value when it is stored as text but the comparison should be numeric or boolean. For example, a text variable that holds `70` as text can be compared with **Greater than** if you set the hint to **Integer**.

| Hint | Effect |
| --- | --- |
| **Unset** (default) | The value is read according to the variable's data type. |
| **Integer** | Numeric text is converted to a whole number before numeric operators compare it. |
| **Float** | Numeric text is converted to a decimal number before numeric operators compare it. |
| **String** | The value you enter is kept as text. |
| **Boolean** | The value you enter is kept as a yes/no value. |

Notes:

- The numeric conversion only applies to numeric comparison operators (**Equals**, **Not equal**, **Greater than**, **Less than**, and their *or equal* forms). Rows that cannot be read as a number never match.
- Leave the hint on **Unset** when the variable already has the right type. A number or decimal variable needs no hint.
- With the **Delta** value mode, numbers are read as decimals unless you set **Integer**.

## Operators

Operators with *Value* set to *Yes* need a value. The change operators also need the **Delta** value mode (see [Value mode](advanced-queries.md#2-value-mode)).

| Operator | Matches when | Value | Example |
| --- | --- | --- | --- |
| **Equals** | The recorded value is exactly the value entered. Text comparison is case-sensitive. | Yes | Diagnosis equals `E11` |
| **Not equal** | The recorded value differs from the value entered. | Yes | Sex not equal `male` |
| **Greater than** / **Greater than or equal** | The number is above (or equal to) the value. Dates: after (or on) the date. | Yes | Age greater than or equal to `40` |
| **Less than** / **Less than or equal** | The number is below (or equal to) the value. Dates: before (or on) the date. | Yes | HbA1c less than `6.5` |
| **In** / **Not in** | The value is one of (or none of) the comma-separated values. | Yes, comma-separated | Diagnosis in `E10, E11` |
| **Contains** | The text contains the value. Case-insensitive. | Yes | Medication contains `insulin` |
| **Starts with** | The text starts with the value. Case-insensitive. | Yes | Diagnosis starts with `N18` |
| **Ends with** | The text ends with the value. Case-insensitive. | Yes | Note ends with `review` |
| **Matches regex** | The text matches a regular expression in PostgreSQL syntax. Case-sensitive. Invalid expressions are rejected. | Yes | Code matches `^E1[01]` |
| **Exists** | The variable has a value for the patient. | No | Age exists |
| **Does not exist** | The patient has a record for the variable with an empty value. Patients with no record for the variable are not matched. | No | Smoking status does not exist |
| **Has changed** | A reading differs from the previous reading. | No, needs Delta | Medication has changed |
| **Changed from** | The previous reading equals the value and the reading changed. | Yes, needs Delta | Status changed from `active` |
| **Changed to** | The reading equals the value and it changed from the previous reading. | Yes, needs Delta | Status changed to `inactive` |

Notes:

- For text variables that contain numbers, a number entered as the value is compared as a number, for example `10` is greater than `9`.
- **Starts with**, **Ends with**, and **Contains** treat `%` and `_` as normal characters.
- Dates are entered as `YYYY-MM-DD`.

### Entering values

| Type | Format | Example |
| --- | --- | --- |
| Integer | Whole number, no thousands separator | `42` |
| Float | Decimal with a dot, no units | `7.5` (not `7,5`) |
| String / Categorical | Text, exactly as stored | `E11` |
| Boolean | `true` or `false` | `true` |
| Date | `YYYY-MM-DD` | `2025-01-31` |

## Advanced filters, groups, and temporal relations

- For **Time filter**, **Value mode** (Absolute / Delta), **Aggregation** (Time & Value aggregation), **Occurrences** (At least / At most), and **Temporal relationships**, see [Advanced query options](advanced-queries.md).
- For combining conditions with **AND** / **OR** groups, see [Group conditions with AND and OR](create-a-query.md#4-group-conditions-with-and-and-or).

## Combinations that are rejected

The query is rejected when it contains one of these combinations.

| Combination | Why |
| --- | --- |
| A change operator without Delta | Changes need two readings to compare. |
| A change operator with a time aggregation or Average | Not supported. |
| Average with Delta | Average requires Absolute. |
| Within a time window (no count) with a value aggregation other than Average | Without a count, the window always averages the readings. Value aggregation is set to Average automatically. |
| Within a time window with At least or At most, together with Average | Counts do not use the average. Value aggregation is set to Any automatically. |
| Text operators on numbers, dates, or booleans | Text operators need a text variable. |
| An interval of zero or less, or longer than 200 years | Intervals must be positive and within range. |
| At least greater than At most | The bounds cannot be satisfied. |

## Which condition answers which question

| Question | Condition |
| --- | --- |
| Patients with a diagnosis | Diagnosis, **Equals** or **Starts with** |
| Patients who have an age recorded | Age, **Exists** |
| Patients aged 40 or older | Age, **Greater than or equal** `40` |
| Patients whose HbA1c rose by at least 1 | HbA1c, **Greater than or equal** `1`, Value mode **Delta** |
| Patients whose HbA1c rose by at least 1 within 6 months | HbA1c, **Greater than or equal** `1`, Value mode **Delta within a time window** (6 months) |
| Patients whose status changed to `active` | Status, **Changed to** `active`, Value mode **Delta** |
| Patients who never had a given diagnosis | Diagnosis, **At most** `0` |
| Patients whose first blood pressure reading is above 140 | Systolic blood pressure, **Greater than** `140`, Time aggregation **First** |
| Patients whose average glucose is above 180 | Glucose, **Greater than** `180`, Value aggregation **Average** |
| Patients with at least 3 readings above 140 within 30 days | Systolic blood pressure, **Greater than** `140`, Time aggregation **Within a time window**, **At least** `3` times (30 days) |
| A high HbA1c followed by high glucose within 2 weeks | Two conditions in an AND group, with a temporal relation **In the following** (2 weeks) |
