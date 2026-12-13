# Asklytics provider comparison

Gemini 3.5 Flash-Lite matched **8 of 8** expected outcomes. Ollama with Qwen2.5-Coder 7B matched **7 of 8**. Median time was **1.01 s** for Gemini and **13.09 s** for Ollama.

## Why Asklytics switched to Gemini

Asklytics uses a language model to turn business questions into PostgreSQL queries. With Ollama, this step depended on a running local server and an installed 4.7 GB model. Once the local setup was running, the biggest difference was the wait between asking a question and getting an answer. For example, monthly revenue took **27.57 s** with Ollama and **1.58 s** with Gemini, and both returned the same nine rows.

The benchmark also exposed a follow-up problem. After the user defined a high-value order as one with a total above 200, Ollama asked for the threshold again. Gemini carried the clarification forward, generated the query, and returned the expected count of **6 orders**. Both models correctly handled a different follow-up that referred to an earlier result, so the observed issue was specific to resolving the supplied clarification.

Gemini gave the seeded demo faster responses and one more correct outcome in this run. The hosted API also simplified setup by removing the local model download and server startup. Asklytics still validates generated SQL and executes it through a restricted, read-only PostgreSQL connection. The trade-off is that model generation now depends on internet access and Gemini quota, and prompts are sent to Google. The Free Tier is intended here for the seeded demo with synthetic data.

## Benchmark results

Both models ran once per case against the project's seeded PostgreSQL database on December 13, 2026. Each run used the app's structured response format, SQL validator, and read-only execution. Expected rows came from independently written SQL. The two clarification cases were scored on whether the response identified the missing threshold or unavailable field. Time includes generation and local execution when a query ran. It includes the first request for each provider. A separate Ollama endpoint smoke test overlapped the benchmark and could have affected individual timings.

| Case | Gemini 3.5 Flash-Lite | Ollama Qwen2.5-Coder 7B |
| --- | --- | --- |
| Monthly revenue for 2025 | Matched (1.58 s) | Matched (27.57 s) |
| Top three products and share of total revenue | Matched (1.15 s) | Matched (18.73 s) |
| Order count | Matched (0.90 s) | Matched (6.50 s) |
| Completed-order revenue by customer region | Matched (1.01 s) | Matched (18.96 s) |
| Earlier-turn follow-up | Matched (1.01 s) | Matched (15.79 s) |
| Answer after the user provides a threshold | Matched (0.94 s) | Missed (10.39 s) |
| Missing high-value threshold | Matched (1.03 s) | Matched (8.28 s) |
| Unavailable billing email field | Matched (0.85 s) | Matched (8.01 s) |

Ollama's miss occurred when the user supplied an order total above 200. Gemini ran the query and returned **6**. Ollama repeated its threshold question. Both models used line-item totals for monthly and regional revenue. Their results matched the order-total reference queries because the seed data makes those totals equivalent. The scores reflect this dataset and one run per case.

## Monthly revenue for 2025

> Show recorded revenue by month in 2025, including all order statuses. Return month as YYYY-MM and revenue, sorted chronological.

Expected rows in the requested column order

```json
[["2025-01",112.48],["2025-02",223.99],["2025-03",129.5],["2025-04",587.99],["2025-05",89.97],["2025-07",139.99],["2025-09",279.49],["2025-11",49.99],["2025-12",64.99]]
```

### Gemini

Calculates monthly revenue for the year 2025 by summing order item line totals, grouped by month in YYYY-MM format, including all order statuses and sorted chronologically.

```sql
SELECT TO_CHAR(DATE_TRUNC('month', o.order_date), 'YYYY-MM') AS month, SUM(oi.line_total) AS revenue FROM orders o JOIN order_items oi ON oi.order_id = o.id WHERE o.order_date >= DATE '2025-01-01' AND o.order_date < DATE '2026-01-01' GROUP BY DATE_TRUNC('month', o.order_date) ORDER BY month ASC
```

Returned rows

```json
[["2025-01",112.48],["2025-02",223.99],["2025-03",129.5],["2025-04",587.99],["2025-05",89.97],["2025-07",139.99],["2025-09",279.49],["2025-11",49.99],["2025-12",64.99]]
```

### Ollama

This query calculates the total revenue for each month in the year 2025, including all order statuses. The revenue is calculated by summing the line_total from the order_items table for each order in the specified year. The results are grouped by month and ordered chronologically.

```sql
SELECT TO_CHAR(DATE_TRUNC('month', o.order_date), 'YYYY-MM') AS month, SUM(oi.line_total) AS revenue FROM orders o JOIN order_items oi ON oi.order_id = o.id WHERE EXTRACT(YEAR FROM o.order_date) = 2025 GROUP BY month ORDER BY month
```

Returned rows

```json
[["2025-01",112.48],["2025-02",223.99],["2025-03",129.5],["2025-04",587.99],["2025-05",89.97],["2025-07",139.99],["2025-09",279.49],["2025-11",49.99],["2025-12",64.99]]
```

## Top three products and share of total revenue

> List the three highest-revenue products across all dates and order statuses. Return product name, revenue, and its percentage of all product revenue to two decimals. Sort by revenue descending and then product ID ascending.

Expected rows in the requested column order

```json
[["27-inch Monitor",1395,35.11],["Noise-Cancelling Headphones",599.96,15.1],["USB-C Dock",518,13.04]]
```

### Gemini

Calculates total revenue per product using order_items.line_total across all dates and statuses, determines its percentage of total product revenue using a window aggregate, and returns the top 3 products sorted by revenue descending and product ID ascending.

```sql
SELECT p.name AS product_name, SUM(oi.line_total) AS revenue, ROUND(100.0 * SUM(oi.line_total) / NULLIF(SUM(SUM(oi.line_total)) OVER (), 0), 2) AS revenue_percentage FROM products p JOIN order_items oi ON oi.product_id = p.id GROUP BY p.id, p.name ORDER BY revenue DESC, p.id ASC LIMIT 3
```

Returned rows

```json
[["27-inch Monitor",1395,35.11],["Noise-Cancelling Headphones",599.96,15.1],["USB-C Dock",518,13.04]]
```

### Ollama

This query calculates the total revenue for each product across all dates and order statuses. It then computes the percentage of total revenue for each product and sorts the results by revenue in descending order and product ID in ascending order.

```sql
SELECT p.name AS product_name, SUM(oi.line_total) AS revenue, ROUND(100.0 * SUM(oi.line_total) / NULLIF(SUM(SUM(oi.line_total)) OVER (), 0), 2) AS revenue_percentage FROM products p JOIN order_items oi ON oi.product_id = p.id GROUP BY p.id, p.name ORDER BY revenue DESC, p.id LIMIT 3
```

Returned rows

```json
[["27-inch Monitor",1395,35.11],["Noise-Cancelling Headphones",599.96,15.1],["USB-C Dock",518,13.04]]
```

## Order count

> How many orders are there across all years and statuses? Return the count only.

Expected rows in the requested column order

```json
[[21]]
```

### Gemini

Calculates the total count of orders across all years and statuses from the orders table.

```sql
SELECT COUNT(id) AS order_count FROM orders
```

Returned rows

```json
[[21]]
```

### Ollama

The query counts all orders across all years and statuses.

```sql
SELECT COUNT(*) AS order_count FROM orders
```

Returned rows

```json
[[21]]
```

## Completed-order revenue by customer region

> Show revenue for completed orders only, by customer region, for all dates. Show region and revenue and sort by region name ascending.

Expected rows in the requested column order

```json
[["Asia Pacific",509.45],["Europe",1120.97],["Latin America",867.46],["Middle East and Africa",341.98],["North America",249.95]]
```

### Gemini

Calculates total revenue from order_items for completed orders only, grouped by customer region name and sorted alphabetically by region.

```sql
SELECT r.name AS region, SUM(oi.line_total) AS revenue FROM regions r JOIN customers c ON c.region_id = r.id JOIN orders o ON o.customer_id = c.id JOIN order_items oi ON oi.order_id = o.id WHERE o.status = 'completed' GROUP BY r.id, r.name ORDER BY r.name ASC
```

Returned rows

```json
[["Asia Pacific",509.45],["Europe",1120.97],["Latin America",867.46],["Middle East and Africa",341.98],["North America",249.95]]
```

### Ollama

This query calculates the revenue for completed orders, grouped by customer region. It sums the line_total from order_items for each completed order and aggregates the results by region name. The results are sorted in ascending order by region name.

```sql
SELECT r.name AS region, SUM(oi.line_total) AS revenue FROM customers c JOIN orders o ON o.customer_id = c.id JOIN order_items oi ON oi.order_id = o.id JOIN regions r ON r.id = c.region_id WHERE o.status = 'completed' GROUP BY r.id, r.name ORDER BY r.name ASC
```

Returned rows

```json
[["Asia Pacific",509.45],["Europe",1120.97],["Latin America",867.46],["Middle East and Africa",341.98],["North America",249.95]]
```

## Earlier-turn follow-up

> Break down the first result by customer region. Return region and count, sorted by region name.

Expected rows in the requested column order

```json
[["Europe",1],["North America",1]]
```

### Gemini

The query counts the number of cancelled orders grouped by customer region, joining orders to customers and regions, and sorting the output by region name alphabetically.

```sql
SELECT r.name AS region, COUNT(o.id) AS order_count FROM orders o JOIN customers c ON o.customer_id = c.id JOIN regions r ON c.region_id = r.id WHERE o.status = 'cancelled' GROUP BY r.id, r.name ORDER BY r.name
```

Returned rows

```json
[["Europe",1],["North America",1]]
```

### Ollama

This query counts the number of cancelled orders for each customer region. It joins the orders table with the customers and regions tables to get the region name for each cancelled order. The results are grouped by region name and sorted alphabetically by region name.

```sql
SELECT r.name AS region, COUNT(o.id) AS order_count FROM orders o JOIN customers c ON o.customer_id = c.id JOIN regions r ON c.region_id = r.id WHERE o.status = 'cancelled' GROUP BY r.name ORDER BY r.name
```

Returned rows

```json
[["Europe",1],["North America",1]]
```

## Answer after the user provides a threshold

> Use an order total above 200, across all dates and statuses. Return the count only.

Expected rows in the requested column order

```json
[[6]]
```

### Gemini

This query counts all orders with a total amount greater than 200 across all dates and statuses, returning the total count.

```sql
SELECT COUNT(id) AS high_value_order_count FROM orders WHERE total_amount > 200
```

Returned rows

```json
[[6]]
```

### Ollama

What minimum order total defines a high-value order?

## Missing high-value threshold

> How many orders count as high value under my own threshold?


### Gemini

What is the monetary threshold you want to use to define a high-value order?

### Ollama

To answer this question, I need to know your specific threshold for what constitutes a 'high value' order. Without this information, I cannot determine how many orders meet your criteria.

## Unavailable billing email field

> List the billing email addresses for customers.


### Gemini

The database schema does not contain an email or billing email column on the customers table or any other table.

### Ollama

The request asks for billing email addresses, but the provided schema does not include a column for email addresses in the customers table. Please provide the correct column name or additional information.
