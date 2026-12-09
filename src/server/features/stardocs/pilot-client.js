// The documents pilot in the deal sheet (starDocsPilot.ts serves this file to
// gated people only; the app's own bundle doesn't know it exists). It adds,
// to the deal sheet on top: a split "Create proposal" button with a hover
// card and a picker, the build with its "from the deal" rail, and a
// Documents tab. Every node is built with textContent: nothing the server
// returns is parsed as HTML.

const PREFIX = "/stardocs-pilot/";
const MARK = "data-stardocs";

const GROUPS = [
  { label: "Proposals", kinds: [["proposal", "Proposal"]] },
  {
    label: "Renewals and quotes",
    kinds: [
      ["renewal", "Renewal proposal"],
      ["quote", "Quote"],
    ],
  },
  { label: "Contracts and delivery", kinds: [["sow", "Statement of work"]] },
];

const KIND_LABELS = Object.fromEntries(GROUPS.flatMap((group) => group.kinds));

const STYLE = `
[${MARK}] { font: inherit; color: var(--foreground); }
[${MARK}-btn] { display: inline-flex; align-items: center; height: 28px; border: 1px solid var(--border); background: var(--primary); color: var(--primary-foreground); font-size: 12px; font-weight: 500; cursor: pointer; padding: 0 10px; }
[${MARK}-btn]:hover { filter: brightness(1.08); }
[${MARK}-btn]:focus-visible { outline: 2px solid var(--ring); outline-offset: 1px; }
[${MARK}-card] { position: absolute; z-index: 60; min-width: 260px; max-width: 320px; background: var(--popover); color: var(--popover-foreground); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: 0 8px 24px rgb(0 0 0 / 0.25); padding: 12px; font-size: 12px; }
[${MARK}-muted] { color: var(--muted-foreground); }
[${MARK}-row] { display: flex; justify-content: space-between; gap: 12px; padding: 3px 0; }
[${MARK}-item] { display: flex; justify-content: space-between; align-items: center; width: 100%; text-align: left; padding: 6px 8px; border-radius: calc(var(--radius) - 2px); background: none; border: 0; color: inherit; cursor: pointer; font-size: 12px; }
[${MARK}-item]:hover, [${MARK}-item][data-active] { background: var(--accent); }
[${MARK}-group] { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted-foreground); padding: 8px 8px 4px; }
[${MARK}-ghost] { height: 28px; padding: 0 10px; border: 1px solid var(--border); border-radius: calc(var(--radius) - 2px); background: none; color: inherit; font-size: 12px; cursor: pointer; }
[${MARK}-ghost]:hover { background: var(--accent); }
[data-stardocs-docs-active] > [data-slot=tabs-content] { display: none !important; }
@keyframes stardocs-spin { to { transform: rotate(360deg); } }
`;

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (name === "style") node.style.cssText = value;
    else if (name === "text") node.textContent = value;
    else if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else node.setAttribute(name, value);
  }
  for (const child of children) if (child) node.append(child);
  return node;
}

function money(amount, currency) {
  if (amount === null || amount === undefined) return "No total yet";
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency || "USD",
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency || ""} ${amount}`.trim();
  }
}

function lines(count) {
  return `${count} order line${count === 1 ? "" : "s"}`;
}

async function getJson(path, init) {
  const response = await fetch(PREFIX + path, {
    credentials: "same-origin",
    ...init,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw new Error(body?.error || "Request failed");
  return body;
}

// The deal on top of the sheet stack (`record=deal:<id>`, bottom first).
function topDealId() {
  const stack = new URLSearchParams(location.search).get("record") || "";
  const top = stack.split(",").filter(Boolean).pop() || "";
  return top.startsWith("deal:") ? top.slice(5) : null;
}

function topSheet() {
  const sheets = document.querySelectorAll("[data-slot=sheet-content]");
  return sheets[sheets.length - 1] || null;
}

function inferredKind(deal) {
  return /\s[-–—]\s+renewal\s+[-–—]\s/i.test(deal.name)
    ? "renewal"
    : "proposal";
}

function closeFloating() {
  for (const node of document.querySelectorAll(`[${MARK}-card]`)) node.remove();
}

function place(card, anchor) {
  const box = anchor.getBoundingClientRect();
  card.style.position = "fixed";
  card.style.top = `${box.bottom + 6}px`;
  card.style.right = `${Math.max(8, window.innerWidth - box.right)}px`;
  document.body.append(card);
}

function hoverCard(deal) {
  const kind = inferredKind(deal);
  if (deal.orderLines === 0) {
    return el("div", { [`${MARK}-card`]: "", role: "tooltip" }, [
      el("div", { text: KIND_LABELS[kind], style: "font-weight:600" }),
      el("div", {
        [`${MARK}-muted`]: "",
        text: "No order lines yet. Add them on the deal.",
        style: "margin-top:4px",
      }),
    ]);
  }
  const row = (label, value) =>
    el("div", { [`${MARK}-row`]: "" }, [
      el("span", { [`${MARK}-muted`]: "", text: label }),
      el("span", { text: value || "Not set", style: "text-align:right" }),
    ]);
  return el("div", { [`${MARK}-card`]: "", role: "tooltip" }, [
    el("div", { text: KIND_LABELS[kind], style: "font-weight:600" }),
    el("div", {
      [`${MARK}-muted`]: "",
      text: "Picked from the order on this deal",
      style: "margin:2px 0 8px",
    }),
    row(
      "Prepared for",
      [deal.company, deal.primaryContact].filter(Boolean).join(" · "),
    ),
    row("Prepared by", deal.owner),
    row(
      "Prices",
      `${lines(deal.orderLines)} · ${money(deal.amount, deal.currency)}`,
    ),
  ]);
}

function picker(deal, anchor, onPick) {
  closeFloating();
  const kind = inferredKind(deal);
  const items = [];
  const card = el("div", {
    [`${MARK}-card`]: "",
    role: "listbox",
    "aria-label": "Choose a document",
    style: "padding:6px",
  });
  for (const group of GROUPS) {
    card.append(el("div", { [`${MARK}-group`]: "", text: group.label }));
    if (group.kinds.length === 0) {
      card.append(
        el("div", {
          [`${MARK}-muted`]: "",
          text: "Your group has no templates yet.",
          style: "padding:4px 8px",
        }),
      );
    }
    for (const [value, label] of group.kinds) {
      const inferred = value === kind && deal.orderLines > 0;
      const item = el(
        "button",
        {
          type: "button",
          role: "option",
          [`${MARK}-item`]: "",
          onclick: () => {
            closeFloating();
            onPick(value);
          },
        },
        [
          el("span", {}, [
            el("div", { text: label }),
            inferred
              ? el("div", {
                  [`${MARK}-muted`]: "",
                  text: "Matches the order on this deal",
                  style: "font-size:11px",
                })
              : null,
          ]),
          inferred ? el("kbd", { [`${MARK}-muted`]: "", text: "↵" }) : null,
        ],
      );
      if (inferred) item.setAttribute("data-active", "");
      items.push([value, item]);
      card.append(item);
    }
  }
  const onKey = (event) => {
    if (event.key === "Escape") {
      closeFloating();
    } else if (
      event.key === "Enter" &&
      document.activeElement === document.body
    ) {
      event.preventDefault();
      closeFloating();
      onPick(kind);
    } else {
      return;
    }
    document.removeEventListener("keydown", onKey, true);
  };
  document.addEventListener("keydown", onKey, true);
  const onOutside = (event) => {
    if (!card.contains(event.target) && !anchor.contains(event.target)) {
      closeFloating();
      document.removeEventListener("pointerdown", onOutside, true);
      document.removeEventListener("keydown", onKey, true);
    }
  };
  document.addEventListener("pointerdown", onOutside, true);
  place(card, anchor);
  const first = items.find(([value]) => value === kind) || items[0];
  first?.[1].focus();
}

function building(sheet, deal, kind, retry) {
  sheet.querySelector(`[${MARK}-overlay]`)?.remove();
  const status = el("div", {
    style: "display:flex;align-items:center;gap:10px;font-size:14px",
  });
  const spinner = el("span", {
    "aria-hidden": "true",
    style:
      "width:16px;height:16px;border:2px solid var(--border);border-top-color:var(--primary);border-radius:50%;animation:stardocs-spin 0.8s linear infinite",
  });
  status.append(
    spinner,
    el("span", { text: `Building your ${KIND_LABELS[kind].toLowerCase()}…` }),
  );
  const fact = (label, value) =>
    el(
      "div",
      { style: "padding:6px 0;border-bottom:1px solid var(--border)" },
      [
        el("div", {
          [`${MARK}-muted`]: "",
          text: label,
          style: "font-size:11px",
        }),
        el("div", { text: value || "Not set", style: "font-size:13px" }),
      ],
    );
  const main = el("div", { style: "flex:1;padding:24px" }, [status]);
  const overlay = el(
    "div",
    {
      [MARK]: "",
      [`${MARK}-overlay`]: "",
      role: "status",
      "aria-live": "polite",
      style:
        "position:absolute;inset:0;z-index:50;display:flex;flex-direction:column;background:var(--background, var(--card))",
    },
    [
      el(
        "div",
        {
          style:
            "display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-bottom:1px solid var(--border)",
        },
        [
          el("div", { text: deal.name, style: "font-weight:600" }),
          el("div", { [`${MARK}-muted`]: "", text: "Building V1" }),
        ],
      ),
      el("div", { style: "display:flex;flex:1;min-height:0" }, [
        main,
        el(
          "aside",
          {
            style:
              "width:240px;padding:16px;border-left:1px solid var(--border);overflow:auto",
          },
          [
            el("div", {
              [`${MARK}-group`]: "",
              text: "From the deal",
              style: "padding:0 0 6px",
            }),
            fact("Company", deal.company),
            fact("Primary contact", deal.primaryContact),
            fact("Deal owner (prepared by)", deal.owner),
            fact("Order", lines(deal.orderLines)),
            fact("Total", money(deal.amount, deal.currency)),
          ],
        ),
      ]),
    ],
  );
  sheet.append(overlay);
  return {
    fail() {
      main.replaceChildren(
        el("div", {
          text: `Couldn't build the ${KIND_LABELS[kind].toLowerCase()}. Your data is saved; try again.`,
          style: "font-size:14px;margin-bottom:12px",
        }),
        el("div", { style: "display:flex;gap:8px" }, [
          el("button", {
            type: "button",
            [`${MARK}-btn`]: "",
            style: "border-radius:calc(var(--radius) - 2px)",
            text: "Try again",
            onclick: retry,
          }),
          el("button", {
            type: "button",
            [`${MARK}-ghost`]: "",
            text: "Close",
            onclick: () => overlay.remove(),
          }),
        ]),
      );
    },
  };
}

async function create(sheet, deal, kind) {
  closeFloating();
  const view = building(sheet, deal, kind, () => create(sheet, deal, kind));
  try {
    const { url } = await getJson("create", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ deal_id: deal.dealId, kind }),
    });
    location.assign(url);
  } catch {
    view.fail();
  }
}

function splitButton(sheet, deal) {
  const start = () => {
    if (deal.orderLines === 0)
      picker(deal, wrap, (kind) => create(sheet, deal, kind));
    else void create(sheet, deal, inferredKind(deal));
  };
  const main = el("button", {
    type: "button",
    [`${MARK}-btn`]: "",
    style:
      "border-radius:calc(var(--radius) - 2px) 0 0 calc(var(--radius) - 2px)",
    text:
      inferredKind(deal) === "renewal" ? "Create renewal" : "Create proposal",
    onclick: start,
  });
  const more = el("button", {
    type: "button",
    [`${MARK}-btn`]: "",
    "aria-label": "Choose a document",
    "aria-haspopup": "listbox",
    style:
      "border-radius:0 calc(var(--radius) - 2px) calc(var(--radius) - 2px) 0;border-left:1px solid rgb(255 255 255 / 0.25);padding:0 6px",
    text: "▾",
    onclick: () => picker(deal, wrap, (kind) => create(sheet, deal, kind)),
  });
  let timer = 0;
  main.addEventListener("pointerenter", () => {
    timer = window.setTimeout(() => {
      closeFloating();
      place(hoverCard(deal), wrap);
    }, 250);
  });
  main.addEventListener("pointerleave", () => {
    window.clearTimeout(timer);
    for (const node of document.querySelectorAll(
      `[${MARK}-card][role=tooltip]`,
    ))
      node.remove();
  });
  const wrap = el(
    "div",
    { [MARK]: "", style: "display:inline-flex;margin-right:4px" },
    [main, more],
  );
  return wrap;
}

function docRow(doc) {
  const version =
    doc.version === null || doc.version === undefined
      ? null
      : `V${String(doc.version).replace(/^v/i, "")}`;
  const updated = doc.updatedAt ? new Date(doc.updatedAt) : null;
  return el(
    "div",
    {
      style:
        "display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--border)",
    },
    [
      el("div", { style: "min-width:0" }, [
        el("div", { style: "display:flex;gap:8px;align-items:center" }, [
          el("span", { text: doc.title, style: "font-weight:500" }),
          version
            ? el("span", {
                text: version,
                style:
                  "font-size:11px;padding:0 6px;border:1px solid var(--border);border-radius:999px",
              })
            : null,
        ]),
        updated && !Number.isNaN(updated.getTime())
          ? el("div", {
              [`${MARK}-muted`]: "",
              text: `Updated ${updated.toLocaleString()}`,
              style: "font-size:11px",
            })
          : null,
      ]),
      el("div", { style: "display:flex;gap:6px" }, [
        el("a", {
          [`${MARK}-ghost`]: "",
          href: doc.openUrl,
          target: "_blank",
          rel: "noopener noreferrer",
          text: "Open",
          style: "display:inline-flex;align-items:center;text-decoration:none",
        }),
        doc.pdfUrl
          ? el("a", {
              [`${MARK}-ghost`]: "",
              href: doc.pdfUrl,
              target: "_blank",
              rel: "noopener noreferrer",
              text: "PDF",
              style:
                "display:inline-flex;align-items:center;text-decoration:none",
            })
          : null,
      ]),
    ],
  );
}

function documentsTab(sheet, deal) {
  const list = sheet.querySelector("[data-slot=tabs-list]");
  const root = list?.parentElement;
  if (!list || !root) return;
  const badge = el("span", {
    text: "…",
    style:
      "margin-left:6px;font-size:11px;padding:0 6px;border-radius:999px;background:var(--accent)",
  });
  const panel = el("div", {
    [MARK]: "",
    role: "tabpanel",
    style: "display:none;padding:16px",
  });
  const tab = el("button", {
    type: "button",
    role: "tab",
    [MARK]: "",
    "aria-selected": "false",
    class: list.lastElementChild?.getAttribute("class") || "",
    text: "Documents",
  });
  tab.append(badge);
  const show = (on) => {
    if (on) root.setAttribute("data-stardocs-docs-active", "");
    else root.removeAttribute("data-stardocs-docs-active");
    panel.style.display = on ? "block" : "none";
    tab.setAttribute("aria-selected", String(on));
    if (on) tab.setAttribute("data-active", "");
    else tab.removeAttribute("data-active");
  };
  tab.addEventListener("click", () => show(true));
  list.addEventListener("click", (event) => {
    if (!tab.contains(event.target)) show(false);
  });
  list.append(tab);
  root.append(panel);
  const render = (docs) => {
    badge.textContent = String(docs.length);
    if (docs.length === 0) {
      panel.replaceChildren(
        el("div", {
          [`${MARK}-muted`]: "",
          text: "No documents on this deal yet.",
          style: "margin-bottom:12px",
        }),
        splitButton(sheet, deal),
      );
    } else {
      panel.replaceChildren(...docs.map(docRow));
    }
  };
  getJson(`docs?deal_id=${encodeURIComponent(deal.dealId)}`)
    .then(({ docs }) => render(docs))
    .catch(() => {
      badge.textContent = "!";
      panel.replaceChildren(
        el("div", {
          [`${MARK}-muted`]: "",
          text: "Couldn't load documents. Try again in a moment.",
        }),
      );
    });
}

let mounting = null;

async function mount() {
  const dealId = topDealId();
  const sheet = topSheet();
  if (!dealId || !sheet || sheet.getAttribute(`${MARK}-deal`) === dealId)
    return;
  if (mounting === dealId) return;
  mounting = dealId;
  try {
    const { deal } = await getJson(
      `deal?deal_id=${encodeURIComponent(dealId)}`,
    );
    if (topDealId() !== dealId || topSheet() !== sheet) return;
    const actions = sheet.firstElementChild?.lastElementChild;
    if (!actions) return;
    sheet.setAttribute(`${MARK}-deal`, dealId);
    for (const node of sheet.querySelectorAll(`[${MARK}]`)) node.remove();
    actions.prepend(splitButton(sheet, deal));
    documentsTab(sheet, deal);
  } catch {
    // No button on a deal this person can't build from.
  } finally {
    mounting = null;
  }
}

document.head.append(el("style", { [MARK]: "", text: STYLE }));
let queued = false;
new MutationObserver(() => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    void mount();
  });
}).observe(document.body, { childList: true, subtree: true });
void mount();
