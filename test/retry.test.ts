import { expect, test } from "bun:test";
import { TRANSIENT_QUERY_ERROR } from "../src/hooks/useDashboardWorkspace";

test("classifies transport failures as retryable", () => {
  expect(TRANSIENT_QUERY_ERROR.test("ClickHouse request failed: error sending request for url (...)")).toBe(true);
  expect(TRANSIENT_QUERY_ERROR.test("ETIMEDOUT")).toBe(true);
  expect(TRANSIENT_QUERY_ERROR.test("HTTP 503 temporarily unavailable")).toBe(true);
});

test("does not retry SQL or permission errors", () => {
  expect(TRANSIENT_QUERY_ERROR.test("Missing or incomplete result schema: no columns returned")).toBe(false);
  expect(TRANSIENT_QUERY_ERROR.test("PLUGIN_DATA_ACCESS_NOT_GRANTED")).toBe(false);
  expect(TRANSIENT_QUERY_ERROR.test("Syntax error: unexpected token")).toBe(false);
});
