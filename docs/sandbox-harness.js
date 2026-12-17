/**
 * Paper Trail — Tailored Offline GitHub Pages Interactive Demo Harness
 *
 * Emulates Home Assistant Core (`hass.areas`, `hass.config.currency`, `hass.user`,
 * `frontend/*_user_data`) and the `paper_trail` Python integration WebSocket +
 * authenticated upload backend 100% in memory with zero outbound network requests.
 */

function deepClone(val) {
  if (val === null || typeof val !== "object") return val;
  if (typeof structuredClone === "function") {
    try {
      return structuredClone(val);
    } catch (_) {}
  }
  return JSON.parse(JSON.stringify(val));
}

function daysFromTodayIso(offsetDays) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function makeUuid() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function makeOfflineDocSvgDataUri({ title, badge, lines, accent = "#03a9f4" }) {
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  const bodyRows = lines
    .map(
      (line, idx) =>
        `<text x="40" y="${178 + idx * 34}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="16" fill="#334155">${esc(line)}</text>`
    )
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="440" viewBox="0 0 640 440">
    <rect width="640" height="440" fill="#f8fafc"/>
    <rect x="20" y="20" width="600" height="400" rx="16" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
    <rect x="20" y="20" width="600" height="84" rx="16" fill="${accent}"/>
    <rect x="20" y="80" width="600" height="24" fill="${accent}"/>
    <text x="40" y="58" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="700" fill="#ffffff">${esc(title)}</text>
    <text x="40" y="84" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="600" fill="rgba(255,255,255,0.9)">${esc(badge)} · Offline Sample Document</text>
    <line x1="40" y1="138" x2="600" y2="138" stroke="#e2e8f0" stroke-width="2" stroke-dasharray="6 4"/>
    ${bodyRows}
    <text x="40" y="392" font-family="system-ui, -apple-system, sans-serif" font-size="12" fill="#94a3b8">Stored in .storage/paper_trail_media/ and served via per-caller async_sign_path</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function makeOfflineSamplePdfDataUri() {
  const pdf = [
    "%PDF-1.4",
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj",
    "4 0 obj << /Length 84 >> stream",
    "BT /F1 18 Tf 54 720 Td (Carrier Infinity Heat Pump Owner Manual - Offline Demo PDF) Tj ET",
    "endstream endobj",
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
    "xref",
    "0 6",
    "0000000000 65535 f ",
    "0000000009 00000 n ",
    "0000000058 00000 n ",
    "0000000115 00000 n ",
    "0000000241 00000 n ",
    "0000000375 00000 n ",
    "trailer << /Size 6 /Root 1 0 R >>",
    "startxref",
    "445",
    "%%EOF",
  ].join("\n");
  return `data:application/pdf;base64,${btoa(pdf)}`;
}

/* -------------------------------------------------------------------------- */
/* 1. Lightweight Home Assistant Element Shims                                */
/* -------------------------------------------------------------------------- */

if (!customElements.get("ha-card")) {
  class HaCardShim extends HTMLElement {
    constructor() {
      super();
      const shadow = this.attachShadow({ mode: "open" });
      shadow.innerHTML = `
        <style>
          :host {
            display: block;
            background: var(--ha-card-background, var(--card-background-color, #ffffff));
            border-radius: var(--ha-card-border-radius, 12px);
            border: var(--ha-card-border-width, 1px) solid var(--ha-card-border-color, var(--divider-color, rgba(0, 0, 0, 0.12)));
            color: var(--primary-text-color, #212121);
            box-sizing: border-box;
            overflow: hidden;
          }
        </style>
        <slot></slot>
      `;
    }
  }
  customElements.define("ha-card", HaCardShim);
}

if (!customElements.get("hui-panel-view")) {
  class HuiPanelViewShim extends HTMLElement {
    constructor() {
      super();
      this.isPanel = true;
      const shadow = this.attachShadow({ mode: "open" });
      shadow.innerHTML = `<style>:host{display:block;width:100%;min-height:100%;}</style><slot></slot>`;
    }
  }
  customElements.define("hui-panel-view", HuiPanelViewShim);
}

window.loadCardHelpers = async () => ({
  createCardElement: async (cfg) => {
    const tag = String(cfg?.type || "").replace(/^custom:/, "");
    const el = document.createElement(tag || "div");
    if (typeof el.setConfig === "function") el.setConfig(cfg);
    return el;
  },
});

/* -------------------------------------------------------------------------- */
/* 2. Seeded Household Purchases & In-Memory Paper Trail Backend              */
/* -------------------------------------------------------------------------- */

const DEMO_AREAS = Object.freeze({
  kitchen: { area_id: "kitchen", name: "Kitchen" },
  living_room: { area_id: "living_room", name: "Living Room" },
  home_office: { area_id: "home_office", name: "Home Office" },
  laundry: { area_id: "laundry", name: "Laundry Room" },
  garage: { area_id: "garage", name: "Garage" },
});

const DEMO_USERS = Object.freeze({
  admin: { id: "user_alex_admin", name: "Alex", is_admin: true, is_owner: true },
  member: { id: "user_sam_member", name: "Sam", is_admin: false, is_owner: false },
});

function buildSeedPurchases() {
  const p1 = "11111111-1111-4111-8111-111111111101";
  const p2 = "11111111-1111-4111-8111-111111111102";
  const p3 = "11111111-1111-4111-8111-111111111103";
  const p4 = "11111111-1111-4111-8111-111111111104";
  const p5 = "11111111-1111-4111-8111-111111111105";

  const a1 = "22222222-2222-4222-8222-222222222201";
  const a2 = "22222222-2222-4222-8222-222222222202";
  const a3 = "22222222-2222-4222-8222-222222222203";
  const a4 = "22222222-2222-4222-8222-222222222204";
  const a5 = "22222222-2222-4222-8222-222222222205";

  const returnExp = daysFromTodayIso(11);
  const boschWarrantyExp = daysFromTodayIso(42);
  const oledWarrantyExp = daysFromTodayIso(28);
  const hvacWarrantyExp = daysFromTodayIso(320);

  const fileStore = new Map([
    [
      `${p1}/${a1}`,
      makeOfflineDocSvgDataUri({
        title: "Costco Wholesale — Receipt",
        badge: "RECEIPT",
        accent: "#e53935",
        lines: [
          "Item: Bosch 800 Series Dishwasher (SHX78CM5N)",
          "Order #: CST-8841209",
          "Total Paid: $1,249.99",
          `Return Window Ends: ${returnExp}`,
          "Member 2nd Year Warranty Included",
        ],
      }),
    ],
    [
      `${p1}/${a2}`,
      makeOfflineDocSvgDataUri({
        title: "Bosch Manufacturer Warranty",
        badge: "WARRANTY CERTIFICATE",
        accent: "#fb8c00",
        lines: [
          "Model: SHX78CM5N   Serial: FD0409004182",
          "Coverage: Parts & Labor (Limited)",
          `Expires: ${boschWarrantyExp}`,
          "Service Line: 1-800-944-2904",
        ],
      }),
    ],
    [
      `${p2}/${a3}`,
      makeOfflineDocSvgDataUri({
        title: "Best Buy — 5-Year OLED Protection",
        badge: "EXTENDED WARRANTY",
        accent: "#fb8c00",
        lines: [
          "Product: LG OLED C4 65-Inch TV (OLED65C4PUA)",
          "Serial: 406MXQA7R912",
          "Coverage: Burn-In, Panel & Power Supply",
          `Renewal / Expiry: ${oledWarrantyExp}`,
        ],
      }),
    ],
    [
      `${p3}/${a4}`,
      makeOfflineSamplePdfDataUri(),
    ],
    [
      `${p4}/${a5}`,
      makeOfflineDocSvgDataUri({
        title: "DeWalt 20V MAX Serial Plate",
        badge: "SERIAL PLATE PHOTO",
        accent: "#43a047",
        lines: [
          "Model: DCD794D1 (Compact Brushless)",
          "Serial #: DW-9941028",
          "Date Code: 2026-07-49",
          "Retailer: Home Depot",
        ],
      }),
    ],
  ]);

  const purchases = [
    {
      id: p1,
      name: "Bosch 800 Series Dishwasher",
      category: "appliances",
      area_id: "kitchen",
      retailer: "Costco",
      model_number: "SHX78CM5N",
      serial_number: "FD0409004182",
      purchase_date: daysFromTodayIso(-19),
      warranty_expiration_date: boschWarrantyExp,
      price: 1249.99,
      warranty_provider: "manufacturer",
      support_phone: "1-800-944-2904",
      support_url: "https://www.bosch-home.com/us/owner-support",
      notes: "CrystalDry stainless steel tub. Keep Costco receipt for 2nd-year coverage.",
      status: "active",
      attachments: [
        {
          id: a1,
          original_filename: "costco-bosch-receipt.png",
          mime_type: "image/svg+xml",
          size_bytes: 184200,
          doc_type: "receipt",
          date_type: "return_window",
          expiration_date: returnExp,
          uploaded_at: new Date().toISOString(),
        },
        {
          id: a2,
          original_filename: "bosch-warranty-card.png",
          mime_type: "image/svg+xml",
          size_bytes: 142600,
          doc_type: "warranty",
          date_type: null,
          expiration_date: null,
          uploaded_at: new Date().toISOString(),
        },
      ],
    },
    {
      id: p2,
      name: "LG OLED C4 65-Inch TV",
      category: "electronics",
      area_id: "living_room",
      retailer: "Best Buy",
      model_number: "OLED65C4PUA",
      serial_number: "406MXQA7R912",
      purchase_date: daysFromTodayIso(-110),
      warranty_expiration_date: oledWarrantyExp,
      price: 1699.99,
      warranty_provider: "extended_plan",
      support_phone: "1-800-243-0000",
      support_url: "https://www.lg.com/us/support",
      notes: "Wall mounted with recessed media box. Includes burn-in protection.",
      status: "active",
      attachments: [
        {
          id: a3,
          original_filename: "bestbuy-oled-protection.png",
          mime_type: "image/svg+xml",
          size_bytes: 165100,
          doc_type: "warranty",
          date_type: "extended_warranty",
          expiration_date: oledWarrantyExp,
          uploaded_at: new Date().toISOString(),
        },
      ],
    },
    {
      id: p3,
      name: "Carrier Infinity Heat Pump",
      category: "home_hvac",
      area_id: "garage",
      retailer: "Summit Climate Co",
      model_number: "25VNA836A003",
      serial_number: "1825E09412",
      purchase_date: daysFromTodayIso(-240),
      warranty_expiration_date: hvacWarrantyExp,
      price: 7850.0,
      warranty_provider: "manufacturer",
      support_phone: "1-800-227-7437",
      support_url: "https://www.carrier.com/residential/en/us/for-owners/",
      notes: "10-year registered parts warranty; spring coil cleaning scheduled yearly.",
      status: "active",
      attachments: [
        {
          id: a4,
          original_filename: "carrier-infinity-manual.pdf",
          mime_type: "application/pdf",
          size_bytes: 310400,
          doc_type: "manual",
          date_type: null,
          expiration_date: null,
          uploaded_at: new Date().toISOString(),
        },
      ],
    },
    {
      id: p4,
      name: "DeWalt 20V MAX Brushless Drill Kit",
      category: "tools",
      area_id: "garage",
      retailer: "Home Depot",
      model_number: "DCD794D1",
      serial_number: "DW-9941028",
      purchase_date: daysFromTodayIso(-75),
      warranty_expiration_date: null,
      price: 179.0,
      warranty_provider: "manufacturer",
      support_phone: "1-800-433-9258",
      support_url: null,
      notes: "Stored on garage pegboard with 2Ah battery & charger.",
      status: "active",
      attachments: [
        {
          id: a5,
          original_filename: "dewalt-serial-plate.png",
          mime_type: "image/svg+xml",
          size_bytes: 98400,
          doc_type: "serial_plate",
          date_type: null,
          expiration_date: null,
          uploaded_at: new Date().toISOString(),
        },
      ],
    },
    {
      id: p5,
      name: "Breville Barista Express",
      category: "appliances",
      area_id: "kitchen",
      retailer: "Williams Sonoma",
      model_number: "BES870XL",
      serial_number: "BRV-2021-8841",
      purchase_date: "2021-08-14",
      warranty_expiration_date: null,
      price: 699.95,
      warranty_provider: "manufacturer",
      support_phone: "1-866-273-8455",
      support_url: null,
      notes: "Sold locally; kept archived for serial & resale history.",
      status: "archived",
      attachments: [],
    },
  ];

  return { purchases, fileStore };
}

class MockPaperTrailBackend {
  constructor(onChange, onLog) {
    this._onChange = onChange;
    this._onLog = onLog;
    this._subscribers = new Set();
    this.currency = "USD";
    this.reset();
  }

  reset() {
    const seed = buildSeedPurchases();
    this.revision = 1;
    this.options = {
      expiring_soon_days: 60,
      max_upload_mb: 25,
      resize_images: true,
      max_image_dimension: 2000,
      signed_url_ttl_seconds: 300,
    };
    this.global_settings = { admin_lock: true, admin_control_only: false };
    this.card_settings = {};
    this.purchases = seed.purchases;
    this.fileStore = seed.fileStore;
    this._broadcast();
  }

  _checkWrite(user) {
    if (this.global_settings.admin_control_only && !user?.is_admin) {
      const err = new Error("Admin Control Lock is enabled. Switch to Alex (Admin) to modify.");
      err.code = "unauthorized";
      throw err;
    }
  }

  _extractRetailers() {
    const retailerMap = new Map();
    for (const p of this.purchases) {
      if (p.retailer && !retailerMap.has(p.retailer.toLowerCase())) retailerMap.set(p.retailer.toLowerCase(), p.retailer);
    }
    return Array.from(retailerMap.values()).sort((a, b) => a.localeCompare(b));
  }

  _signPurchase(purchase) {
    const clone = deepClone(purchase);
    clone.attachments = (clone.attachments || []).map((att) => {
      const key = `${clone.id}/${att.id}`;
      const signed = this.fileStore.get(key) || "";
      return {
        ...att,
        signed_url: signed,
        signed_download_url: signed,
      };
    });
    return clone;
  }

  getSnapshot(statusFilter = null) {
    const retailers = this._extractRetailers();
    const filtered = statusFilter
      ? this.purchases.filter((p) => p.status === statusFilter)
      : this.purchases;
    return {
      revision: this.revision,
      currency: this.currency,
      options: deepClone(this.options),
      global_settings: deepClone(this.global_settings),
      card_settings: deepClone(this.card_settings),
      retailers,
      purchases: filtered.map((p) => this._signPurchase(p)),
    };
  }

  subscribe(cb) {
    this._subscribers.add(cb);
    cb(this.getSnapshot());
    return () => {
      this._subscribers.delete(cb);
    };
  }

  _broadcast() {
    const snap = this.getSnapshot();
    for (const cb of this._subscribers) {
      try {
        cb(deepClone(snap));
      } catch (_) {}
    }
    this._onChange?.(snap);
  }

  handleWs(msg, user) {
    const type = String(msg?.type || "");
    this._onLog?.(`WS ${type}${msg.action ? ` (${msg.action})` : ""}`);

    if (type === "paper_trail/list") {
      return this.getSnapshot(msg.status || null);
    }
    if (type === "paper_trail/get_state") {
      return this.getSnapshot();
    }
    if (type === "paper_trail/upsert") {
      this._checkWrite(user);
      const raw = msg.purchase ? deepClone(msg.purchase) : deepClone(msg);
      const existingId = raw.id || msg.purchase_id || null;
      const existing = existingId ? this.purchases.find((p) => p.id === existingId) : null;
      const name = String(raw.name || "").trim();
      if (!name) throw new Error("Item name is required.");
      const record = {
        id: existing ? existing.id : makeUuid(),
        name,
        category: raw.category || "other",
        area_id: raw.area_id || null,
        retailer: raw.retailer ? String(raw.retailer).trim() : null,
        model_number: raw.model_number ? String(raw.model_number).trim() : null,
        serial_number: raw.serial_number ? String(raw.serial_number).trim() : null,
        purchase_date: raw.purchase_date || daysFromTodayIso(0),
        warranty_expiration_date: raw.warranty_expiration_date ? String(raw.warranty_expiration_date).trim() : null,
        price: raw.price !== null && raw.price !== undefined && raw.price !== "" ? Number(raw.price) : null,
        warranty_provider: raw.warranty_provider || null,
        support_phone: raw.support_phone ? String(raw.support_phone).trim() : null,
        support_url: raw.support_url ? String(raw.support_url).trim() : null,
        notes: raw.notes ? String(raw.notes).trim() : null,
        status: raw.status || (existing ? existing.status : "active"),
        attachments: existing ? existing.attachments : [],
      };
      if (existing) {
        Object.assign(existing, record);
      } else {
        this.purchases.unshift(record);
      }
      this.revision += 1;
      this._broadcast();
      return this._signPurchase(record);
    }
    if (type === "paper_trail/set_status") {
      this._checkWrite(user);
      const found = this.purchases.find((p) => p.id === msg.purchase_id);
      if (!found) throw new Error("Purchase not found.");
      found.status = msg.status === "archived" ? "archived" : "active";
      this.revision += 1;
      this._broadcast();
      return this._signPurchase(found);
    }
    if (type === "paper_trail/delete") {
      this._checkWrite(user);
      const idx = this.purchases.findIndex((p) => p.id === msg.purchase_id);
      if (idx < 0) throw new Error("Purchase not found.");
      const [removed] = this.purchases.splice(idx, 1);
      for (const att of removed.attachments || []) {
        this.fileStore.delete(`${removed.id}/${att.id}`);
      }
      this.revision += 1;
      this._broadcast();
      return { deleted: true, purchase_id: removed.id };
    }
    if (type === "paper_trail/update_attachment") {
      this._checkWrite(user);
      const p = this.purchases.find((item) => item.id === msg.purchase_id);
      const att = p?.attachments?.find((a) => a.id === msg.attachment_id);
      if (!att) throw new Error("Attachment not found.");
      att.doc_type = msg.doc_type || att.doc_type;
      att.date_type = msg.date_type || null;
      att.expiration_date = msg.expiration_date || null;
      this.revision += 1;
      this._broadcast();
      const signedUrl = this.fileStore.get(`${p.id}/${att.id}`) || "";
      return {
        ...deepClone(att),
        signed_url: signedUrl,
        signed_download_url: signedUrl,
      };
    }
    if (type === "paper_trail/delete_attachment") {
      this._checkWrite(user);
      const p = this.purchases.find((item) => item.id === msg.purchase_id);
      if (!p) throw new Error("Purchase not found.");
      const idx = (p.attachments || []).findIndex((a) => a.id === msg.attachment_id);
      if (idx < 0) throw new Error("Attachment not found.");
      const [removed] = p.attachments.splice(idx, 1);
      this.fileStore.delete(`${p.id}/${removed.id}`);
      this.revision += 1;
      this._broadcast();
      return { deleted: true, purchase_id: p.id, attachment_id: removed.id };
    }
    if (type === "paper_trail/sign_file_url") {
      const p = this.purchases.find((item) => item.id === msg.purchase_id);
      const att = p?.attachments?.find((a) => a.id === msg.attachment_id);
      if (!att) throw new Error("Attachment not found.");
      const url = this.fileStore.get(`${p.id}/${att.id}`) || "";
      return {
        url,
        signed_url: url,
        download_url: url,
        signed_download_url: url,
        ttl_seconds: this.options.signed_url_ttl_seconds,
        mime_type: att.mime_type,
        original_filename: att.original_filename,
      };
    }
    if (type === "paper_trail/mutate") {
      const action = String(msg.action || "");
      const payload = msg.payload || {};
      if (action === "update_global_settings") {
        if (!user?.is_admin) throw new Error("Only Home Assistant Admins can change Admin Lock settings.");
        if (typeof payload.admin_lock === "boolean") {
          this.global_settings.admin_lock = payload.admin_lock;
        }
        if (typeof payload.admin_control_only === "boolean") {
          this.global_settings.admin_control_only = payload.admin_control_only;
        }
        this.revision += 1;
        this._broadcast();
        return { state: this.getSnapshot(), meta: { action } };
      }
      if (action === "update_card_settings") {
        if ((this.global_settings.admin_lock || this.global_settings.admin_control_only) && !user?.is_admin) {
          const err = new Error("Admin Lock is enabled. Switch to Alex (Admin) to modify card settings.");
          err.code = "unauthorized";
          throw err;
        }
        const slot = String(payload.card_id || "default");
        this.card_settings[slot] = deepClone(payload.config || {});
        this.revision += 1;
        this._broadcast();
        return { state: this.getSnapshot(), meta: { action } };
      }
      return { state: this.getSnapshot(), meta: { action } };
    }
    return {};
  }

  async handleUpload(formData, user) {
    this._checkWrite(user);
    const purchaseId = String(formData.get("purchase_id") || "");
    const docType = String(formData.get("doc_type") || "receipt");
    const dateType = String(formData.get("date_type") || "") || null;
    const expirationDate = String(formData.get("expiration_date") || "") || null;
    const file = formData.get("file");

    const purchase = this.purchases.find((p) => p.id === purchaseId);
    if (!purchase) {
      return new Response(JSON.stringify({ error: "Purchase not found." }), { status: 404 });
    }
    if (!file) {
      return new Response(JSON.stringify({ error: "No file provided." }), { status: 400 });
    }

    const dataUri = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Could not read file."));
      reader.readAsDataURL(file);
    });

    const attId = makeUuid();
    const att = {
      id: attId,
      original_filename: file.name || "uploaded-document",
      mime_type: file.type || "image/png",
      size_bytes: Number(file.size) || 0,
      doc_type: docType,
      date_type: dateType,
      expiration_date: expirationDate,
      uploaded_at: new Date().toISOString(),
    };
    this.fileStore.set(`${purchase.id}/${attId}`, dataUri);
    purchase.attachments.push(att);
    this.revision += 1;
    this._onLog?.(`POST /api/paper_trail/upload (${att.original_filename})`);
    this._broadcast();

    return new Response(
      JSON.stringify({
        attachment: { ...deepClone(att), signed_url: dataUri, signed_download_url: dataUri },
        purchase_id: purchase.id,
      }),
      { status: 201, headers: { "Content-Type": "application/json" } }
    );
  }

  addSampleExpiringPurchase() {
    const pid = makeUuid();
    const aid = makeUuid();
    const exp = daysFromTodayIso(8);
    const rec = {
      id: pid,
      name: "Sony WH-1000XM5 Headphones",
      category: "electronics",
      area_id: "home_office",
      retailer: "Amazon",
      model_number: "WH1000XM5/B",
      serial_number: "SNY-8829104",
      purchase_date: daysFromTodayIso(-6),
      warranty_expiration_date: daysFromTodayIso(359),
      price: 348.0,
      warranty_provider: "retailer",
      support_phone: "1-800-222-7669",
      support_url: "https://www.sony.com/electronics/support",
      notes: "Added via demo sidebar to showcase live Attention Strip & calendar.paper_trail sync.",
      status: "active",
      attachments: [
        {
          id: aid,
          original_filename: "amazon-sony-receipt.png",
          mime_type: "image/svg+xml",
          size_bytes: 121000,
          doc_type: "receipt",
          date_type: "return_window",
          expiration_date: exp,
          uploaded_at: new Date().toISOString(),
        },
      ],
    };
    this.fileStore.set(
      `${pid}/${aid}`,
      makeOfflineDocSvgDataUri({
        title: "Amazon Order Receipt",
        badge: "RETURN WINDOW",
        accent: "#e53935",
        lines: [
          "Item: Sony WH-1000XM5 Wireless Headphones",
          "Serial: SNY-8829104",
          "Amount: $348.00",
          `Return Window Closes: ${exp}`,
        ],
      })
    );
    this.purchases.unshift(rec);
    this.revision += 1;
    this._onLog?.("DEMO seeded Sony WH-1000XM5 (8-day return window)");
    this._broadcast();
  }
}

/* -------------------------------------------------------------------------- */
/* 3. Sandbox Bootstrap, UI Wiring & `window.__FORGE_SANDBOX__`               */
/* -------------------------------------------------------------------------- */

const USER_DATA_STORAGE_KEY = "paper_trail_demo_user_data";

function readUserDataStore() {
  try {
    return JSON.parse(sessionStorage.getItem(USER_DATA_STORAGE_KEY) || "{}");
  } catch (_) {
    return {};
  }
}

function writeUserDataStore(obj) {
  try {
    sessionStorage.setItem(USER_DATA_STORAGE_KEY, JSON.stringify(obj));
  } catch (_) {}
}

function prioritizeCandidatesForLocation(candidates) {
  const inRepoDocsDir = /\/docs\/(?:index\.html)?$/i.test(window.location.pathname || "");
  return [...candidates].sort((a, b) => {
    const aParent = String(a).startsWith("../");
    const bParent = String(b).startsWith("../");
    if (aParent === bParent) return 0;
    return inRepoDocsDir ? (aParent ? -1 : 1) : (aParent ? 1 : -1);
  });
}

async function importCardBundle(candidates) {
  let lastErr = null;
  for (const url of prioritizeCandidatesForLocation(candidates)) {
    try {
      await import(url);
      if (customElements.get("paper-trail")) return url;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("Could not load paper-trail.js bundle.");
}

async function bootstrap() {
  const errorBanner = document.getElementById("sbx-error-banner");
  const stagePane = document.getElementById("sbx-stage-pane");
  const stageMount = document.getElementById("sbx-stage-mount");
  const workspace = document.getElementById("sbx-workspace");
  const logList = document.getElementById("sbx-log-list");
  const deadlineList = document.getElementById("sbx-deadline-list");

  const logs = [];
  const pushLog = (msg) => {
    const ts = new Date().toLocaleTimeString([], { hour12: false });
    logs.unshift(`[${ts}] ${msg}`);
    if (logs.length > 60) logs.pop();
    if (logList) {
      logList.textContent = "";
      for (const item of logs) {
        const div = document.createElement("div");
        div.className = "sbx-log-item";
        div.textContent = item;
        logList.appendChild(div);
      }
    }
  };

  window.addEventListener("haptic", (ev) => {
    pushLog(`HAPTIC "${ev.detail}"`);
  });

  let activeUserKey = "admin";
  let currentLayout = "card";
  let isDark = true;
  let cardConfig = null;
  let cardEl = null;
  let editorEl = null;

  const renderSidebarStats = (snap) => {
    const active = snap.purchases.filter((p) => p.status === "active");
    const archived = snap.purchases.filter((p) => p.status === "archived");
    const totalDocs = snap.purchases.reduce((sum, p) => sum + (p.attachments?.length || 0), 0);

    const activeEl = document.getElementById("sbx-stat-active");
    const archivedEl = document.getElementById("sbx-stat-archived");
    const docsEl = document.getElementById("sbx-stat-docs");
    if (activeEl) activeEl.textContent = String(active.length);
    if (archivedEl) archivedEl.textContent = String(archived.length);
    if (docsEl) docsEl.textContent = String(totalDocs);

    if (!deadlineList) return;
    deadlineList.textContent = "";

    const events = [];
    for (const p of active) {
      if (p.purchase_date) {
        events.push({
          date: p.purchase_date,
          dateType: "purchase_date",
          purchaseName: `Purchased: ${p.name}`,
          filename: p.retailer ? `Purchase Date (${p.retailer})` : "Purchase Date",
        });
      }
      if (p.warranty_expiration_date) {
        events.push({
          date: p.warranty_expiration_date,
          dateType: p.warranty_provider === "extended_plan" ? "extended_warranty" : "manufacturer_warranty",
          purchaseName: p.name,
          filename: "Purchase Warranty",
        });
      }
      for (const att of p.attachments || []) {
        if (att.expiration_date && att.date_type) {
          events.push({
            date: att.expiration_date,
            dateType: att.date_type,
            purchaseName: p.name,
            filename: att.original_filename,
          });
        }
      }
    }
    events.sort((a, b) => a.date.localeCompare(b.date));

    if (events.length === 0) {
      const empty = document.createElement("p");
      empty.className = "sbx-note";
      empty.textContent = "No active calendar events scheduled.";
      deadlineList.appendChild(empty);
      return;
    }

    const typeLabels = {
      purchase_date: "Purchased",
      return_window: "Return Window",
      manufacturer_warranty: "Warranty",
      extended_warranty: "Extended",
      other: "Deadline",
    };

    for (const ev of events) {
      const row = document.createElement("div");
      row.className = "sbx-deadline-item";
      const top = document.createElement("div");
      top.className = "sbx-deadline-top";
      const name = document.createElement("span");
      name.textContent = ev.purchaseName;
      const pill = document.createElement("span");
      pill.className = "sbx-tone-pill";
      pill.dataset.tone = ev.dateType;
      pill.textContent = typeLabels[ev.dateType] || ev.dateType;
      top.append(name, pill);

      const meta = document.createElement("div");
      meta.className = "sbx-deadline-meta";
      meta.textContent = `${ev.date} · ${ev.filename}`;
      row.append(top, meta);
      deadlineList.appendChild(row);
    }
  };

  const backend = new MockPaperTrailBackend(renderSidebarStats, pushLog);

  const buildHass = () => {
    const user = deepClone(DEMO_USERS[activeUserKey] || DEMO_USERS.admin);
    return {
      user,
      areas: deepClone(DEMO_AREAS),
      states: {},
      themes: { darkMode: isDark },
      locale: { language: "en", number_format: "language" },
      config: { currency: backend.currency },
      hassUrl: (p = "") => p,
      callWS: async (msg) => {
        const type = String(msg?.type || "");
        if (type === "frontend/get_user_data") {
          const store = readUserDataStore();
          return { value: Object.prototype.hasOwnProperty.call(store, msg.key) ? store[msg.key] : null };
        }
        if (type === "frontend/set_user_data") {
          const store = readUserDataStore();
          if (msg.value === null || msg.value === undefined) {
            delete store[msg.key];
          } else {
            store[msg.key] = msg.value;
          }
          writeUserDataStore(store);
          pushLog(`WS frontend/set_user_data (${msg.key})`);
          return null;
        }
        return backend.handleWs(msg, user);
      },
      connection: {
        subscribeMessage: async (callback, msg) => {
          if (msg?.type === "paper_trail/subscribe") {
            pushLog("WS paper_trail/subscribe (connected)");
            return backend.subscribe(callback);
          }
          return () => {};
        },
      },
      fetchWithAuth: async (path, init = {}) => {
        if (String(path).includes("/api/paper_trail/upload") && init?.body instanceof FormData) {
          return backend.handleUpload(init.body, user);
        }
        return new Response(JSON.stringify({ error: "Unsupported mock endpoint" }), { status: 404 });
      },
    };
  };

  let currentHass = buildHass();

  const pushHassToElements = () => {
    currentHass = buildHass();
    if (cardEl) cardEl.hass = currentHass;
    if (editorEl) editorEl.hass = currentHass;
    if (window.__FORGE_SANDBOX__) {
      window.__FORGE_SANDBOX__.hass = currentHass;
    }
  };

  let cfg = {
    bundles: [
      {
        tag: "paper-trail",
        candidates: [
          "./frontend/paper-trail.js",
          "./paper_trail_static/paper-trail.js",
          "../custom_components/paper_trail/frontend/paper-trail.js",
        ],
      },
    ],
  };

  try {
    const resp = await fetch("./sandbox-config.json", { cache: "no-store" });
    if (resp.ok) cfg = await resp.json();
  } catch (_) {}

  try {
    const candidates = cfg.bundles?.[0]?.candidates || [
      "./frontend/paper-trail.js",
      "../custom_components/paper_trail/frontend/paper-trail.js",
    ];
    await importCardBundle(candidates);
  } catch (err) {
    document.body.dataset.sandboxError = String(err?.message || err);
    if (errorBanner) {
      errorBanner.textContent = `Failed to load Paper Trail bundle: ${err?.message || err}`;
      errorBanner.dataset.visible = "true";
    }
    return;
  }

  const CardCtor = customElements.get("paper-trail");
  cardConfig =
    typeof CardCtor?.getStubConfig === "function"
      ? CardCtor.getStubConfig()
      : { type: "custom:paper-trail", title: "Paper Trail", default_grouping: "area", card_height: 560 };

  const mountLayout = (layout) => {
    currentLayout = layout;
    stagePane.dataset.layout = layout;
    stageMount.textContent = "";
    editorEl = null;

    const createCard = (isPanel) => {
      const el = document.createElement("paper-trail");
      el.isPanel = isPanel;
      el.setConfig(deepClone(cardConfig));
      el.hass = currentHass;
      return el;
    };

    if (layout === "panel") {
      const panelWrap = document.createElement("hui-panel-view");
      cardEl = createCard(true);
      panelWrap.appendChild(cardEl);
      stageMount.appendChild(panelWrap);
    } else if (layout === "split-editor") {
      cardEl = createCard(false);
      const editorCard = document.createElement("div");
      editorCard.className = "sbx-editor-card";
      const h2 = document.createElement("h2");
      h2.textContent = "Visual Card Editor (<paper-trail-editor>)";
      editorCard.appendChild(h2);
      editorEl =
        typeof CardCtor?.getConfigElement === "function"
          ? CardCtor.getConfigElement()
          : document.createElement("paper-trail-editor");
      editorEl.hass = currentHass;
      editorEl.setConfig(deepClone(cardConfig));
      editorEl.addEventListener("config-changed", (ev) => {
        if (ev.detail?.config) {
          cardConfig = deepClone(ev.detail.config);
          if (cardEl) cardEl.setConfig(deepClone(cardConfig));
          pushLog("EDITOR config-changed");
        }
      });
      editorCard.appendChild(editorEl);
      stageMount.append(cardEl, editorCard);
    } else {
      cardEl = createCard(false);
      stageMount.appendChild(cardEl);
    }

    if (window.__FORGE_SANDBOX__) {
      window.__FORGE_SANDBOX__.cardEl = cardEl;
    }
  };

  // Wire toolbar controls
  const userSelect = document.getElementById("sbx-user-switcher");
  const switchUser = (roleKey) => {
    activeUserKey = roleKey === "member" ? "member" : "admin";
    if (userSelect) userSelect.value = activeUserKey;
    pushLog(`USER switched to ${DEMO_USERS[activeUserKey].name} (is_admin=${DEMO_USERS[activeUserKey].is_admin})`);
    pushHassToElements();
  };
  userSelect?.addEventListener("change", () => switchUser(userSelect.value));

  const layoutSelect = document.getElementById("sbx-layout-select");
  const switchLayout = (layout) => {
    if (layoutSelect) layoutSelect.value = layout;
    mountLayout(layout);
  };
  layoutSelect?.addEventListener("change", () => switchLayout(layoutSelect.value));

  const gridColsInput = document.getElementById("sbx-grid-cols");
  const gridLabel = document.getElementById("sbx-grid-label");
  gridColsInput?.addEventListener("input", () => {
    const cols = Number(gridColsInput.value) || 12;
    const px = Math.round((cols / 12) * 620);
    stagePane.style.setProperty("--sbx-sections-width", `${px}px`);
    if (gridLabel) gridLabel.textContent = `Sections Grid: ${cols} / 12 columns (${px}px)`;
  });

  const themeBtn = document.getElementById("sbx-theme-btn");
  themeBtn?.addEventListener("click", () => {
    isDark = !isDark;
    document.documentElement.dataset.haTheme = isDark ? "dark" : "light";
    themeBtn.textContent = isDark ? "Theme: Dark" : "Theme: Light";
    pushHassToElements();
  });

  const sidebarBtn = document.getElementById("sbx-sidebar-btn");
  sidebarBtn?.addEventListener("click", () => {
    const open = workspace.dataset.sidebar !== "closed";
    workspace.dataset.sidebar = open ? "closed" : "open";
  });

  const currencySelect = document.getElementById("sbx-currency-select");
  currencySelect?.addEventListener("change", () => {
    backend.currency = currencySelect.value || "USD";
    pushLog(`CONFIG currency -> ${backend.currency}`);
    pushHassToElements();
    backend._broadcast();
  });

  document.getElementById("sbx-seed-expiring-btn")?.addEventListener("click", () => {
    backend.addSampleExpiringPurchase();
  });

  const resetAll = () => {
    sessionStorage.removeItem(USER_DATA_STORAGE_KEY);
    try {
      for (const k of Object.keys(localStorage)) {
        if (k.startsWith("paper_trail_")) localStorage.removeItem(k);
      }
    } catch (_) {}
    backend.currency = "USD";
    if (currencySelect) currencySelect.value = "USD";
    backend.reset();
    switchUser("admin");
    mountLayout(currentLayout);
    pushLog("DEMO reset to initial household cabinet");
  };

  document.getElementById("sbx-reset-btn")?.addEventListener("click", resetAll);
  document.getElementById("sbx-reset-inline-btn")?.addEventListener("click", resetAll);
  document.getElementById("sbx-clear-log-btn")?.addEventListener("click", () => {
    logs.length = 0;
    if (logList) logList.textContent = "";
  });

  // Wire sidebar tabs
  const tabs = Array.from(document.querySelectorAll(".sbx-tab"));
  const panels = Array.from(document.querySelectorAll(".sbx-tab-panel"));
  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      const target = tab.dataset.tab;
      for (const t of tabs) t.setAttribute("aria-selected", String(t.dataset.tab === target));
      for (const p of panels) p.dataset.active = String(p.dataset.panel === target);
    });
  }

  mountLayout("card");
  renderSidebarStats(backend.getSnapshot());

  window.__FORGE_SANDBOX__ = {
    ready: true,
    activeCardTag: "paper-trail",
    hass: currentHass,
    cardEl,
    pyBackend: backend,
    switchLayout,
    switchUser,
    reset: resetAll,
  };
}

bootstrap();
