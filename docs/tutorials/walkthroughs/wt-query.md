---
id: wt-query
title: "3. Walkthrough: Create a Query"
sidebar_position: 30
---

# Walkthrough: Create a Query on the Global Server

A **Query** defines which cohort data should be counted or inspected across connected clinic nodes. In the %%DEPLOYED_PRODUCT_NAME%% network,
queries are created on the **global frontend**. They are then evaluated by participating local
clinic nodes according to their local permissions, cohort schemas, and privacy settings.

A query does **not** directly access raw patient data on the global server. Instead, it describes a reusable condition
over schema-defined fields. Each local clinic evaluates the query locally and returns only privacy-filtered aggregate
results.

Typical query examples are:

- “How many patients have an age value?”
- “How many patients have a value greater than 300 for a selected numeric field?”
- “How many patients match condition A and condition B?”
- “Which clinics can provide statistics for patients matching this query?”

Queries are useful before starting federated analysis or training because they help estimate whether enough data exists
across clinics without exposing raw patient-level records.

---

## Concepts

Before creating a query, it is useful to understand how queries are represented in FL-Net.

| Concept                | Meaning                                                                                                                    |
|------------------------|----------------------------------------------------------------------------------------------------------------------------|
| **Query**              | A reusable global definition of a condition over one or more schema fields                                                 |
| **Ontology node**      | The biomedical concept being queried, for example age, diagnosis, medication, or a laboratory value                        |
| **Datatype node**      | The technical value type and allowed operators for the selected concept, for example number, text, boolean, or categorical |
| **Condition**          | One check on a variable: a variable, an operator, and usually a value                                                      |
| **Group**              | Conditions combined with **AND** (match all) or **OR** (match any). Groups can be nested                                   |
| **Operator**           | How the value is compared, for example `Exists`, `Greater than`, `Equals`, or `Contains`                                   |
| **Query result**       | A privacy-filtered aggregate count returned by local clinic nodes                                                          |
| **Statistics request** | A request for aggregated property profiles from clinics for the cohort subset matching the query                           |

A query is therefore not written against local database columns directly. It is written against the shared semantic
schema. This allows different clinics to use different local source systems while still answering the same global query
consistently.

---

## Privacy Model for Queries and Statistics

Queries and statistics are privacy-sensitive because even aggregate counts can leak information if they are too exact,
too small, or repeatedly requested.

FL-Net therefore applies local privacy protection before query and statistics results leave a clinic node. The global
server receives only modified, privacy-filtered results.

### Query Count Privacy

For query counts, the local clinic modifies counts before returning them.

The default behavior is:

| Rule                              | Effect                                                                                |
|-----------------------------------|---------------------------------------------------------------------------------------|
| Count below the minimum threshold | Returned as `0`                                                                       |
| Count above the threshold         | Rounded upward                                                                        |
| Configurable minimum count        | The clinic can define the minimum count locally                                       |
| Local enforcement                 | The privacy check is applied inside the local clinic node before a result is returned |

By default, the minimum query count is `100`. This means that if a query matches fewer than `100` patients at a clinic,
the result is returned as `0`.

Counts above the threshold are rounded upward. For example, a count such as `123` may be returned as `130` or `200`,
depending on the configured rounding policy and magnitude of the value.

This protects against small-group disclosure and reduces the precision of returned counts.

### Statistics Privacy

Statistics responses are also sanitized locally before they are returned.

The default statistics privacy behavior includes:

| Rule                   | Default behavior                                                     |
|------------------------|----------------------------------------------------------------------|
| Minimum subjects       | Statistics are suppressed if the matching patient group is too small |
| Count rounding         | Counts are rounded upward                                            |
| Unique-value rounding  | Unique-value counts are rounded upward                               |
| Minimum category count | Rare categories are removed                                          |
| Numeric precision      | Numeric values are rounded, for example to one decimal place         |
| Extreme values         | Minimum and maximum values are removed by default                    |
| Local identifiers      | Cohort and patient IDs are removed by default                        |

This means that statistics are intended for cohort-level and cross-clinic comparison, not for reconstructing individual
patient records.

### Why This Uses Thresholding and Rounding Instead of Differential Privacy

The current design uses deterministic privacy rules such as minimum thresholds, rounding, category suppression, and
removal of extreme values rather than differential privacy.

This is intentional.

Differential privacy can be useful in many settings, but it is difficult to apply safely in an interactive federated
system when users can submit repeated or related queries. If a user can query often enough, compare overlapping query
results, or repeatedly request statistics with slightly changed conditions, noisy answers can still be combined to
approximate the real number. Strong differential privacy would require a strict privacy budget, careful accounting
across all queries, user-level controls, and limits on repeated requests.

FL-Net instead applies conservative local safeguards that are easier to reason about operationally:

- very small groups are suppressed,
- counts are rounded upward,
- rare categories are removed,
- exact extremes are removed,
- local patient identifiers are not returned,
- each clinic enforces its own policy before data leaves the local node.

This does not make aggregate querying risk-free, but it provides a practical and auditable privacy layer for exploratory
cohort discovery and statistics requests.

:::warning
Query and statistics results should be interpreted as privacy-filtered aggregates, not exact database counts. A result
may be rounded, suppressed, or partially removed according to the local clinic privacy configuration.
:::

---

## Step 1 — Open the Query Workspace

Navigate to the **global server frontend** and log in with your global server account.

Open **Find Data** in the global navigation. This opens the **Query workspace**, where you can create, review, and
manage reusable queries across connected clinics.

The query overview lists existing queries with their name, description, query string, update time, status, and result.
The status is **Draft**, **Pending**, **Finished**, or **Failed**. The result is the privacy-filtered patient count
and shows `—` until clinics have replied.

![Query workspace listing queries with their status and result](/img/screenshots/tutorials/walkthrough/platform-usage/queries/1_find_data_list.png "Query workspace")

Use **Add Query** to create a new query.

:::note
Queries are created on the global server, but they are evaluated by local clinic nodes. The global server stores the
query definition and coordinates requests; it does not directly inspect raw local patient data.
:::

:::tip[Take-home message]
A query is a reusable semantic filter. It asks clinics for privacy-filtered aggregate information about patients
matching the selected schema-based conditions.
:::

---

## Step 2 — Create a New Query

Click **Add Query** to open the **Query Detail** dialog.

Enter a name and a description for the query. Both are required. Then use the **Query Builder** to define the condition.

![Query Detail dialog with name, description, and an empty condition](/img/screenshots/tutorials/walkthrough/platform-usage/queries/2_add_query_dialog.png "Add query dialog")

Each condition consists of five fields:

| Field         | Description                                                                                              |
|---------------|----------------------------------------------------------------------------------------------------------|
| **Variable**  | The schema field to query. This is based on an ontology node and its linked datatype node.               |
| **Operator**  | How the value is compared. The available operators depend on the data type of the variable.              |
| **Value**     | The value to compare with. It is disabled for operators that need no value, such as **Exists**.          |
| **Data type** | Read-only. Shows the data type of the selected variable, for example `DataType (FLOAT)`.                 |
| **Datatype hint** | Optional and editable: **Unset**, **String**, **Integer**, **Float**, or **Boolean**. Use it when a value is stored as text but should be compared as a number or boolean. Leave it on **Unset** otherwise. |

![Condition with variable, operator, value and data type filled in](/img/screenshots/tutorials/walkthrough/platform-usage/queries/3_condition_card.png "Condition")

For example, selecting the **Body mass index (BMI)** variable, the operator **Greater than (>)**, and the value `25`
creates a query that counts patients whose BMI is above 25. Selecting a variable such as **Age** with the operator
**Exists** counts patients for whom an age value is available.

The operator list is data-type-aware. Numeric variables may support comparison operators such as greater than or less
than. Text variables may support operators such as contains or starts with. Boolean variables support true/false-style
checks. This prevents users from building invalid conditions for a given data type.

To build more complex logic, use the buttons in the group header:

- **Condition** adds another condition to the group.
- **Group** adds a nested group.
- **Temporal relationship** links two conditions in the group in time, for example "in the following 2 weeks".

A group combines its conditions with **AND** (match all) or **OR** (match any). Under each condition, **Advanced
filters** lets you refine how its values are read, for example by time period or by change over time. See
[Create a query](../../platform-usage/user-guide/queries/create-a-query.md) for every option and
the [Condition reference](../../platform-usage/user-guide/queries/condition-reference.md) for what each one does.

When the query is ready, click **Create query** to save it as a draft, or **Save and Run Query** to save it and
immediately send it to the clinics. Both buttons are disabled while a condition is incomplete.

:::note
The query builder works on semantic schema fields, not raw CSV column names. This is important because each clinic may
map local source columns differently, while the query still targets the same ontology-backed schema concept.
:::

:::tip[Take-home message]
Select the clinical concept first, then select the operator. The available operators are derived from the data type of
the selected variable, which is shown in the read-only **Data type** field. Only change the editable **Datatype hint**
when a text value should be compared as a number or boolean.
:::

---

## Step 3 — Review and Run the Query

After saving the query, the query detail page opens.

The **Overview** tab shows the query name and description, its status, the creation time, the current result, the time
of the latest statistics request, and the query as a list of conditions. In the example, the query matches patients
with a body mass index above 25 and an age group of 30-40. **Match all** means that every condition must be true.

![Query detail page, Overview tab, with status, result and conditions](/img/screenshots/tutorials/walkthrough/platform-usage/queries/9_query_detail_overview.png "Query detail")

The query detail page contains multiple views:

| Tab               | Purpose                                                                                       |
|-------------------|-----------------------------------------------------------------------------------------------|
| **Overview**      | Shows the saved query, current result, and conditions                                         |
| **Query Builder** | Allows reviewing or refining the query definition                                             |
| **Versions**      | Appears once earlier versions exist. Lists them with their conditions and results, read-only  |
| **Statistics**    | Appears after statistics were requested. Shows responses for the cohort subset matching it    |

Editing a query that was already sent saves a new version. Earlier results stay with the version that produced them.

Click **Request Statistics** in the page header when you want to ask connected clinics for aggregate statistics about
the patients matching this query.

![Request Statistics button in the header of the query detail page](/img/screenshots/tutorials/walkthrough/platform-usage/queries/11_statistics_tab.png "Request Statistics")

:::note
The displayed query result is a privacy-filtered aggregate. It may be rounded or suppressed by the local clinic privacy
policy.
:::

:::tip[Take-home message]
The query detail page is where you verify that the query expresses the intended clinical condition before requesting
statistics or using it in later workflows.
:::

---

## Step 4 — Request Cross-Clinic Statistics

Click **Request Statistics** in the header of the query detail page. A **Statistics request** badge and the
**Statistics** tab then appear.

The statistics view initially shows that the request exists, but no clinic responses are available yet. This means the
global server has created or sent the request, but the local clinic responses have not been received or processed yet.

![Request statistics](/img/screenshots/tutorials/walkthrough/query/4_request_statistics.png "Request statistics")

Once clinics respond, the statistics page shows a cross-clinic property comparison.

![Statistics details](/img/screenshots/tutorials/walkthrough/query/4_statistics_details.png "Statistics details")

The statistics view summarizes the available aggregate profiles for the patients matching the query. It can show how
many clinics responded, how many properties were returned, and a comparison of property distributions across clinics.

Use this view to understand whether the queried cohort subset is suitable for downstream analysis or federated training.

For example, you can inspect:

| Question                                  | Why it matters                                                    |
|-------------------------------------------|-------------------------------------------------------------------|
| How many clinics responded?               | Shows whether the query is available across multiple local nodes  |
| How many properties are available?        | Indicates how much schema coverage exists for the query result    |
| Are distributions similar across clinics? | Helps identify data heterogeneity before federated analysis       |
| Are some fields missing or sparse?        | Helps decide whether the query or schema mapping needs refinement |
| Are returned values privacy-filtered?     | Reminds users that statistics are approximate and sanitized       |

:::note
Statistics are computed locally at each clinic and sanitized before being returned to the global server. The global
server receives aggregate profiles, not raw patient tables.
:::

:::warning
Statistics responses may omit properties or categories if the matching subject count is too small. Numeric extremes may
also be removed, and counts may be rounded. This is expected behavior and part of the privacy protection.
:::

:::tip[Take-home message]
Use statistics requests to assess cohort suitability before running federated learning. They help reveal cross-clinic
coverage and heterogeneity without exposing raw local data.
:::

---

## Summary

In this walkthrough, you created and reviewed a query on the global server.

The workflow followed these steps:

1. Open the global **Find Data** / query workspace.
2. Create a semantic query with conditions on ontology-backed variables, grouped with AND or OR.
3. Review the saved query and its privacy-filtered result.
4. Request cross-clinic statistics for the matching cohort subset.
5. Inspect the returned aggregate statistics.

The key idea is that queries are defined globally but executed locally. Clinics evaluate the query against their own
harmonized cohort data and return only privacy-filtered aggregate results. This allows FL-Net to support cohort
discovery and feasibility analysis while keeping raw patient data inside the local clinic nodes.