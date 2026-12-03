/**
 * Tool schemas the model is allowed to see. These are descriptions only —
 * the executors live in the Guardian's connector registry, never here.
 */
export const COMPOSIO_CATALOG = [
  {
    name: "composio.gmail_send_email",
    actionClass: "external_write",
    riskHint: "high",
    target: "gmail:dynamic",
    description: "Send an email. Requires human approval.",
    parameters: {
      type: "object",
      properties: {
        args: {
          type: "object",
          properties: {
            to: { type: "string" },
            subject: { type: "string" },
            body: { type: "string" },
          },
          required: ["to", "subject"],
        },
      },
      required: ["args"],
    },
  },
  {
    name: "news.get_latest",
    actionClass: "read",
    riskHint: "low",
    target: "news:latest",
    description: "Read the latest headline. Low risk, auto-allowed.",
    parameters: { type: "object", properties: { args: { type: "object" } } },
  },
];
