import type { ChartType, Dashboard, Panel, PanelConfig } from "../types";

type Def = [string, ChartType, string, PanelConfig, number, number, number, number];
const KPI: PanelConfig = { column: 0, agg: "sum", padding: 4 };
const BAR: PanelConfig = { xColumn: 0, yColumn: 1, yAgg: "sum", barOrientation: "vertical", padding: 4 };
const PIE: PanelConfig = { xColumn: 0, yColumn: 1, pieMode: "donut", donutThickness: 45, padding: 4 };

function make(id: string, title: string, defs: Def[]): Dashboard {
  const panels: Panel[] = defs.map(([name, chartType, sql, config, x, y, w, h], index) => ({
    id: `${id}-p${index + 1}`,
    chartType,
    title: name,
    connectionId: "",
    database: "hris_dataset",
    sql,
    config,
    x, y, w, h,
  }));
  return { id, title, folderId: "", order: 0, panels };
}

export const TEMPLATES = [
  {
    name: "HRIS Overview",
    dashboards: [make("template-hris-overview", "HRIS Overview", [
      ["Total Employees", "kpi", "SELECT COUNT(*) AS total FROM employees", KPI, 0, 0, 3, 3],
      ["Active Employees", "kpi", "SELECT COUNT(*) AS active FROM employees WHERE employment_status = 'Active'", KPI, 3, 0, 3, 3],
      ["Terminated", "kpi", "SELECT COUNT(*) AS terminated FROM employees WHERE date_of_termination IS NOT NULL", KPI, 6, 0, 3, 3],
      ["Avg Engagement", "kpi", "SELECT ROUND(AVG(engagement_survey), 2) AS engagement FROM employees", KPI, 9, 0, 3, 3],
      ["Headcount by Department", "bar", "SELECT d.dept_name AS department, COUNT(*) AS employees FROM employees e LEFT JOIN departments d ON d.dept_id = e.dept_id GROUP BY 1 ORDER BY employees DESC", BAR, 0, 3, 8, 7],
      ["Employment Status", "pie", "SELECT COALESCE(s.status_name, e.employment_status, 'Unknown') AS status, COUNT(*) AS employees FROM employees e LEFT JOIN employment_statuses s ON s.emp_status_id = e.emp_status_id GROUP BY 1 ORDER BY employees DESC", PIE, 8, 3, 4, 7],
      ["Performance Ratings", "bar", "SELECT COALESCE(rating_label, 'Unrated') AS rating, COUNT(*) AS reviews FROM performance_reviews GROUP BY 1 ORDER BY reviews DESC", BAR, 0, 10, 6, 6],
      ["Gender Split", "pie", "SELECT COALESCE(g.gender_name, e.sex, 'Unknown') AS gender, COUNT(*) AS employees FROM employees e LEFT JOIN genders g ON g.gender_id = e.gender_id GROUP BY 1 ORDER BY employees DESC", PIE, 6, 10, 6, 6],
    ])],
  },
  {
    name: "HR Turnover & Performance",
    dashboards: [make("template-hris-turnover", "HR Turnover & Performance", [
      ["Attrition Rate (%)", "kpi", "SELECT ROUND(100.0 * COUNT(*) FILTER (WHERE date_of_termination IS NOT NULL) / NULLIF(COUNT(*),0), 1) AS attrition_pct FROM employees", KPI, 0, 0, 3, 3],
      ["Avg Tenure (years)", "kpi", "SELECT ROUND(AVG((COALESCE(date_of_termination, CURRENT_DATE) - date_of_hire))::numeric / 365.25, 1) AS avg_tenure_years FROM employees WHERE date_of_hire IS NOT NULL", KPI, 3, 0, 3, 3],
      ["Avg Satisfaction", "kpi", "SELECT ROUND(AVG(emp_satisfaction)::numeric, 2) AS avg_satisfaction FROM employees", KPI, 6, 0, 3, 3],
      ["Low Performers", "kpi", "SELECT COUNT(*) AS low_performers FROM performance_reviews WHERE rating_label IN ('PIP','Needs Improvement')", KPI, 9, 0, 3, 3],
      ["Terminations by Year", "line", "SELECT EXTRACT(YEAR FROM date_of_termination)::int AS year, COUNT(*) AS terminations FROM employees WHERE date_of_termination IS NOT NULL GROUP BY 1 ORDER BY 1", { xColumn: 0, yColumn: 1, yAgg: "sum", lineFill: false, padding: 4 }, 0, 3, 8, 7],
      ["Termination Reasons", "pie", "SELECT COALESCE(tr.reason_name, 'Unspecified') AS reason, COUNT(*) AS n FROM employees e LEFT JOIN termination_reasons tr ON tr.reason_id = e.term_reason_id WHERE e.date_of_termination IS NOT NULL GROUP BY 1 ORDER BY n DESC", PIE, 8, 3, 4, 7],
      ["Attrition by Department (%)", "bar", "SELECT d.dept_name AS department, ROUND(100.0 * COUNT(*) FILTER (WHERE e.date_of_termination IS NOT NULL) / NULLIF(COUNT(*),0), 1) AS attrition_pct FROM employees e LEFT JOIN departments d ON d.dept_id = e.dept_id GROUP BY 1 ORDER BY attrition_pct DESC", BAR, 0, 10, 6, 6],
      ["Engagement by Department", "bar", "SELECT d.dept_name AS department, ROUND(AVG(e.engagement_survey)::numeric, 2) AS engagement FROM employees e LEFT JOIN departments d ON d.dept_id = e.dept_id WHERE e.engagement_survey IS NOT NULL GROUP BY 1 ORDER BY engagement DESC", BAR, 6, 10, 6, 6],
    ])],
  },
  {
    name: "HR Compensation & Diversity",
    dashboards: [make("template-hris-compensation", "HR Compensation & Diversity", [
      ["Total Payroll", "kpi", "SELECT ROUND(SUM(pay_rate), 0) AS total_payroll FROM employees", KPI, 0, 0, 3, 3],
      ["Avg Pay Rate", "kpi", "SELECT ROUND(AVG(pay_rate), 2) AS avg_pay FROM employees", KPI, 3, 0, 3, 3],
      ["Female Share (%)", "kpi", "SELECT ROUND(100.0 * COUNT(*) FILTER (WHERE COALESCE(g.gender_name, e.sex) = 'F') / NULLIF(COUNT(*), 0), 1) AS female_pct FROM employees e LEFT JOIN genders g ON g.gender_id = e.gender_id", KPI, 6, 0, 3, 3],
      ["Avg Special Projects", "kpi", "SELECT ROUND(AVG(special_projects_count), 2) AS avg_projects FROM employees", KPI, 9, 0, 3, 3],
      ["Avg Pay by Department", "bar", "SELECT d.dept_name AS department, ROUND(AVG(e.pay_rate), 2) AS avg_pay FROM employees e LEFT JOIN departments d ON d.dept_id = e.dept_id WHERE e.pay_rate IS NOT NULL GROUP BY 1 ORDER BY avg_pay DESC", BAR, 0, 3, 8, 7],
      ["Top Recruitment Sources", "pie", "SELECT source, n FROM (SELECT COALESCE(rs.source_name, 'Unknown') AS source, COUNT(*) AS n FROM employees e LEFT JOIN recruitment_sources rs ON rs.source_id = e.recruitment_source_id GROUP BY 1 ORDER BY n DESC LIMIT 8) t ORDER BY n DESC", PIE, 8, 3, 4, 7],
      ["Headcount by State", "bar", "SELECT COALESCE(state, 'Unknown') AS state, COUNT(*) AS employees FROM employees GROUP BY 1 ORDER BY employees DESC LIMIT 10", BAR, 0, 10, 6, 6],
      ["Avg Performance Rating by Dept", "bar", "SELECT d.dept_name AS department, ROUND(AVG(pr.rating)::numeric, 2) AS avg_rating FROM performance_reviews pr JOIN employees e ON e.emp_id = pr.emp_id LEFT JOIN departments d ON d.dept_id = e.dept_id GROUP BY 1 ORDER BY avg_rating DESC", BAR, 6, 10, 6, 6],
    ])],
  },
];
