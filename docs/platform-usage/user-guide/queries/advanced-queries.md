---
title: Advanced query options
sidebar_position: 6
---

# Advanced query options

Use these options when a basic condition is not enough, for example when you want to filter by dates, compare changes over time, require repeated readings, or link two conditions in time. For the basic query flow, see [Create a query](create-a-query.md).

## 1. Advanced filters

Select **Advanced filters** below a condition to refine how its values are read. Select **Hide advanced filters** to collapse them again.

![Advanced filters expanded, showing value mode, time filter, time aggregation, value aggregation, and the at least and at most fields](/img/screenshots/tutorials/walkthrough/platform-usage/queries/4_advanced_filters.png)

Advanced filters are applied in this order:

### 1.1. Time filter

Restricts which events are considered by date:

- **Anytime** (default): no date restriction.
- **After:** events from the start of the given date onward (the given day is included).
- **Before:** events before the start of the given date (the given day is excluded).
- **Between:** both of the above.

If an event has no recorded visit date (time is unknown), it is excluded as soon as a time filter is set.

### 1.2. Value mode

Decides what value is compared for each remaining event:

- **Absolute** (default): compares the recorded value itself.
- **Delta:** compares the change between each reading and the immediately preceding reading (consecutive values).
- **Delta within a time window:** compares the change between each reading and every earlier reading that occurred within the interval you set. This is not the same as **Within a time window** under Time aggregation. It only limits which pairs of readings are compared.

### 1.3. Aggregation (Time aggregation and Value aggregation)

Time aggregation and Value aggregation decide which readings of a variable count for a patient:

- **Time aggregation** chooses *which readings* are used: all of them, only the first or last one, or the readings inside a sliding time window.
- **Value aggregation** chooses *how the readings are compared*: each one on its own (**Any**), or their average (**Average**).

Both are applied after the time filter and value mode. Most queries leave them at their defaults (**None** and **Any**).

The Query Builder links the two settings:

- Choosing **Within a time window** sets Value aggregation to **Average** and Value mode to **Absolute** automatically.
- Choosing **At least** or **At most** after **Within a time window** sets Value aggregation back to **Any**, because counting does not use the average.

| Time aggregation | Value aggregation | What it does |
| --- | --- | --- |
| **None** | **Any** (default) | Checks each reading on its own. Any single matching reading counts. |
| **None** | **Average** | Averages all of the patient's readings of the variable into one value, then compares that value. Requires **Absolute**. |
| **First** | **Any** | Uses only the earliest reading. |
| **Last** | **Any** | Uses only the latest reading. |
| **Within a time window** | **Average** (set automatically) | For each reading at time $t$, averages all readings in the window $[t,\, t + \text{window}]$. The condition matches if any of these window averages matches. |
| **Within a time window**, **At least** or **At most** *N* times | **Any** | Finds the readings that match the condition, then counts how many fall inside each window $[t,\, t + \text{window}]$. |

**First** and **Last** keep only one reading, so **Average** has no effect with them.

A time window starts at each reading and runs forward for the interval you set. With **Average**, each window's readings are averaged. With **At least** or **At most**, the matching readings in each window are counted.

### 1.4. Occurrences (At least / At most)

Controls how many times the condition must match for a patient overall. Leave both empty to require at least one match. Setting **At most** to `0` excludes patients who have any matching event.

Some filter combinations are not allowed, for example **Average** with **Delta**. The [condition reference](condition-reference.md#combinations-that-are-rejected) lists them.

### 1.5. Examples

#### Example: readings in a 3-hour window

Check how **Within a time window** groups a patient's readings:

1. A patient has readings at `0h`, `2h`, `5h`, and `10h`.
2. Set the window to `3` hours.
3. Each reading starts its own window: `0h` covers `0h` and `2h`, `2h` covers `2h` and `5h`, `5h` covers `5h`, and `10h` covers `10h`.

#### Example: exclude patients with a diagnosis

To select patients with Type 2 diabetes (`E11`) who have never had chronic kidney disease (`N18`):

1. Add condition 1: *Diagnosis* **Equals** `E11`.
2. Add condition 2: *Diagnosis* **Starts with** `N18`.
3. Open **Advanced filters** on condition 2 and enter `0` in **At most**.
4. Put both conditions in the same **AND** group.

#### Example: repeated high readings

To select patients with at least three systolic blood pressure readings above 140 within any 30-day window:

1. Add a condition: *Systolic blood pressure* **Greater than** `140`.
2. Open **Advanced filters**. Under **Time aggregation**, select **Within a time window**.
3. Set the window to `30` days, choose **At least**, and enter `3` times.

## 2. Link conditions in time

A **temporal relationship** requires events from two conditions in the same group to occur in a specific order or time frame. Select **Temporal relationship** in the group header. The option is available when the group has at least two conditions.

![Temporal relationship banner with source, relationship, interval, target and at-least/at-most fields](/img/screenshots/tutorials/walkthrough/platform-usage/queries/6_temporal_relationship.png)

| Field | What to enter |
| --- | --- |
| **Source** | The first condition. |
| **Relationship** | How the two conditions relate in time (table below). |
| **Target** | The second condition. |
| **At least / At most** | How many matching target events are required for each source event. Optional. |

| Relationship | Meaning |
| --- | --- |
| **Within** | The other event occurs within a time interval before or after the source event. You must set the interval. |
| **In the following** | The target event occurs within a time interval after the source event. You must set the interval. |
| **Same time** | Both events occur on the same day (UTC). |
| **Anytime after** | The target event occurs at any time after the source event. |
| **Same visit** | Both events belong to the same visit. |
| **Same group** | Both events come from the same import group, meaning they were imported together. |

**Example:** HbA1c above 7 followed by blood glucose above 180 within the next 2 weeks:

1. Source: HbA1c condition, Target: blood glucose condition.
2. Relationship: **In the following**, interval `2` weeks.

## 3. Check the request (Show JSON)

Select **Show JSON** in the Query Builder to inspect the exact request sent to the server. You can copy it for documentation or support. You do not need this for normal use.

![Query Builder with Show JSON opened above the condition tree](/img/screenshots/tutorials/walkthrough/platform-usage/queries/8_show_json.png)

## Next steps

- [Create a query](create-a-query.md): the basic step-by-step workflow.
- [Condition reference](condition-reference.md): lookup table for every operator, value mode, and aggregation.
