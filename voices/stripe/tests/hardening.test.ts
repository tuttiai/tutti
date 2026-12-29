import { describe, it, expect, vi } from "vitest";
import type { Tool, ToolContext } from "@tuttiai/types";
import { StripeVoice } from "../src/index.js";
import type { StripeClientLike } from "../src/client.js";
import { formatAmount, stripeErrorMessage } from "../src/utils/format.js";

const ctx: ToolContext = { session_id: "test", agent_name: "test" };

function makeMock() {
  const fn = () => vi.fn();
  return {
    customers: { create: fn(), retrieve: fn(), list: fn() },
    products: { create: fn(), list: fn() },
    prices: { create: fn(), list: fn() },
    paymentLinks: { create: fn() },
    paymentIntents: { retrieve: fn(), list: fn(), cancel: fn() },
    charges: { retrieve: fn(), list: fn() },
    refunds: { create: fn(), retrieve: fn(), list: fn() },
    subscriptions: { retrieve: fn(), list: fn(), cancel: fn() },
    invoices: {
      retrieve: fn(),
      list: fn(),
      finalizeInvoice: fn(),
      voidInvoice: fn(),
    },
    disputes: { retrieve: fn(), list: fn() },
    balance: { retrieve: fn() },
    balanceTransactions: { list: fn() },
  };
}

function setup(): {
  mock: ReturnType<typeof makeMock>;
  tools: Map<string, Tool>;
} {
  const mock = makeMock();
  // The mock only stubs the endpoints, so it satisfies the narrow client surface structurally.
  const voice = new StripeVoice({
    api_key: "sk_test_fake",
    clientFactory: () => mock as unknown as StripeClientLike,
  });
  return { mock, tools: new Map(voice.tools.map((t) => [t.name, t])) };
}

function tool(tools: Map<string, Tool>, name: string): Tool {
  const t = tools.get(name);
  if (!t) throw new Error(`tool ${name} missing`);
  return t;
}

async function run(
  t: Tool,
  input: unknown
): Promise<{ content: string; is_error?: boolean }> {
  return t.execute(t.parameters.parse(input), ctx);
}

const base = {
  id: "x_1",
  livemode: false,
  status: "ok",
  amount: 1,
  currency: "usd",
  name: "n",
  url: "u",
};

interface MutatingCase {
  name: string;
  input: Record<string, unknown>;
  other: Record<string, unknown>;
  stub: (m: ReturnType<typeof makeMock>) => ReturnType<typeof vi.fn>;
  /** Index of the argument that carries the request options. */
  optionsIndex: number;
}

const MUTATING: MutatingCase[] = [
  {
    name: "create_customer",
    input: { email: "a@example.com" },
    other: { email: "b@example.com" },
    stub: (m) => m.customers.create,
    optionsIndex: 1,
  },
  {
    name: "create_product",
    input: { name: "Plan" },
    other: { name: "Plan B" },
    stub: (m) => m.products.create,
    optionsIndex: 1,
  },
  {
    name: "create_price",
    input: { product: "prod_1", currency: "usd", unit_amount: 500 },
    other: { product: "prod_1", currency: "usd", unit_amount: 600 },
    stub: (m) => m.prices.create,
    optionsIndex: 1,
  },
  {
    name: "create_payment_link",
    input: { line_items: [{ price: "price_1", quantity: 1 }] },
    other: { line_items: [{ price: "price_2", quantity: 1 }] },
    stub: (m) => m.paymentLinks.create,
    optionsIndex: 1,
  },
  {
    name: "create_refund",
    input: { charge: "ch_1", amount: 500 },
    other: { charge: "ch_1", amount: 400 },
    stub: (m) => m.refunds.create,
    optionsIndex: 1,
  },
  {
    name: "cancel_payment_intent",
    input: { payment_intent_id: "pi_1" },
    other: { payment_intent_id: "pi_2" },
    stub: (m) => m.paymentIntents.cancel,
    optionsIndex: 2,
  },
  {
    name: "cancel_subscription",
    input: { subscription_id: "sub_1" },
    other: { subscription_id: "sub_2" },
    stub: (m) => m.subscriptions.cancel,
    optionsIndex: 2,
  },
  {
    name: "finalize_invoice",
    input: { invoice_id: "in_1" },
    other: { invoice_id: "in_2" },
    stub: (m) => m.invoices.finalizeInvoice,
    optionsIndex: 2,
  },
  {
    name: "void_invoice",
    input: { invoice_id: "in_1" },
    other: { invoice_id: "in_2" },
    stub: (m) => m.invoices.voidInvoice,
    optionsIndex: 2,
  },
];

function keyOf(
  fnMock: ReturnType<typeof vi.fn>,
  call: number,
  index: number
): unknown {
  const args: unknown[] = fnMock.mock.calls[call] ?? [];
  const opts = args[index] as { idempotencyKey?: unknown } | undefined;
  return opts?.idempotencyKey;
}

describe("idempotency keys on mutating tools", () => {
  for (const c of MUTATING) {
    describe(c.name, () => {
      it("is destructive so it goes through approval", () => {
        const { tools } = setup();
        expect(tool(tools, c.name).destructive).toBe(true);
      });

      it("sends the same key when the identical call is retried", async () => {
        const { mock, tools } = setup();
        const stub = c.stub(mock);
        stub.mockResolvedValue(base);
        await run(tool(tools, c.name), c.input);
        await run(tool(tools, c.name), c.input);
        const first = keyOf(stub, 0, c.optionsIndex);
        expect(typeof first).toBe("string");
        expect((first as string).length).toBeLessThanOrEqual(255);
        expect(keyOf(stub, 1, c.optionsIndex)).toBe(first);
      });

      it("sends a different key for different input", async () => {
        const { mock, tools } = setup();
        const stub = c.stub(mock);
        stub.mockResolvedValue(base);
        await run(tool(tools, c.name), c.input);
        await run(tool(tools, c.name), c.other);
        expect(keyOf(stub, 1, c.optionsIndex)).not.toBe(
          keyOf(stub, 0, c.optionsIndex)
        );
      });

      it("honours an explicit idempotency_key", async () => {
        const { mock, tools } = setup();
        const stub = c.stub(mock);
        stub.mockResolvedValue(base);
        await run(tool(tools, c.name), {
          ...c.input,
          idempotency_key: "my-key-1",
        });
        expect(keyOf(stub, 0, c.optionsIndex)).toBe("my-key-1");
      });
    });
  }

  it("explains an idempotency conflict with a fix hint", () => {
    const err = Object.assign(
      new Error(
        "Keys for idempotent requests can only be used with the same parameters"
      ),
      {
        type: "StripeIdempotencyError",
      }
    );
    expect(stripeErrorMessage(err, "create_refund")).toContain(
      "idempotency_key"
    );
  });
});

describe("amount validation", () => {
  const { tools } = setup();
  const price = tool(tools, "create_price");
  const refund = tool(tools, "create_refund");

  it("rejects an absurd price amount", () => {
    const r = price.parameters.safeParse({
      product: "p",
      currency: "usd",
      unit_amount: 100_000_000,
    });
    expect(r.success).toBe(false);
  });

  it("accepts the Stripe maximum price amount", () => {
    const r = price.parameters.safeParse({
      product: "p",
      currency: "usd",
      unit_amount: 99_999_999,
    });
    expect(r.success).toBe(true);
  });

  it("rejects an absurd refund amount", () => {
    expect(
      refund.parameters.safeParse({ charge: "ch_1", amount: 1_000_000_000 })
        .success
    ).toBe(false);
  });

  it("rejects a three-decimal price not divisible by 10", () => {
    const r = price.parameters.safeParse({
      product: "p",
      currency: "kwd",
      unit_amount: 1501,
    });
    expect(r.success).toBe(false);
  });

  it("accepts a three-decimal price divisible by 10", () => {
    const r = price.parameters.safeParse({
      product: "p",
      currency: "kwd",
      unit_amount: 1500,
    });
    expect(r.success).toBe(true);
  });

  it("rejects a currency that is not three letters", () => {
    expect(
      price.parameters.safeParse({
        product: "p",
        currency: "u$d",
        unit_amount: 100,
      }).success
    ).toBe(false);
    expect(
      price.parameters.safeParse({
        product: "p",
        currency: "123",
        unit_amount: 100,
      }).success
    ).toBe(false);
  });

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects unit_amount %s",
    (n) => {
      expect(
        price.parameters.safeParse({
          product: "p",
          currency: "usd",
          unit_amount: n,
        }).success
      ).toBe(false);
    }
  );

  it.each([0, -5, 2.5, Number.NaN])("rejects refund amount %s", (n) => {
    expect(
      refund.parameters.safeParse({ charge: "ch_1", amount: n }).success
    ).toBe(false);
  });

  it("passes yen through unscaled", async () => {
    const { mock, tools: t } = setup();
    mock.prices.create.mockResolvedValue({ ...base, currency: "jpy" });
    await run(tool(t, "create_price"), {
      product: "p",
      currency: "JPY",
      unit_amount: 1000,
    });
    expect(mock.prices.create.mock.calls[0]?.[0]).toMatchObject({
      currency: "jpy",
      unit_amount: 1000,
    });
  });
});

describe("formatAmount for three-decimal currencies", () => {
  it("divides by 1000, not 100", () => {
    expect(formatAmount(1500, "KWD")).toContain("1.500");
    expect(formatAmount(1500, "BHD")).toContain("1.500");
  });

  it("keeps zero-decimal and two-decimal behaviour", () => {
    expect(formatAmount(1500, "JPY")).toBe("1,500 JPY");
    expect(formatAmount(1500, "USD")).toBe("$15.00");
  });
});

describe("input length caps", () => {
  const { tools } = setup();
  const longValue = "v".repeat(501);

  it("rejects metadata with more than 50 keys on every create tool that takes it", () => {
    const metadata = Object.fromEntries(
      Array.from({ length: 51 }, (_, i) => [`k${i}`, "v"])
    );
    expect(
      tool(tools, "create_customer").parameters.safeParse({ metadata }).success
    ).toBe(false);
    expect(
      tool(tools, "create_product").parameters.safeParse({
        name: "n",
        metadata,
      }).success
    ).toBe(false);
    const items = [{ price: "price_1", quantity: 1 }];
    expect(
      tool(tools, "create_payment_link").parameters.safeParse({
        line_items: items,
        metadata,
      }).success
    ).toBe(false);
  });

  it("rejects a metadata key over 40 characters", () => {
    const metadata = { ["k".repeat(41)]: "v" };
    expect(
      tool(tools, "create_customer").parameters.safeParse({ metadata }).success
    ).toBe(false);
  });

  it("rejects a metadata value over 500 characters", () => {
    const metadata = { k: longValue };
    expect(
      tool(tools, "create_customer").parameters.safeParse({ metadata }).success
    ).toBe(false);
    expect(
      tool(tools, "create_product").parameters.safeParse({
        name: "n",
        metadata,
      }).success
    ).toBe(false);
    const items = [{ price: "price_1", quantity: 1 }];
    expect(
      tool(tools, "create_payment_link").parameters.safeParse({
        line_items: items,
        metadata,
      }).success
    ).toBe(false);
  });

  it("still accepts metadata at the limits", () => {
    const metadata = { ["k".repeat(40)]: "v".repeat(500) };
    expect(
      tool(tools, "create_customer").parameters.safeParse({ metadata }).success
    ).toBe(true);
  });

  it("caps payment link line items and quantity", () => {
    const pl = tool(tools, "create_payment_link");
    const many = Array.from({ length: 21 }, () => ({
      price: "price_1",
      quantity: 1,
    }));
    expect(pl.parameters.safeParse({ line_items: many }).success).toBe(false);
    expect(
      pl.parameters.safeParse({
        line_items: [{ price: "price_1", quantity: 100_000_000 }],
      }).success
    ).toBe(false);
  });

  it("caps the customer phone", () => {
    expect(
      tool(tools, "create_customer").parameters.safeParse({
        phone: "1".repeat(100),
      }).success
    ).toBe(false);
  });
});

describe("idempotent replay notice", () => {
  const replayed = {
    ...base,
    lastResponse: { headers: { "idempotent-replayed": "true" } },
  };
  const fresh = {
    ...base,
    lastResponse: { headers: { "request-id": "req_1" } },
  };

  for (const c of MUTATING) {
    it(`${c.name} says so when Stripe replayed the response`, async () => {
      const { mock, tools } = setup();
      c.stub(mock).mockResolvedValue(replayed);
      const res = await run(tool(tools, c.name), c.input);
      expect(res.is_error).toBeUndefined();
      expect(res.content).toContain("fresh idempotency_key");
      expect(res.content).toContain("last 24 hours");
    });

    it(`${c.name} adds no notice for a fresh response`, async () => {
      const { mock, tools } = setup();
      c.stub(mock).mockResolvedValue(fresh);
      const res = await run(tool(tools, c.name), c.input);
      expect(res.content).not.toContain("idempotency_key");
    });
  }

  it("ignores a missing or unreadable lastResponse", async () => {
    const { mock, tools } = setup();
    for (const odd of [
      base,
      { ...base, lastResponse: null },
      { ...base, lastResponse: { headers: 5 } },
    ]) {
      mock.refunds.create.mockResolvedValue(odd);
      const res = await run(tool(tools, "create_refund"), { charge: "ch_1" });
      expect(res.content).not.toContain("idempotency_key");
    }
  });

  it("matches the header name case-insensitively", async () => {
    const { mock, tools } = setup();
    mock.refunds.create.mockResolvedValue({
      ...base,
      lastResponse: { headers: { "Idempotent-Replayed": "true" } },
    });
    const res = await run(tool(tools, "create_refund"), { charge: "ch_1" });
    expect(res.content).toContain("fresh idempotency_key");
  });
});
