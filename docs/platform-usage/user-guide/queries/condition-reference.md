---
title: Condition reference
sidebar_position: 6
---

# Condition reference

This page explains what each part of a condition does. Use it as a lookup. For the step-by-step flow, see [Create a query](create-a-query.md).

## Parts of a condition

A condition has a main row that is always visible, and an **Advanced filters** section that you open below it. Parts marked *Advanced filters* are only shown after you select **Advanced filters** under the condition. Select **Hide advanced filters** to collapse them again.

| Part | Where | Required | What it decides |
| --- | --- | --- | --- |
| **Variable** | Main row | Yes | Which concept is checked. |
| **Operator** | Main row | Yes | How the recorded value is compared. |
| **Value** | Main row | Depends on the operator | The value to compare with. Disabled for **Exists**, **Does not exist**, and **Has changed**. |
| **Data type** | Main row (read-only) | Filled in automatically | The data type of the selected variable, for example `DataType (FLOAT)`. You cannot edit it, and it stays empty until you select a variable. It decides which operators and values are offered. Hover over it to see the variable's ontology. |
| **Datatype hint** | Main row (editable) | No (default *Unset*) | How to read the value when it is stored as text: **Unset**, **String**, **Integer**, **Float**, or **Boolean**. See [Datatype hint](#datatype-hint). |
| **Value mode** | Advanced filters | No (default *Absolute*) | Whether the recorded value or the change between readings is checked. |
| **Time filter** | Advanced filters | No (default *Anytime*) | Which dates are considered. |
| **Time aggregation** | Advanced filters | No (default *None*) | Which events of the variable are used. |
| **Value aggregation** | Advanced filters | No (default *Any*) | Whether one value or the average of several values is compared. |
| **At least / At most** | Advanced filters | No | How many matching events a patient must have. See [Occurrences](#occurrences). |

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

Operators with *Value* set to *Yes* need a value. The change operators also need the **Delta** value mode (see [Value mode](#value-mode)).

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

## Value mode

| Mode | What is compared |
| --- | --- |
| **Absolute** | Each recorded value. This is the default. |
| **Delta** | The difference between each reading and the previous reading of the same variable, in visit-date order. The first reading has no previous reading and is skipped. Example: *Delta greater than or equal to `1`* matches a rise of at least 1. |
| **Delta within a time window** | Each reading compared with every earlier reading that is no more than the window older than it. A patient matches if any pair qualifies. Example: *rise of at least 1 within 6 months*. |

Rules:

- The change operators (**Has changed**, **Changed from**, **Changed to**) require Delta.
- Delta is for numeric and text-number variables. It is not available for dates or booleans.
- **Average** (value aggregation) requires Absolute.

## Time filter

Restricts which events are considered. It applies to the events of that condition only.

| Option | Effect |
| --- | --- |
| **Anytime** | No restriction. |
| **After** | Events from the start of the given date onward. The given day is included. |
| **Before** | Events before the start of the given date. The given day is excluded. |
| **Between** | Both of the above. |

Events without a visit date are excluded as soon as a time filter is set.

## Time aggregation

Chooses which of the patient's events of this variable are used. Each variable is handled separately for each patient.

| Option | Uses |
| --- | --- |
| **None** | Every matching event. |
| **First** | Only the earliest event. |
| **Last** | Only the latest event. |
| **Within a time window** | The average of the values in a sliding window. The window starts at each event and lasts for the interval you set. The average is compared with the value. Uses the Average value aggregation. |
| **Within a time window**, **At least** *N* times | Matching events inside a window, at least *N* of them. The window starts at each matching event. |
| **Within a time window**, **At most** *N* times | Matching events inside a window, at most *N* of them in every window of that variable. |

After you select **Within a time window**, set the interval, then choose **Any**, **At least**, or **At most**. **Any** uses the average. **At least** and **At most** need a number of times.

Example: *three systolic readings above 140 within any 30 days* is **Within a time window** with **At least 3 times** and a 30-day window, on *Systolic blood pressure greater than 140*.

The counting options (**At least** and **At most**) cannot use Average.

## Value aggregation

| Option | Effect |
| --- | --- |
| **Any** | A single matching value is enough. This is the default. |
| **Average** | The average of the patient's values for this variable is compared. Requires Absolute and cannot be combined with the counting options of **Within a time window**. |

## Occurrences

Counts the distinct events of this condition for each patient. In the Query Builder these are the **At least** and **At most** fields in the **Advanced filters** of a condition. A temporal relationship has its own **At least** and **At most** fields, which are described below.

| Setting | Matches patients with |
| --- | --- |
| Neither set | At least one matching event. This is the default. |
| **At least** *N* | *N* or more matching events. |
| **At most** *N* | *N* or fewer matching events. Patients with no matching events also count. |
| **At least** *N* and **At most** *M* | Between *N* and *M* matching events. |

**At most 0** is the usual way to exclude patients. Example: *Diagnosis starts with `N18`, At most 0* keeps only patients without a matching diagnosis.

## Groups and temporal relations

A **group** combines its conditions with one connector:

- **AND**: a patient must match every condition in the group.
- **OR**: a patient must match at least one condition in the group.

A **temporal relation** links two single conditions in the same group. It requires that their events occur in a certain order or time frame.

| Relationship | The second (target) event must |
| --- | --- |
| **Within** | Occur within the interval before or after the first (source) event. |
| **In the following** | Occur after the first event, and no later than the interval after it. |
| **Anytime after** | Occur after the first event, at any time later. |
| **Same time** | Be on the same calendar day (UTC). |
| **Same visit** | Belong to the same visit (same visit ID). |
| **Same group** | Come from the same import group, meaning they were imported together. |

Bounds on a relation:

- **At least** *N*: at least one first event has *N* or more matching second events.
- **At most** *M*: every first event has *M* or fewer matching second events.
- With no bounds, each first event needs at least one matching second event.

Requirements:

- Both conditions must be single conditions in the same group, not nested groups.
- Events without a visit date are not used. Same visit also needs a visit ID.

## Combinations that are rejected

The query is rejected when it contains one of these combinations.

| Combination | Why |
| --- | --- |
| A change operator without Delta | Changes need two readings to compare. |
| A change operator with a time aggregation or Average | Not supported. |
| Average with Delta | Average requires Absolute. |
| Within a time window (Any) with a value aggregation other than Average | Without a count, the window uses the average. |
| Within a time window with At least or At most, together with Average | Counts do not use the average. |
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
