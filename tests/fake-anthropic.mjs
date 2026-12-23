// A local stand-in for the Anthropic API, for trying the app without spending anything.
// Run it, then start the app with ANTHROPIC_TEST_URL=http://127.0.0.1:4010
import { createServer } from "node:http";

const NAMES = [
  [/COPPERLINE CAPITAL/, "Copperline Capital", "ACH"], [/BRIGHT QUAY/, "Bright Quay Advance", "ACH"], [/TOAST/, "Toast", "ACH"],
  [/LARKSPUR/, "Larkspur Co-Working", "ACH"], [/FENWICK/, "Fenwick Events LLC", "ACH"], [/GUSTO/, "Gusto", "ACH"],
  [/GORDON FOOD/, "Gordon Food Service", "ACH"], [/ELM STREET/, "Elm Street Properties", "ACH"], [/COMCAST/, "Comcast Business", "ACH"],
  [/HARTFORD/, "The Hartford", "ACH"], [/ROSA DELGADO/, "Rosa Delgado", "Online Transfer"], [/NORTHBANK/, "Northbank Insurance", "ACH"],
  [/MARCO/, "Marco Plumbing", "Zelle"], [/SABLE/, "Sable Holdings Group", "Wire"], [/SERVICE CHARGE/, "Bank Fee", "Bank Fee"], [/CHECK/, "Check", "Check"],
];

const packet = (verdict, suggested_category, confidence, reasoning) => JSON.stringify({
  verdict, suggested_category, confidence, reasoning, source: null, evidence: ["Ledger pattern", "Web result: example.com"],
});

function agentReply(system, user) {
  if (/adjudicat/i.test(system)) return '{"final_category":"transfer","confidence":0.7,"reasoning":"An equal amount left for the same person two days later."}';
  const cross = user.includes("CROSS-EXAMINATION");
  if (user.includes("Rosa Delgado")) return cross ? packet("uncertain", "loan_inflow", 0.5, "No repayment stream.") : packet("reject", "loan_inflow", 0.6, "Not ordinary income.");
  if (user.includes("Sable")) return cross ? packet("confirm", "loan_inflow", 0.8, "A funder by public records.") : packet("reject", "loan_inflow", 0.8, "Looks like a lender.");
  if (/Copperline|Bright Quay/.test(user)) return packet("confirm", "loan_inflow", 0.95, "Repayments follow the deposit.");
  return packet("confirm", system.includes("SALE OF GOODS") ? "sale_of_goods" : "other_business_income", 0.85, "The pattern fits.");
}

createServer(async (req, res) => {
  let body = "";
  for await (const part of req) body += part;
  const send = (status, value) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(value));
  const fail = (status, type, message) => send(status, { type: "error", error: { type, message } });
  const key = req.headers.authorization?.replace("Bearer ", "") ?? req.headers["x-api-key"];
  if (key === "sk-ant-rate") return fail(429, "rate_limit_error", "slow down");
  if (key !== "sk-ant-good" && key !== "sk-ant-poor") return fail(401, "authentication_error", "invalid x-api-key");
  if (req.url.startsWith("/v1/models")) return send(200, { data: [], has_more: false, first_id: null, last_id: null });
  if (key === "sk-ant-poor") return fail(400, "invalid_request_error", "Your credit balance is too low");

  const r = JSON.parse(body);
  // Settings the current models refuse.
  if ("temperature" in r || r.thinking?.type === "disabled" || r.messages.at(-1).role !== "user") return fail(400, "invalid_request_error", "unsupported setting");
  const system = r.system[0].text;
  const user = r.messages[0].content;
  let content;
  if (r.model.includes("haiku")) {
    const rows = JSON.parse(user).map(({ id, description }) => {
      const hit = NAMES.find(([re]) => re.test(description));
      return { id, company_name: hit?.[1] ?? null, confidence: 0.9, payment_channel: hit?.[2] ?? "No Payment Channel" };
    });
    content = [{ type: "text", text: "```json\n" + JSON.stringify(rows) + "\n```" }];
  } else {
    await new Promise((done) => setTimeout(done, 400));
    content = [{ type: "text", text: "Searching {first}." }, { type: "server_tool_use", id: "s1", name: "web_search", input: {} }, { type: "text", text: agentReply(system, user) }];
  }
  send(200, {
    id: "msg_1", type: "message", role: "assistant", model: r.model, content, stop_reason: "end_turn", stop_sequence: null,
    usage: { input_tokens: 1200, output_tokens: 150, server_tool_use: { web_search_requests: r.tools ? 1 : 0 } },
  });
}).listen(4010, "127.0.0.1", () => console.log("Stand-in ready on http://127.0.0.1:4010"));
