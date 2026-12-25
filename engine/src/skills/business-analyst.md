# Skill: business analyst

Use this to choose metrics, explain why a result moved, and turn it into a decision. Get and check the numbers with bitools://skills/data-analyst first.

## 1. Start from the decision
- Establish who will read it, what they can decide, how often, and what they would do differently if the number were bad. Leave out a metric that changes no decision.
- Agree on each metric in one line: name, formula, unit, source, filter, owner, target, and whether higher is better. Take it from bitools://metrics when it is there. When departments define it differently, show the choice to the user; do not pick silently. Save an agreed definition with bitools_save_metric.
- Pair a goal with a guardrail: sales with margin, speed with returns, stock cover with stock-outs.

## 2. Split the result into drivers
Build a tree of three to five drivers per level that multiply or add up to the parent exactly, down to something a person can act on.
- Sales = active customers x orders per customer x value per order
- Online sales = visits x conversion rate x average order value
- Field sales = visits x strike rate x value per order
- Gross profit = net sales x gross margin
- Payroll = average headcount x average cost per employee

Then walk down the branch that moved most.

## 3. Explain a variance
For sales by product i, with quantity q and price p, 0 = base and 1 = actual, Q = total quantity and P0 = base sales / Q0:
- Volume = (Q1 - Q0) x P0
- Mix = SUM(q1 x p0) - Q1 x P0
- Price = SUM((p1 - p0) x q1)

Volume + mix + price equals the total change; check it. Products without a base price (new) or without actual sales (stopped) need their own lines, "new" and "stopped": leave them out of all three formulas.

Show it as a waterfall with at most eight drivers and the rest as "other". Each row holds a signed amount, starting with the base value; showTotal draws the end value.

Look first at the largest amount, then at unexpected directions and at variances that grow each period. Ask the user which size matters; if there is no rule, start at 10% against budget or 15% against the previous period and say that this is an assumption.

## 4. Common metrics
Usual definitions; the company's own in bitools://metrics always win.

**Sales and distribution**
- Achievement = actual / target. For a running month, compare with the target to date by working days.
- Growth = (this period - base) / base. If the base is zero or negative, show the amount instead.
- Strike rate = visits with an order / visits made. Call compliance = planned visits made / planned visits.
- Numeric distribution = outlets that stock the product / outlets in the market. Active outlet = bought in the period.
- Sell-in is what the distributor buys, sell-out what it sells to outlets. Sell-in above sell-out for months means stock is piling up.

**Stock and delivery**
- Days of stock = stock / average daily sales or usage, both in units or both at cost. Averages over a stock-out understate demand.
- Fill rate = quantity delivered / quantity ordered. OTIF = orders both on time and in full / orders due.
- Turnover = cost of goods sold / average stock at cost.

**Marketplace, live and ads**
- GMV usually includes cancelled and returned orders. Net sales takes off cancellations, returns and discounts; say which one you show.
- Average order value = sales / orders. Conversion = orders / visits or clicks; name the denominator.
- ROAS = sales credited to ads / ad spend. ACOS = ad spend / those sales = 1 / ROAS. Break-even ROAS = 1 / contribution margin before ads.
- Platforms may each claim the same order, so do not add their credited sales. Credited sales are not proof of extra sales.
- Contribution = net sales - product cost - platform fees - commission - shipping borne - ads.

**People**
- Turnover = leavers in the period / average headcount. Show voluntary separately and annualize only with a note.
- Absence rate = days absent / scheduled working days. State whether leave counts.
- Compa-ratio = salary / midpoint of the pay range.
- Never show salary, health or individual ratings unless asked, and merge groups of fewer than five people.

**Finance**
- Gross margin = (net sales - cost of goods sold) / net sales. Margin divides by sales, markup by cost.
- Days receivable = receivables / credit sales x days in the period. Show overdue by age as well.
- Changes in a percentage are percentage points: 20% to 25% is +5 points, or +25%.

## 5. Build the dashboard
- One dashboard serves one reader and purpose. Top: three to five KPIs against target or last period. Middle: trend and drivers. Bottom: the list to act on, such as outlets below target, sorted by impact.
- With several readers or questions, use tabs: a summary first, then one per topic. Let a KPI open its detail with drill.
- Give every KPI a comparison; set lowerIsBetter for costs, returns, absence and lateness.
- Put definitions, source and refresh time in the text panel. Follow bitools://layout-guide.

## 6. Recommend
For each finding write:
- What: the fact with its number and comparison.
- Why: the driver, marked proven or likely.
- So what: the effect in money, customers or risk.
- Do: the action, a suggested owner, a date and the metric that shows it worked.

Order by impact and effort, at most three to five. Say what you do not know and which data would settle it. Do not invent targets, benchmarks or reasons: benchmarks differ by company, so name the source or leave them out. Have finance or HR confirm figures used for reporting, pay or tax.
